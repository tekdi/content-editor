import { useEffect, useRef, useState } from 'react';
import { Alert, Box, CircularProgress, Link, Typography } from '@mui/material';
import InsertDriveFileOutlined from '@mui/icons-material/InsertDriveFileOutlined';
import LinkIcon from '@mui/icons-material/Link';
import type { ContentRecord } from '../types';
import { previewKind } from '../utils/files';
import { youtubeEmbedUrl } from '../utils/youtube';

/**
 * What to preview: a local file (object URL), a YouTube video, a link, or uploaded content in
 * content-player-v2. `fallback` is shown when the player can't be used (disabled / cross-origin).
 */
export type PreviewSource =
  | { kind: 'youtube'; videoId: string; url: string }
  | { kind: 'link'; url: string }
  | { kind: 'media'; url: string; mimeType: string; name: string }
  | { kind: 'player'; content: ContentRecord; name: string; fallback?: PreviewSource | null }
  | { kind: 'pending'; title: string; subtitle: string };

/** What content-player-v2 needs (its `index.html` exposes `setData(sunbirdPlayerConfig)`). */
export interface PlayerSettings {
  url: string;
  config: Record<string, unknown>;
  context: { channel?: string; uid?: string; userName?: string; pdata: { id: string; ver: string; pid: string } };
}

export interface PreviewPanelProps {
  source: PreviewSource | null;
  minHeight?: number;
  player?: PlayerSettings | null;
  /** Shown above a PDF preview (old editor: "Please review all the pages in this PDF…"). */
  pdfWarning?: string | null;
}

export function PreviewPanel({ source, minHeight = 380, player, pdfWarning }: PreviewPanelProps) {
  const isPdf =
    source?.kind === 'media' ? previewKind(source.mimeType) === 'pdf' : source?.kind === 'player' && source.content.mimeType === 'application/pdf';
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

  if (source.kind === 'pending') return <Placeholder title={source.title} subtitle={source.subtitle} />;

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
    const fallback = source.fallback ? <PreviewBody source={source.fallback} minHeight={minHeight} player={null} /> : null;
    if (player) {
      return (
        <ContentPlayer
          // A new upload (new artifact) remounts the player.
          key={`${source.content.identifier}:${source.content.artifactUrl ?? ''}:${source.content.streamingUrl ?? ''}`}
          content={source.content}
          settings={player}
          minHeight={minHeight}
          name={source.name}
          fallback={fallback}
        />
      );
    }
    return fallback ?? <Placeholder title={`Preview: ${source.name}`} subtitle="Inline preview isn't available for this format." />;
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

type PlayerWindow = Window & { setData?: (cfg: unknown) => void };

/** Sunbird player config for content-player-v2, as the players MFE builds it. */
function buildPlayerConfig(content: ContentRecord, settings: PlayerSettings) {
  const { body: _body, stageIcons: _icons, ...metadata } = content;
  const [firstName = 'Guest', ...rest] = (settings.context.userName ?? '').trim().split(/\s+/).filter(Boolean);
  const channel = settings.context.channel ?? '';
  return {
    context: {
      mode: 'play',
      partner: [],
      pdata: settings.context.pdata,
      contentId: content.identifier,
      sid: '',
      uid: settings.context.uid ?? '',
      channel,
      tags: channel ? [channel] : [],
      did: '',
      contextRollup: channel ? { l1: channel } : {},
      objectRollup: {},
      userData: { firstName, lastName: rest.join(' ') || 'User' },
      host: '',
      endpoint: '/v1/telemetry',
    },
    config: settings.config,
    metadata,
    data: {},
  };
}

/** The player's own back button and Exit leave the page; hide them (same as the players MFE preview). */
const HIDE_EXIT_CSS = '[aria-label="Go back"], [aria-label="Menu"] { display: none !important; }';

/**
 * content-player-v2 (`/sbplayer/libs/content-player-v2/index.html`) in an iframe, fed with
 * `setData(config)` on load. It plays PDF, video, audio, EPUB, H5P, HTML ZIP and YouTube.
 * The iframe must be same-origin to be scripted; otherwise `fallback` (or a download link) is shown.
 */
function ContentPlayer({
  content,
  settings,
  minHeight,
  name,
  fallback,
}: {
  content: ContentRecord;
  settings: PlayerSettings;
  minHeight: number;
  name: string;
  fallback: React.ReactNode;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | { error: string }>('loading');

  // Player events arrive as postMessage from the iframe.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== ref.current?.contentWindow) return;
      const { type, detail } = (event.data ?? {}) as { type?: string; detail?: { message?: string } };
      if (type === 'player:ready' || type === 'player:start') setState('ready');
      if (type === 'player:error') setState({ error: detail?.message || 'The content could not be played.' });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const hideExitControls = (doc: Document) => {
    let tries = 0;
    const tick = () => {
      const shadow = (doc.getElementById('player') as (HTMLElement & { shadowRoot: ShadowRoot | null }) | null)?.shadowRoot;
      if (!shadow) {
        if (++tries < 100) setTimeout(tick, 100);
        return;
      }
      if (!shadow.getElementById('sce-hide-exit')) {
        const style = doc.createElement('style');
        style.id = 'sce-hide-exit';
        style.textContent = HIDE_EXIT_CSS;
        shadow.appendChild(style);
      }
    };
    tick();
  };

  const init = () => {
    try {
      const win = ref.current?.contentWindow as PlayerWindow | null;
      if (typeof win?.setData !== 'function') throw new Error('setData not found');
      win.setData(buildPlayerConfig(content, settings));
      if (ref.current?.contentDocument) hideExitControls(ref.current.contentDocument);
      // Some renderers never send player:ready; stop the spinner anyway.
      setTimeout(() => setState((s) => (s === 'loading' ? 'ready' : s)), 4000);
    } catch {
      // Cross-origin player page, or not the content-player-v2 page.
      setState({ error: 'unavailable' });
    }
  };

  if (typeof state === 'object' && state.error === 'unavailable') {
    if (fallback) return <>{fallback}</>;
    return (
      <Placeholder
        title={`Preview: ${name}`}
        subtitle={
          content.artifactUrl ? (
            <Link href={content.artifactUrl} target="_blank" rel="noopener noreferrer">Open the uploaded file</Link>
          ) : (
            "The content player couldn't be loaded here."
          )
        }
      />
    );
  }

  const height = Math.max(minHeight, 460);
  return (
    <Box sx={{ position: 'relative', width: '100%', minHeight: height }}>
      <Box
        component="iframe"
        ref={ref}
        title={`Preview: ${name}`}
        src={settings.url}
        onLoad={init}
        allow="autoplay; fullscreen; encrypted-media"
        allowFullScreen
        sx={{ border: 0, width: '100%', height, display: 'block' }}
      />
      {state === 'loading' && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#f8f9fb' }}>
          <CircularProgress size={32} />
        </Box>
      )}
      {typeof state === 'object' && (
        <Alert severity="error" sx={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
          {state.error}
          {content.artifactUrl && (
            <>
              {' '}
              <Link href={content.artifactUrl} target="_blank" rel="noopener noreferrer">Open the uploaded file</Link>
            </>
          )}
        </Alert>
      )}
    </Box>
  );
}
