import { useRef, useState, type DragEvent } from 'react';
import { Alert, Box, Button, Chip, Divider, IconButton, LinearProgress, Link, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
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
  /** Shown when nothing new is picked but the content already has an artifact (editing). */
  existingPreview: PreviewSource | null;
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
  /** The last upload failed on existing content: the primary button retries it. */
  canRetry: boolean;
  player: PlayerSettings | null;
  pdfWarning: string | null;
  onAssetChange: (asset: SelectedAsset | null) => void;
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
  const { asset, existingPreview, fileTypes, maxFileSizeBytes, youtubeRegex, urlDomains, busy, progress, busyLabel, error } = props;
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

  const preview: PreviewSource | null = asset
    ? asset.kind === 'youtube'
      ? { kind: 'youtube', videoId: asset.videoId, url: asset.url }
      : asset.kind === 'url'
        ? { kind: 'link', url: asset.url }
        : { kind: 'media', url: asset.objectUrl, mimeType: asset.mimeType, name: asset.file.name }
    : existingPreview;

  const percent = progress && progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : null;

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
            <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.5 }}>Maximum file size: {formatBytes(maxFileSizeBytes)}</Typography>
            {asset?.kind === 'file' && (
              <Chip
                sx={{ mt: 2, maxWidth: '100%' }}
                label={`${asset.file.name} · ${formatBytes(asset.file.size)}`}
                onDelete={busy ? undefined : () => props.onAssetChange(null)}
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
                      <IconButton size="small" aria-label="Clear URL" disabled={busy} onClick={() => changeUrl('')}>
                        <CloseIcon fontSize="small" />
                      </IconButton>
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

        <PreviewPanel source={preview} player={props.player} pdfWarning={props.pdfWarning} />
      </Box>

      {error && (
        <Alert severity="error" sx={{ mt: 3 }}>
          {error}
        </Alert>
      )}
      {busy && (
        <Box sx={{ mt: 3 }} aria-live="polite">
          <Typography sx={{ fontSize: 14, color: 'text.secondary', mb: 1 }}>
            {busyLabel}
            {percent !== null && ` ${percent}%`}
            {progress && ` · ${formatBytes(progress.loaded)} of ${formatBytes(progress.total)}`}
            {progress?.etaSeconds !== undefined && ` · ${formatEta(progress.etaSeconds)}`}
          </Typography>
          <LinearProgress variant={percent !== null ? 'determinate' : 'indeterminate'} value={percent ?? undefined} />
        </Box>
      )}

      <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 3.5 }}>
        <Button variant="outlined" color="inherit" size="large" startIcon={<ArrowBackIcon />} onClick={props.onBack} disabled={busy}
          sx={{ borderColor: 'divider', bgcolor: '#fff' }}>
          Back
        </Button>
        <Button variant="contained" size="large" endIcon={props.canRetry ? <ReplayIcon /> : <ArrowForwardIcon />} onClick={props.onContinue}
          disabled={busy || (!asset && !existingPreview)}>
          {props.canRetry ? 'Retry' : 'Continue'}
        </Button>
      </Box>
    </Box>
  );
}
