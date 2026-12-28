import { useRef, useState, type DragEvent } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Divider, IconButton, Link, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import CloseIcon from '@mui/icons-material/Close';
import FileUploadOutlined from '@mui/icons-material/FileUploadOutlined';
import LinkIcon from '@mui/icons-material/Link';
import ReplayIcon from '@mui/icons-material/Replay';
import type { FileTypeOption, SelectedAsset } from '../types';
import { acceptAttribute, formatBytes, matchFileType, typeLabel } from '../utils/files';
import { parseYoutubeUrl } from '../utils/youtube';
import { PreviewPanel, type PlayerSettings, type PreviewSource } from './PreviewPanel';

export interface UploadProgress {
  loaded: number;
  total: number;
  /** Seconds left, when it can be estimated. */
  etaSeconds?: number;
}

export interface UploadStepProps {
  asset: SelectedAsset | null;
  /** Right-hand preview: the picked asset before upload, the content player after. */
  preview: PreviewSource | null;
  /** The content already has an uploaded artifact (Continue is allowed without picking again). */
  hasUpload: boolean;
  /** The picked asset is uploaded / attached. */
  uploaded: boolean;
  fileTypes: FileTypeOption[];
  maxFileSizeBytes: number;
  youtubeRegex: RegExp;
  /** Non-YouTube hosts accepted as links (`text/x-url`). */
  urlDomains: string[];
  h5pGuidelinesUrl: string | null;
  licenseConsentText?: string;
  largeFileMode: boolean;
  busy: boolean;
  progress: UploadProgress | null;
  busyLabel?: string;
  error: string | null;
  /** The last upload failed: offer to retry it. */
  canRetry: boolean;
  player: PlayerSettings | null;
  pdfWarning: string | null;
  /** A file pick uploads immediately; a URL is only selected (see `onAttachUrl`). */
  onAssetChange: (asset: SelectedAsset | null) => void;
  /** Attach the selected YouTube / link URL now. */
  onAttachUrl: () => void;
  onRetry: () => void;
  onBack: () => void;
  onContinue: () => void;
}

function hostAllowed(text: string, domains: string[]): boolean {
  if (!domains.length) return false;
  try {
    const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(u.protocol)) return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    return domains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function formatEta(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s left`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m ${Math.round(seconds % 60)}s left`;
  return `${Math.floor(m / 60)}h ${m % 60}m left`;
}

export function UploadStep(props: UploadStepProps) {
  const { asset, preview, fileTypes, maxFileSizeBytes, youtubeRegex, urlDomains, busy, progress, busyLabel, error } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [urlText, setUrlText] = useState(asset && asset.kind !== 'file' ? asset.url : '');
  const [urlTouched, setUrlTouched] = useState(false);

  const linksAllowed = urlDomains.length > 0;
  const parseUrl = (text: string): SelectedAsset | null => {
    const value = text.trim();
    const videoId = parseYoutubeUrl(value, youtubeRegex);
    if (videoId) return { kind: 'youtube', url: value, videoId };
    if (hostAllowed(value, urlDomains)) return { kind: 'url', url: /^https?:\/\//i.test(value) ? value : `https://${value}` };
    return null;
  };
  const urlInvalid = urlText.trim() !== '' && !parseUrl(urlText);
  const formats = fileTypes.map(typeLabel).join(', ');
  const showsH5p = fileTypes.some((t) => t.extension === 'h5p' || t.extension === 'zip');

  const pickFile = (file: File | undefined) => {
    if (!file || busy) return;
    const type = matchFileType(file, fileTypes);
    if (!type) {
      setFileError(`Invalid content type (supported type: ${formats})`);
      return;
    }
    if (file.size > maxFileSizeBytes) {
      setFileError(`${file.name} is too large, maximum file size is ${formatBytes(maxFileSizeBytes)}.`);
      return;
    }
    setFileError(null);
    setUrlText('');
    setUrlTouched(false);
    props.onAssetChange({
      kind: 'file',
      file,
      mimeType: type.mimeType,
      uploadContentType: type.uploadContentType ?? (file.type || 'application/octet-stream'),
      objectUrl: URL.createObjectURL(file),
    });
  };

  const changeUrl = (text: string) => {
    setUrlText(text);
    const parsed = parseUrl(text);
    if (parsed) {
      setFileError(null);
      props.onAssetChange(parsed);
    } else if ((asset && asset.kind !== 'file') || (asset?.kind === 'file' && text.trim())) {
      // Typing a URL replaces a picked file; an invalid URL means nothing is selected.
      props.onAssetChange(null);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if ((e.dataTransfer.files?.length ?? 0) > 1) {
      setFileError('Upload one file at a time.');
      return;
    }
    pickFile(e.dataTransfer.files?.[0]);
  };

  const urlPending = !!asset && asset.kind !== 'file' && !props.uploaded;

  // Never show 100% while the upload is still running; the panel switches to "Finishing…" at the end.
  const percent = progress && progress.total > 0 ? Math.min(99, Math.floor((progress.loaded / progress.total) * 100)) : null;

  return (
    <Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 3.5 }}>
        <Box>
          <Box
            role="button"
            tabIndex={0}
            aria-label="Upload a file"
            onClick={() => !busy && inputRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            sx={(theme) => ({
              border: '2px dashed',
              borderColor: dragOver ? 'primary.main' : '#d5d9df',
              borderRadius: 1.5,
              bgcolor: dragOver ? alpha(theme.palette.primary.main, 0.04) : '#fff',
              minHeight: 218,
              p: 3,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              cursor: busy ? 'default' : 'pointer',
              outline: 'none',
              '&:focus-visible': { borderColor: 'primary.main' },
            })}
          >
            <input
              ref={inputRef}
              type="file"
              hidden
              accept={acceptAttribute(fileTypes)}
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = ''; // allow re-picking the same file
              }}
            />
            <FileUploadOutlined sx={{ fontSize: 44, color: '#5f6b7a', mb: 1.5 }} />
            <Typography sx={{ fontSize: 18, fontWeight: 500, mb: 1 }}>Drag a file here or click to browse</Typography>
            <Typography sx={{ color: 'text.secondary', fontSize: 15 }}>Supported formats: {formats}</Typography>
            {Number.isFinite(maxFileSizeBytes) && (
              <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.5 }}>Maximum file size: {formatBytes(maxFileSizeBytes)}</Typography>
            )}
            <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.5 }}>The file is uploaded as soon as you drop it.</Typography>
            {asset?.kind === 'file' && (
              <Chip
                sx={{ mt: 2, maxWidth: '100%' }}
                color={props.uploaded ? 'success' : 'default'}
                variant={props.uploaded ? 'outlined' : 'filled'}
                icon={props.uploaded ? <CheckCircleOutline /> : undefined}
                label={`${asset.file.name} · ${formatBytes(asset.file.size)}${props.uploaded ? ' · Uploaded' : ''}`}
                onClick={(e) => e.stopPropagation()}
              />
            )}
          </Box>
          {fileError && (
            <Alert severity="error" sx={{ mt: 1.5 }} onClose={() => setFileError(null)}>
              {fileError}
            </Alert>
          )}
          {showsH5p && props.h5pGuidelinesUrl && (
            <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 1.5 }}>
              H5P and HTML ZIP packages take longer to process.{' '}
              <Link href={props.h5pGuidelinesUrl} target="_blank" rel="noopener noreferrer">H5P content guidelines</Link>
            </Typography>
          )}

          {!props.largeFileMode && (
            <>
              <Divider sx={{ my: 3, color: 'text.secondary', fontSize: 13 }}>OR</Divider>

              <Box component="label" htmlFor="sce-youtube-url" sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.25 }}>
                <LinkIcon sx={{ fontSize: 20 }} />
                <Typography sx={{ fontWeight: 500 }}>{linksAllowed ? 'YouTube or link URL' : 'YouTube URL'}</Typography>
              </Box>
              <TextField
                id="sce-youtube-url"
                fullWidth
                size="small"
                placeholder="https://www.youtube.com/watch?v=…"
                value={urlText}
                disabled={busy}
                onChange={(e) => changeUrl(e.target.value)}
                onBlur={() => setUrlTouched(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && urlPending && !busy) props.onAttachUrl();
                }}
                error={urlTouched && urlInvalid}
                helperText={
                  urlTouched && urlInvalid
                    ? linksAllowed
                      ? `Enter a YouTube URL or a link on ${urlDomains.join(', ')}`
                      : 'Please provide valid YouTube URL (e.g. https://youtu.be/VIDEO_ID)'
                    : undefined
                }
                slotProps={{
                  input: {
                    sx: { py: 0.5 },
                    endAdornment: urlText ? (
                      <>
                        {urlPending && (
                          <Button size="small" variant="contained" disableElevation disabled={busy} onClick={props.onAttachUrl} sx={{ mr: 0.5, whiteSpace: 'nowrap' }}>
                            Attach
                          </Button>
                        )}
                        <IconButton size="small" aria-label="Clear URL" disabled={busy} onClick={() => changeUrl('')}>
                          <CloseIcon fontSize="small" />
                        </IconButton>
                      </>
                    ) : undefined,
                  },
                }}
              />
            </>
          )}

          {props.licenseConsentText && (
            <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 2.5, whiteSpace: 'pre-line' }}>{props.licenseConsentText}</Typography>
          )}
        </Box>

        {busy ? (
          <UploadingPanel label={busyLabel} percent={percent} progress={progress} />
        ) : (
          <PreviewPanel source={preview} player={props.player} pdfWarning={props.pdfWarning} />
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mt: 3 }}>
          {error}
        </Alert>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 3.5 }}>
        <Button variant="outlined" color="inherit" size="large" startIcon={<ArrowBackIcon />} onClick={props.onBack} disabled={busy}
          sx={{ borderColor: 'divider', bgcolor: '#fff' }}>
          Back
        </Button>
        <Box sx={{ display: 'flex', gap: 1.5 }}>
          {props.canRetry && (
            <Button variant="outlined" size="large" startIcon={<ReplayIcon />} onClick={props.onRetry} disabled={busy} sx={{ bgcolor: '#fff' }}>
              Retry upload
            </Button>
          )}
          <Button variant="contained" size="large" endIcon={<ArrowForwardIcon />} onClick={props.onContinue}
            disabled={busy || (asset?.kind === 'file' ? !props.uploaded : !asset && !props.hasUpload)}>
            Continue
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

/** Shown in the preview area while the content is created / uploaded; the player replaces it when done. */
function UploadingPanel({ label, percent, progress }: { label?: string; percent: number | null; progress: UploadProgress | null }) {
  return (
    <Box
      aria-live="polite"
      sx={{
        border: '1px solid', borderColor: 'divider', borderRadius: 1.5, bgcolor: '#f8f9fb', minHeight: 380,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, p: 4, textAlign: 'center',
      }}
    >
      <Box sx={{ position: 'relative', display: 'inline-flex' }}>
        <CircularProgress size={72} thickness={3.5} variant="determinate" value={100} sx={{ color: '#e3e7ec', position: 'absolute' }} />
        <CircularProgress size={72} thickness={3.5} variant={percent !== null ? 'determinate' : 'indeterminate'} value={percent ?? undefined} />
        {percent !== null && (
          <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600 }}>{percent}%</Typography>
          </Box>
        )}
      </Box>
      <Typography sx={{ fontWeight: 500 }}>{label ?? 'Uploading…'}</Typography>
      {progress && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {formatBytes(progress.loaded)} of {formatBytes(progress.total)}
          {progress.etaSeconds !== undefined && ` · ${formatEta(progress.etaSeconds)}`}
        </Typography>
      )}
      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>The preview will appear when the upload is complete.</Typography>
    </Box>
  );
}
