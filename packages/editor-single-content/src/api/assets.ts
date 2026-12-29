import type { ResolvedConfig } from '../config';
import { ApiError, request } from './http';

export interface ImageAsset {
  identifier: string;
  name: string;
  artifactUrl?: string;
  downloadUrl?: string;
  thumbnail?: string;
  creator?: string;
}

/** Images per request in the picker; "Load more" fetches the next page. */
export const IMAGE_PAGE_SIZE = 10;

/** The image URL of an asset, or undefined when it has no uploaded file (a draft never uploaded). */
export function imageUrl(asset: ImageAsset): string | undefined {
  return asset.artifactUrl || asset.downloadUrl || undefined;
}

/** Statuses shown in the picker — same as the old asset browser. */
export const IMAGE_STATUSES = ['Live', 'Review', 'Draft', 'Failed'];

/**
 * One page of image assets for the app icon picker — the old asset browser's query.
 * Always `limit: IMAGE_PAGE_SIZE`; the caller advances `offset` by `IMAGE_PAGE_SIZE`.
 * `mine` limits to the current user's images. Results may include assets with no
 * uploaded file; the picker skips those (see `imageUrl`).
 */
export async function searchImages(
  config: ResolvedConfig,
  { mine, query, offset }: { mine: boolean; query?: string; offset: number }
): Promise<{ count: number; content: ImageAsset[] }> {
  const result = await request<{ count?: number; content?: ImageAsset[] }>(config, 'action/composite/v3/search', {
    method: 'POST',
    body: {
      request: {
        filters: {
          mediaType: ['image'],
          contentType: ['Asset'],
          compatibilityLevel: { min: 1, max: 2 },
          status: IMAGE_STATUSES,
          ...(mine ? { createdBy: config.userId } : {}),
        },
        ...(query?.trim() ? { query: query.trim() } : {}),
        limit: IMAGE_PAGE_SIZE,
        offset,
      },
    },
  });
  return { count: result.count ?? 0, content: result.content ?? [] };
}

export const APP_ICON_TYPES = ['image/jpeg', 'image/jpg', 'image/png'];

/** "Upload and use": create an image asset, attach the file, return its URL. */
export async function uploadImageAsset(config: ResolvedConfig, file: File): Promise<string> {
  const created = await request<{ identifier: string }>(config, 'action/content/v3/create', {
    method: 'POST',
    body: {
      request: {
        content: {
          name: file.name.replace(/\.[^.]+$/, '') || file.name,
          code: `org.ekstep${Math.random().toString().slice(2, 12)}`,
          mimeType: file.type,
          mediaType: 'image',
          contentType: 'Asset',
          primaryCategory: 'Asset',
          createdBy: config.userId,
          createdFor: config.createdFor,
          creator: config.userName,
          channel: config.channel,
          organisation: config.organisation,
        },
      },
    },
  });
  const form = new FormData();
  form.append('file', file, file.name);
  const uploaded = await request<{ content_url?: string; artifactUrl?: string }>(
    config,
    `action/content/v3/upload/${encodeURIComponent(created.identifier)}`,
    { method: 'POST', body: form }
  );
  const url = uploaded.content_url ?? uploaded.artifactUrl;
  if (!url) throw new ApiError('Image uploaded but the server returned no URL');
  return url;
}
