/**
 * Returns the 11-char video id when `url` matches `pattern`, else null.
 * The pattern's first capture group is used when present (the built-in one captures the id);
 * for a host regex without a group, the id is extracted from the URL itself.
 */
export function parseYoutubeUrl(url: string, pattern: RegExp): string | null {
  const value = url.trim();
  if (!value) return null;
  const match = pattern.exec(value);
  if (!match) return null;
  if (match[1] && /^[A-Za-z0-9_-]{11}$/.test(match[1])) return match[1];
  return extractVideoId(value);
}

function extractVideoId(value: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    let id: string | null = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (u.searchParams.get('v')) id = u.searchParams.get('v');
    else id = u.pathname.split('/').filter(Boolean)[1] ?? null; // /embed/ID, /shorts/ID, /live/ID
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Start offset in seconds from `t=` / `start=` (`615`, `615s`, `10m15s`), for the preview embed. */
export function parseStartSeconds(url: string): number | undefined {
  const m = /[?&#](?:t|start)=([0-9hms]+)/i.exec(url);
  if (!m) return undefined;
  const raw = m[1];
  if (/^\d+s?$/.test(raw)) return parseInt(raw, 10);
  const parts = /(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/.exec(raw);
  if (!parts) return undefined;
  const total = (+(parts[1] ?? 0)) * 3600 + (+(parts[2] ?? 0)) * 60 + +(parts[3] ?? 0);
  return total || undefined;
}

export function youtubeEmbedUrl(videoId: string, sourceUrl?: string): string {
  const start = sourceUrl ? parseStartSeconds(sourceUrl) : undefined;
  return `https://www.youtube-nocookie.com/embed/${videoId}${start ? `?start=${start}` : ''}`;
}
