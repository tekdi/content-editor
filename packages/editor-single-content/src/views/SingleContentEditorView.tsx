import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonGroup,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import {
  assetMimeType,
  createContent,
  createLock,
  limitedShare,
  readContent,
  readThenUpdate,
  refreshLock,
  submitForReview,
  uploadAsset,
  validateYoutubeLicense,
  type LockInfo,
} from '../api/content';
import { ApiError, SESSION_EXPIRED_MESSAGE } from '../api/http';
import { readTenantConfig, type TenantConfig } from '../api/misc';
import { sendTelemetry } from '../api/telemetry';
import { CategoryStep } from '../components/CategoryStep';
import { MetadataStep, rejectionOf, type SaveIndicator } from '../components/MetadataStep';
import type { PlayerSettings, PreviewSource } from '../components/PreviewPanel';
import { Stepper } from '../components/Stepper';
import { UploadStep, type UploadProgress } from '../components/UploadStep';
import { missingConfig, resolveConfig, URL_MIME_TYPE, YOUTUBE_MIME_TYPE, type ResolvedConfig } from '../config';
import { toContentPayload } from '../form/formModel';
import { useMetadataForm } from '../hooks/useMetadataForm';
import type { ContentRecord, EmitFn, SelectedAsset, SingleContentEditorConfig, Step } from '../types';
import { previewKind } from '../utils/files';
import { parseYoutubeUrl } from '../utils/youtube';

export interface SingleContentEditorViewProps {
  config: SingleContentEditorConfig;
  emit: EmitFn;
}

const errorMessage = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** Identity of an asset — re-uploading the same one is skipped. */
function assetKey(asset: SelectedAsset): string {
  if (asset.kind === 'youtube') return `yt:${asset.videoId}:${asset.url}`;
  if (asset.kind === 'url') return `url:${asset.url}`;
  return `file:${asset.file.name}:${asset.file.size}:${asset.file.lastModified}`;
}

function fileNameFromUrl(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() || url);
  } catch {
    return url;
  }
}

/** Browser-only preview of a picked asset (before / without the content player). */
function localPreview(asset: SelectedAsset | null): PreviewSource | null {
  if (!asset) return null;
  if (asset.kind === 'youtube') return { kind: 'youtube', videoId: asset.videoId, url: asset.url };
  if (asset.kind === 'url') return { kind: 'link', url: asset.url };
  return { kind: 'media', url: asset.objectUrl, mimeType: asset.mimeType, name: asset.file.name };
}

/**
 * Preview of what is attached on the server: content-player-v2 for every playable type, with a
 * browser preview as fallback when the player can't be used. `local` (the just-uploaded file) is a
 * better fallback than the remote URL.
 */
function previewFromContent(content: ContentRecord | null, config: ResolvedConfig, local?: PreviewSource | null): PreviewSource | null {
  const url = content?.artifactUrl;
  if (!url) return null;
  if (content.mimeType === URL_MIME_TYPE) return { kind: 'link', url };
  const name = fileNameFromUrl(url);
  let fallback: PreviewSource | null = local ?? null;
  if (!fallback && content.mimeType === YOUTUBE_MIME_TYPE) {
    const videoId = parseYoutubeUrl(url, config.youtubeRegex) ?? parseYoutubeUrl(url, /([A-Za-z0-9_-]{11})/);
    fallback = videoId ? { kind: 'youtube', videoId, url } : null;
  } else if (!fallback && previewKind(content.mimeType) !== 'other') {
    fallback = { kind: 'media', url, mimeType: content.mimeType ?? '', name };
  }
  return { kind: 'player', content, name, fallback };
}

/** Lock refresh period, as the old editor computes it (`expiresIn` minutes / 15), kept between 1 and 30 minutes. */
function lockRefreshMs(lock: LockInfo): number {
  const seconds = lock.expiresIn ? Math.floor((lock.expiresIn * 60) / 3 / 5) : 600;
  return Math.min(Math.max(seconds, 60), 1800) * 1000;
}

function lockErrorMessage(err: unknown, name: string): string {
  const status = err instanceof ApiError ? err.status : undefined;
  if (status === 403) return `Someone is currently working on ${name}. Try again later.`;
  if (status === 422) return 'Close and re-open the content to resume editing.';
  return 'Error occurred while refreshing the content lock. Your changes may conflict with someone else’s.';
}

type Done = { kind: 'review'; identifier: string; status?: string } | { kind: 'shared'; identifier: string };

export function SingleContentEditorView({ config: rawConfig, emit }: SingleContentEditorViewProps) {
  const [sessionExpired, setSessionExpired] = useState(false);
  const emitRef = useRef(emit);
  emitRef.current = emit;
  const onUnauthorized = useCallback(() => {
    setSessionExpired((was) => {
      if (!was) emitRef.current('single-content:unauthorized', {});
      return true;
    });
  }, []);

  // Old editor bootstrap: channel / framework from the portal's tenant config when the host leaves them out.
  const needsTenant = !rawConfig.channel || !rawConfig.framework;
  const [tenant, setTenant] = useState<TenantConfig | null | 'loading'>(needsTenant ? 'loading' : null);
  useEffect(() => {
    if (!needsTenant) {
      setTenant(null);
      return;
    }
    let cancelled = false;
    setTenant('loading');
    readTenantConfig({ ...resolveConfig(rawConfig), onUnauthorized })
      .then((tc) => !cancelled && setTenant(tc))
      .catch(() => !cancelled && setTenant(null));
    return () => {
      cancelled = true;
    };
  }, [rawConfig, needsTenant, onUnauthorized]);

  const config = useMemo<ResolvedConfig>(() => {
    const tc = tenant && tenant !== 'loading' ? tenant : null;
    const merged = tc
      ? { ...rawConfig, channel: rawConfig.channel ?? tc.CHANNEL_ID, framework: rawConfig.framework ?? tc.CONTENT_FRAMEWORK }
      : rawConfig;
    return { ...resolveConfig(merged), onUnauthorized };
  }, [rawConfig, tenant, onUnauthorized]);
  const configReady = tenant !== 'loading';

  const rootRef = useRef<HTMLDivElement>(null);
  const [step, setStepState] = useState<Step>(config.identifier ? 'metadata' : 'category');
  const [category, setCategory] = useState<string | null>(null);
  const [asset, setAsset] = useState<SelectedAsset | null>(null);
  const [content, setContent] = useState<ContentRecord | null>(null);
  const [uploadedKey, setUploadedKey] = useState<string | null>(null);
  const [lock, setLock] = useState<(LockInfo & { identifier: string }) | null>(null);
  const [lockWarning, setLockWarning] = useState<string | null>(null);

  const [initialLoad, setInitialLoad] = useState<'loading' | 'done' | { error: string }>(config.identifier ? 'loading' : 'done');
  const [busy, setBusy] = useState<string | null>(null); // label of the running action
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'draft' | 'review' | 'share' | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [shareMenu, setShareMenu] = useState<HTMLElement | null>(null);
  const [shareConfirm, setShareConfirm] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const form = useMetadataForm(config, content, step === 'metadata' && configReady, emit);

  const tel = useCallback(
    (eid: 'IMPRESSION' | 'INTERACT' | 'ERROR', edata: Record<string, unknown>) => sendTelemetry(config, eid, edata, content?.identifier),
    [config, content?.identifier]
  );

  const reportError = useCallback(
    (message: string, cause?: unknown) => {
      emit('single-content:error', { message, cause });
      tel('ERROR', { err: cause instanceof ApiError && cause.code ? cause.code : 'ERROR', errtype: 'SYSTEM', stacktrace: message });
    },
    [emit, tel]
  );

  const setStep = useCallback(
    (next: Step) => {
      setStepState(next);
      setStepError(null);
      emit('single-content:step-change', { step: next });
      tel('IMPRESSION', { type: 'edit', pageid: `single-content-${next}` });
      rootRef.current?.scrollIntoView?.({ block: 'start' });
    },
    [emit, tel]
  );

  // First screen (or open an existing content when the host passes `identifier`).
  useEffect(() => {
    if (!configReady) return;
    if (!config.identifier) {
      emit('single-content:ready', { step: 'category' });
      tel('IMPRESSION', { type: 'edit', pageid: 'single-content-category' });
      return;
    }
    let cancelled = false;
    setInitialLoad('loading');
    readContent(config, config.identifier)
      .then((record) => {
        if (cancelled) return;
        setContent(record);
        setCategory(record.primaryCategory ?? null);
        setInitialLoad('done');
        emit('single-content:ready', { step: 'metadata', identifier: record.identifier });
        tel('IMPRESSION', { type: 'edit', pageid: 'single-content-metadata' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = errorMessage(err, 'Unable to fetch content! Please try again later');
        setInitialLoad({ error: message });
        reportError(message, err);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configReady, config.baseUrl, config.identifier]);

  // Release the previous local file's object URL when the selection changes.
  useEffect(() => {
    const url = asset?.kind === 'file' ? asset.objectUrl : null;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset]);

  // Keep the lock alive while the editor is open (old editor: `lock/v1/refresh` on a timer).
  const lockRef = useRef(lock);
  lockRef.current = lock;
  useEffect(() => {
    if (!lock) return;
    const timer = setInterval(() => {
      const current = lockRef.current;
      if (!current) return;
      refreshLock(config, current.identifier, current.lockKey)
        .then((next) => {
          setLockWarning(null);
          if (next.lockKey && next.lockKey !== current.lockKey) setLock({ ...current, ...next });
        })
        .catch((err) => setLockWarning(lockErrorMessage(err, (form.values.name as string) || content?.name || 'this content')));
    }, lockRefreshMs(lock));
    return () => clearInterval(timer);
    // Re-arm only when a different lock is taken; lockKey changes are read through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lock?.identifier, config]);

  const fail = (message: string, cause?: unknown) => {
    setStepError(message);
    reportError(message, cause);
  };

  // ---------- step 1: content type ----------

  const continueFromCategory = async () => {
    if (!category) return;
    tel('INTERACT', { type: 'click', id: 'button', subtype: 'continue', target: { id: 'categoryContinue', value: category } });
    emit('single-content:category-selected', { primaryCategory: category });
    // Content already exists (user came back to step 1): change its primaryCategory in place.
    if (content && content.primaryCategory !== category) {
      setBusy('Updating content type…');
      try {
        await readThenUpdate(config, content.identifier, { primaryCategory: category });
        setContent(await readContent(config, content.identifier));
      } catch (err) {
        fail(errorMessage(err, 'Failed to change the content type'), err);
        return;
      } finally {
        setBusy(null);
      }
    }
    setStep('upload');
  };

  // ---------- step 2: upload ----------

  /**
   * Creates the content (first time), takes the lock and uploads / attaches `target`.
   * Runs as soon as a file is picked, so the uploaded content can be previewed in the player
   * before moving on. Returns true when the asset is attached.
   */
  const uploadNow = async (target: SelectedAsset): Promise<boolean> => {
    const key = assetKey(target);
    if (content && key === uploadedKey) return true;
    if (!content) {
      const missing = missingConfig(config, 'create');
      if (missing.length) {
        fail(`Missing config to create content: ${missing.join(', ')}`);
        return false;
      }
    }

    const mimeType = assetMimeType(target);
    setStepError(null);
    let current = content;
    try {
      if (target.kind === 'youtube' && config.validateYoutubeLicense) {
        setBusy('Checking the YouTube video…');
        await validateYoutubeLicense(config, target.url);
      }

      if (!current) {
        setBusy('Creating content…');
        const created = await createContent(config, category ?? config.categories[0]?.value, mimeType);
        current = { identifier: created.identifier, versionKey: created.versionKey, mimeType, primaryCategory: category ?? undefined };
        setContent(current);
        emit('single-content:created', { identifier: created.identifier, versionKey: created.versionKey, primaryCategory: category, mimeType });
        try {
          const taken = await createLock(config, created.identifier, mimeType);
          if (taken.lockKey) setLock({ ...taken, identifier: created.identifier });
        } catch (err) {
          // The lock only guards against concurrent editing; the upload can still go ahead.
          reportError(`Unable to create lock: ${errorMessage(err, 'lock failed')}`, err);
        }
      } else if (current.mimeType !== mimeType) {
        // Replacing e.g. a PDF with a YouTube link: the node's mimeType must match the new artifact.
        setBusy('Updating content…');
        await readThenUpdate(config, current.identifier, { mimeType });
      }

      const started = Date.now();
      setBusy(target.kind === 'file' ? 'Uploading file…' : target.kind === 'youtube' ? 'Attaching YouTube video…' : 'Attaching link…');
      if (target.kind === 'file') setProgress({ loaded: 0, total: target.file.size });
      const uploaded = await uploadAsset(config, current.identifier, target, {
        onProgress: (loaded, total) => {
          // Every byte is stored; what is left (complete, attach, read) has no measurable progress.
          if (loaded >= total) {
            setProgress(null);
            setBusy('Finishing upload…');
            return;
          }
          const elapsed = (Date.now() - started) / 1000;
          const rate = elapsed > 2 ? loaded / elapsed : 0;
          setProgress({ loaded, total, etaSeconds: rate > 0 ? (total - loaded) / rate : undefined });
        },
        onStatus: (message) => {
          setProgress(null);
          setBusy(message);
        },
      });
      setProgress(null);
      setBusy('Loading preview…');
      const fresh = await readContent(config, current.identifier);
      setContent(fresh);
      setUploadedKey(key);
      emit('single-content:uploaded', { identifier: fresh.identifier, artifactUrl: uploaded.artifactUrl ?? fresh.artifactUrl, mimeType });
      return true;
    } catch (err) {
      fail(errorMessage(err, 'Unable to upload content!'), err);
      return false;
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  /** A file picked / dropped: create + upload right away, then preview it in the player. */
  const pickAsset = (next: SelectedAsset | null) => {
    setAsset(next);
    setStepError(null);
    if (next?.kind === 'file') {
      tel('INTERACT', { type: 'click', id: 'button', subtype: 'upload', target: { id: 'fileDrop' } });
      void uploadNow(next);
    }
  };

  /** YouTube / link URL: attached on "Attach" (or Enter) rather than on every keystroke. */
  const attachUrl = () => {
    if (!asset || asset.kind === 'file') return;
    tel('INTERACT', { type: 'click', id: 'button', subtype: 'upload', target: { id: 'attachUrl' } });
    void uploadNow(asset);
  };

  const retryUpload = () => {
    if (asset) void uploadNow(asset);
  };

  const continueFromUpload = async () => {
    tel('INTERACT', { type: 'click', id: 'button', subtype: 'continue', target: { id: 'uploadContinue' } });
    if (!asset) {
      if (content?.artifactUrl) setStep('metadata');
      else fail('URL or File is required to upload');
      return;
    }
    // A typed URL not attached yet is attached here.
    if (await uploadNow(asset)) setStep('metadata');
  };

  // ---------- step 3: metadata ----------

  /**
   * Saves the form (fresh read → PATCH → read). Like the old editor, `name`, `contentType` and `mimeType`
   * are always sent, and `copyright` is filled with the channel when the content has none.
   * Returns false on failure.
   */
  const saveChanges = async (force = false): Promise<boolean> => {
    if (!content) return false;
    const missing = missingConfig(config, 'save');
    if (missing.length) {
      setSaveError(`Missing config to save: ${missing.join(', ')}`);
      return false;
    }
    if (!form.dirty && !force) return true;
    const snapshot = form.values;
    const changes = form.changes;
    const typedName = typeof form.values.name === 'string' ? form.values.name.trim() : '';
    const payload = {
      ...toContentPayload(changes),
      name: typedName || content.name || config.defaultContentName,
      contentType: content.contentType ?? config.contentType,
      ...(content.mimeType ? { mimeType: content.mimeType } : {}),
      ...(!content.copyright && config.copyright ? { copyright: config.copyright } : {}),
    };
    try {
      const result = await readThenUpdate(config, content.identifier, payload);
      const fresh = await readContent(config, content.identifier);
      setContent(fresh);
      form.markSaved(snapshot);
      emit('single-content:saved', { identifier: content.identifier, versionKey: fresh.versionKey ?? result.versionKey, values: changes });
      return true;
    } catch (err) {
      const message = errorMessage(err, 'Failed to save Content');
      setSaveError(message);
      reportError(message, err);
      return false;
    }
  };

  const saveDraft = async () => {
    tel('INTERACT', { type: 'click', id: 'button', subtype: 'save', target: { id: 'saveDraft' } });
    setSaveError(null);
    setSaving('draft');
    await saveChanges();
    setSaving(null);
  };

  const focusFirstInvalid = (invalid: string[]) => {
    setSaveError('Please provide all required details.');
    const el = rootRef.current?.querySelector<HTMLElement>(`#sce-field-${invalid[0]}`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus?.();
  };

  const sendForReview = async () => {
    if (!content) return;
    tel('INTERACT', { type: 'click', id: 'button', subtype: 'review', target: { id: 'sendForReview' } });
    setSaveError(null);
    const invalid = form.validate();
    if (invalid.length) {
      focusFirstInvalid(invalid);
      return;
    }
    setSaving('review');
    try {
      // The old editor always saves before review; if the save fails, review is not called.
      if (!(await saveChanges(true))) return;
      await submitForReview(config, content.identifier);
      const fresh = await readContent(config, content.identifier).catch(() => null);
      if (fresh) setContent(fresh);
      const result = { identifier: content.identifier, status: fresh?.status ?? 'Review' };
      setDone({ kind: 'review', ...result });
      emit('single-content:submitted', result);
    } catch (err) {
      const message = errorMessage(err, 'Sending for review failed, please try again later...');
      setSaveError(message);
      reportError(message, err);
    } finally {
      setSaving(null);
    }
  };

  const shareLimited = async () => {
    if (!content) return;
    setShareConfirm(false);
    tel('INTERACT', { type: 'click', id: 'button', subtype: 'limitedSharing', target: { id: 'limitedSharing' } });
    setSaveError(null);
    setSaving('share');
    try {
      if (!(await saveChanges())) return;
      await limitedShare(config, content.identifier);
      setDone({ kind: 'shared', identifier: content.identifier });
      emit('single-content:limited-shared', { identifier: content.identifier });
    } catch (err) {
      const message = err instanceof ApiError && err.status === 401 ? SESSION_EXPIRED_MESSAGE : 'Unable to share content, try again!';
      setSaveError(message);
      reportError(message, err);
    } finally {
      setSaving(null);
    }
  };

  // ---------- cancel ----------

  const pendingUpload = step === 'upload' && !!asset && assetKey(asset) !== uploadedKey;
  const hasUnsaved = form.dirty || pendingUpload;

  const cancel = () => {
    tel('INTERACT', { type: 'click', id: 'button', subtype: 'cancel', target: { id: 'cancel' } });
    if (hasUnsaved) setDiscardOpen(true);
    else emit('single-content:cancel', { identifier: content?.identifier });
  };

  const discard = () => {
    setDiscardOpen(false);
    form.discard();
    emit('single-content:cancel', { identifier: content?.identifier });
  };

  // ---------- render ----------

  const player: PlayerSettings | null = config.player
    ? {
        ...config.player,
        context: {
          channel: config.channel,
          uid: config.userId,
          userName: config.userName,
          pdata: config.telemetry?.pdata ?? { id: 'dev.admin.portal', ver: '1.0.0', pid: 'admin-portal.singleContentEditor' },
        },
      }
    : null;

  // Uploaded content plays in content-player-v2. Until the picked asset is attached, the browser previews it.
  const assetUploaded = !!asset && uploadedKey === assetKey(asset);
  const localFallback = asset?.kind === 'file' && previewKind(asset.mimeType) !== 'other' ? localPreview(asset) : null;
  const serverPreview = previewFromContent(content, config, assetUploaded ? localFallback : null);
  // Until the picked asset is uploaded there is nothing to play: the panel shows upload progress
  // (while busy) or a prompt to attach a URL. Once uploaded, the content player takes over.
  const uploadPreview: PreviewSource | null =
    asset && !assetUploaded
      ? asset.kind === 'file'
        ? { kind: 'pending', title: asset.file.name, subtitle: stepError ? 'Upload failed. Use Retry upload to try again.' : 'Waiting to upload…' }
        : { kind: 'pending', title: asset.kind === 'youtube' ? 'YouTube video' : 'Link', subtitle: 'Click Attach to add it and see the preview.' }
      : serverPreview;
  const metadataPreview = serverPreview;

  // Opened with `do_id`: straight to Metadata, no Content type / Upload steps.
  const directEdit = !!config.identifier;
  // Opened with `do_id` by someone other than its creator (`config.userId` !== `createdBy`) → read-only, whatever the status.
  const ownsContent = !!config.userId && !!content?.createdBy && content.createdBy === config.userId;
  const notOwner = directEdit && !!content && !ownsContent;
  // Draft is editable. Live is editable only by its creator: saving updates the content's draft copy and
  // Send for Review submits it. Anything else → read-only, banner shown.
  const editingLive = content?.status === 'Live' && ownsContent;
  const readOnly = notOwner || (!!content?.status && content.status !== 'Draft' && !editingLive);

  const indicator: SaveIndicator = saving ? 'saving' : form.dirty ? 'dirty' : 'saved';
  const locked = !!busy || !!saving || !!done;
  const canRetry =
    step === 'upload' && !!stepError && !!asset && assetKey(asset) !== uploadedKey && !busy;

  let body: React.ReactNode;
  if (!configReady || initialLoad === 'loading') {
    body = (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  } else if (typeof initialLoad === 'object') {
    body = <Alert severity="error">{initialLoad.error}</Alert>;
  } else if (done) {
    const title = (form.values.name as string) || content?.name;
    body = (
      <Box sx={{ textAlign: 'center', py: 8 }}>
        <CheckCircleOutline sx={{ fontSize: 56, color: 'success.main', mb: 2 }} />
        <Typography sx={{ fontSize: 22, fontWeight: 500, mb: 1 }}>
          {done.kind === 'review' ? 'Sent for review' : 'Content limited shared successfully!'}
        </Typography>
        <Typography sx={{ color: 'text.secondary' }}>
          {done.kind === 'review'
            ? `“${title}” is now in ${done.status ?? 'Review'}.`
            : `“${title}” is published as unlisted: only people with the link can open it.`}
        </Typography>
      </Box>
    );
  } else if (step === 'category') {
    body = (
      <>
        <CategoryStep categories={config.categories} selected={category} busy={!!busy} onSelect={setCategory} onContinue={continueFromCategory} onClose={cancel} />
        {stepError && <Alert severity="error" sx={{ mt: 2 }}>{stepError}</Alert>}
        {busy && <Typography sx={{ mt: 2, color: 'text.secondary' }}>{busy}</Typography>}
      </>
    );
  } else if (step === 'upload') {
    body = (
      <UploadStep
        asset={asset}
        preview={uploadPreview}
        hasUpload={!!content?.artifactUrl}
        uploaded={assetUploaded}
        fileTypes={fileTypesFor(config, category)}
        maxFileSizeBytes={config.maxFileSizeBytes}
        youtubeRegex={config.youtubeRegex}
        urlDomains={config.urlDomains}
        h5pGuidelinesUrl={config.h5pGuidelinesUrl}
        licenseConsentText={config.licenseConsentText}
        largeFileMode={config.largeFile.enabled}
        busy={!!busy}
        busyLabel={busy ?? undefined}
        progress={progress}
        error={stepError}
        canRetry={canRetry}
        player={player}
        pdfWarning={config.pdfWarning}
        onAssetChange={pickAsset}
        onAttachUrl={attachUrl}
        onRetry={retryUpload}
        onBack={() => setStep('category')}
        onContinue={continueFromUpload}
      />
    );
  } else {
    body = (
      <>
        {saveError && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setSaveError(null)}>
            {saveError}
          </Alert>
        )}
        <MetadataStep
          config={config}
          form={form}
          preview={metadataPreview}
          indicator={indicator}
          disabled={!!saving}
          player={player}
          status={content?.status}
          readOnly={readOnly}
          editingLive={editingLive}
          notOwner={notOwner}
          rejection={content?.status === 'Draft' && !readOnly ? rejectionOf(content) : null}
        />
      </>
    );
  }

  const showFooter = step === 'metadata' && configReady && initialLoad === 'done' && !done && form.load.status === 'ready';

  return (
    <Box ref={rootRef} sx={{ color: 'text.primary', minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ flex: 1, px: { xs: 2, sm: 4.5 }, pt: 3, pb: 4 }}>
        {(config.brandLogo || !directEdit) && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, mb: 3.5, flexWrap: 'wrap' }}>
            {config.brandLogo && <Box component="img" src={config.brandLogo} alt="" sx={{ height: 32, maxWidth: 160, objectFit: 'contain' }} />}
            {!directEdit && (
              <Stepper active={step} onStepClick={locked || initialLoad !== 'done' || !configReady ? null : setStep} />
            )}
          </Box>
        )}
        {lockWarning && (
          <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setLockWarning(null)}>
            {lockWarning}
          </Alert>
        )}
        {body}
      </Box>

      {showFooter && (
        <Box
          component="footer"
          sx={{
            position: 'sticky',
            bottom: 0,
            zIndex: 2,
            bgcolor: '#fff',
            borderTop: '1px solid',
            borderColor: 'divider',
            px: 2,
            py: 1.75,
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
          }}
        >
          <Button color="inherit" size="large" onClick={cancel} disabled={!!saving}>
            {readOnly ? 'Close' : 'Cancel'}
          </Button>
          <Box sx={{ flex: 1 }} />
          {!readOnly && (<>
          <Button variant="outlined" color="inherit" size="large" onClick={saveDraft} disabled={!form.dirty || !!saving}
            sx={{ borderColor: 'divider' }}>
            {saving === 'draft' ? 'Saving…' : 'Save as Draft'}
          </Button>
          {config.limitedSharingUrl ? (
            <ButtonGroup variant="contained" size="large" disableElevation>
              <Button onClick={sendForReview} disabled={!!saving}>
                {saving === 'review' ? 'Sending…' : saving === 'share' ? 'Sharing…' : 'Send for Review'}
              </Button>
              <Button size="small" aria-label="More publish options" aria-haspopup="menu" disabled={!!saving}
                onClick={(e) => setShareMenu(e.currentTarget)}>
                <ArrowDropDownIcon />
              </Button>
            </ButtonGroup>
          ) : (
            <Button variant="contained" size="large" onClick={sendForReview} disabled={!!saving}>
              {saving === 'review' ? 'Sending…' : 'Send for Review'}
            </Button>
          )}
          <Menu anchorEl={shareMenu} open={!!shareMenu} onClose={() => setShareMenu(null)}
            anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
            <MenuItem onClick={() => { setShareMenu(null); setShareConfirm(true); }}>Limited sharing</MenuItem>
          </Menu>
          </>)}
        </Box>
      )}

      <Dialog open={discardOpen} onClose={() => setDiscardOpen(false)} aria-labelledby="sce-discard-title" maxWidth="xs" fullWidth>
        <DialogTitle id="sce-discard-title" sx={{ fontWeight: 500 }}>Discard unsaved changes?</DialogTitle>
        <DialogContent>
          <DialogContentText>You have unsaved changes. Discard and leave?</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button variant="outlined" color="inherit" onClick={() => setDiscardOpen(false)} sx={{ borderColor: 'divider' }} autoFocus>
            Keep editing
          </Button>
          <Button variant="contained" onClick={discard}>
            Discard
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={shareConfirm} onClose={() => setShareConfirm(false)} aria-labelledby="sce-share-title" maxWidth="xs" fullWidth>
        <DialogTitle id="sce-share-title" sx={{ fontWeight: 500 }}>Share with limited access?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            The content will be published as unlisted, without review. Only people with the link can open it.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button variant="outlined" color="inherit" onClick={() => setShareConfirm(false)} sx={{ borderColor: 'divider' }} autoFocus>
            Cancel
          </Button>
          <Button variant="contained" onClick={shareLimited}>
            Share
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={sessionExpired} aria-labelledby="sce-session-title" maxWidth="xs" fullWidth>
        <DialogTitle id="sce-session-title" sx={{ fontWeight: 500 }}>Session expired</DialogTitle>
        <DialogContent>
          <DialogContentText>{SESSION_EXPIRED_MESSAGE}</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button variant="contained" onClick={() => setSessionExpired(false)}>
            OK
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

/** File types for the selected category: its `allowedFileTypes` when set, else all configured types. */
function fileTypesFor(config: ResolvedConfig, category: string | null) {
  const allowed = config.categories.find((c) => c.value === category)?.allowedFileTypes?.map((e) => e.replace(/^\./, '').toLowerCase());
  if (!allowed?.length) return config.fileTypes;
  const filtered = config.fileTypes.filter((t) => allowed.includes(t.extension));
  return filtered.length ? filtered : config.fileTypes;
}
