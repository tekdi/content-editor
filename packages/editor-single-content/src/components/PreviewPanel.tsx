import { useRef, useState } from 'react';
import { Alert, Box, Link, Typography } from '@mui/material';
import InsertDriveFileOutlined from '@mui/icons-material/InsertDriveFileOutlined';
import LinkIcon from '@mui/icons-material/Link';
import type { ContentRecord } from '../types';
import { previewKind } from '../utils/files';
import { youtubeEmbedUrl } from '../utils/youtube';

/** What to preview: a local file (object URL), a YouTube video, a link, or uploaded content in the Sunbird player. */
export type PreviewSource =
  | { kind: 'youtube'; videoId: string; url: string }
  | { kind: 'link'; url: string }
  | { kind: 'media'; url: string; mimeType: string; name: string }
  | { kind: 'player'; content: ContentRecord; name: string };

/** What the Sunbird player needs — mirrors the old editor's `initializePreview` call. */
export interface PlayerSettings {
  previewUrl: string;
  previewConfig: Record<string, unknown>;
  context: { channel?: string; uid?: string; pdata: { id: string; ver: string; pid: string } };
}

export interface PreviewPanelProps {
  source: PreviewSource | null;
  minHeight?: number;
  player?: PlayerSettings | null;
  /** Shown above a PDF preview (old editor: "Please review all the pages in this PDF…"). */
  pdfWarning?: string | null;
}

export function PreviewPanel({ source, minHeight = 380, player, pdfWarning }: PreviewPanelProps) {
  const isPdf = source?.kind === 'media' ? previewKind(source.mimeType) === 'pdf' : source?.kind === 'player' && source.content.mimeType === 'application/pdf';
  return (
    <Box>
      {isPdf && pdfWarning && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          {pdfWarning}
        </Alert>
      )}
      <Box
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 1.5,
          bgcolor: '#f8f9fb',
          minHeight,
          display: 'flex',
          alignItems: 'stretch',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <PreviewBody source={source} minHeight={minHeight} player={player ?? null} />
      </Box>
    </Box>
  );
}

function Placeholder({ title, subtitle, icon }: { title: string; subtitle?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <Box sx={{ alignSelf: 'center', textAlign: 'center', p: 3, maxWidth: '100%' }}>
      {icon ?? <InsertDriveFileOutlined sx={{ fontSize: 44, color: '#5f6b7a', mb: 1 }} />}
      <Typography sx={{ fontWeight: 500, wordBreak: 'break-word' }}>{title}</Typography>
      {subtitle && <Typography component="div" sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>{subtitle}</Typography>}
    </Box>
  );
}

function PreviewBody({ source, minHeight, player }: { source: PreviewSource | null; minHeight: number; player: PlayerSettings | null }) {
  if (!source) return <Placeholder title="Preview will appear here" subtitle="Upload a file or paste a URL to preview." />;

  if (source.kind === 'youtube') {
    return (
      <Box component="iframe" title="YouTube preview" src={youtubeEmbedUrl(source.videoId, source.url)}
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen sx={{ border: 0, width: '100%', minHeight }} />
    );
  }

  if (source.kind === 'link') {
    // Most sites refuse to be framed (X-Frame-Options), so show the link instead of an iframe.
    return (
      <Placeholder
        icon={<LinkIcon sx={{ fontSize: 44, color: '#5f6b7a', mb: 1 }} />}
        title="External link"
        subtitle={<Link href={source.url} target="_blank" rel="noopener noreferrer" sx={{ wordBreak: 'break-all' }}>{source.url}</Link>}
      />
    );
  }

  if (source.kind === 'player') {
    if (player) return <SunbirdPlayer content={source.content} settings={player} minHeight={minHeight} name={source.name} />;
    return <Placeholder title={`Preview: ${source.name}`} subtitle="Inline preview isn't available for this format." />;
  }

  switch (previewKind(source.mimeType)) {
    case 'pdf':
      return <Box component="iframe" title={`Preview: ${source.name}`} src={source.url} sx={{ border: 0, width: '100%', minHeight }} />;
    case 'video':
      return <Box component="video" src={source.url} controls sx={{ width: '100%', maxHeight: minHeight * 1.5, bgcolor: '#000' }} />;
    case 'audio':
      return (
        <Box sx={{ alignSelf: 'center', width: '100%', p: 3, textAlign: 'center' }}>
          <Typography sx={{ mb: 2, fontWeight: 500, wordBreak: 'break-word' }}>{source.name}</Typography>
          <Box component="audio" src={source.url} controls sx={{ width: '100%' }} />
        </Box>
      );
    default:
      return <Placeholder title={`Preview: ${source.name}`} subtitle="The preview appears after the file is uploaded." />;
  }
}

type PlayerWindow = Window & { initializePreview?: (cfg: unknown) => void };

/**
 * The portal's Sunbird content player (`/content/preview/preview.html?webview=true`), initialised the
 * way the old editor does it. It must be same-origin to be scripted; otherwise a message is shown.
 */
function SunbirdPlayer({ content, settings, minHeight, name }: { content: ContentRecord; settings: PlayerSettings; minHeight: number; name: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [failed, setFailed] = useState(false);
  const src = `${settings.previewUrl}${settings.previewUrl.includes('?') ? '&' : '?'}webview=true`;

  const init = () => {
    try {
      const win = ref.current?.contentWindow as PlayerWindow | null;
      if (!win?.initializePreview) throw new Error('player not available');
      const { body: _body, stageIcons: _icons, ...metadata } = content;
      win.initializePreview({
        context: {
          mode: 'edit',
          contentId: content.identifier,
          sid: '',
          uid: settings.context.uid ?? '',
          channel: settings.context.channel ?? '',
          pdata: settings.context.pdata,
          app: [],
          dims: [],
          partner: [],
        },
        config: settings.previewConfig,
        metadata,
        data: {},
      });
    } catch {
      setFailed(true);
    }
  };

  if (failed) {
    return (
      <Placeholder
        title={`Preview: ${name}`}
        subtitle={content.artifactUrl ? <Link href={content.artifactUrl} target="_blank" rel="noopener noreferrer">Download the uploaded file</Link> : "The content player couldn't be loaded here."}
      />
    );
  }
  return (
    <Box component="iframe" ref={ref} title={`Preview: ${name}`} src={src} onLoad={init}
      allow="autoplay; fullscreen" sx={{ border: 0, width: '100%', minHeight: Math.max(minHeight, 420) }} />
  );
}
