import type { ResolvedConfig } from '../config';
import { ApiError, apiUrl, requestRaw, xhrSend } from './http';

/** Upload progress: bytes sent so far out of the file's size. */
export type ProgressFn = (loaded: number, total: number) => void;

const PART_ATTEMPTS = 3;

/** `content/assets/{id}/{file}` from the presigned URL — the S3 key the portal's proxy writes to. */
export function keyPathFromPresignedUrl(presignedUrl: string): string {
  const path = new URL(presignedUrl).pathname.replace(/^\/+/, '');
  return decodeURIComponent(path);
}

/** Share of a part's progress credited while it is still being sent (the rest when S3 confirms it). */
const IN_FLIGHT_WEIGHT = 0.5;

/**
 * The old editor's S3 upload: the presigned URL is not PUT directly; its key is uploaded in
 * 5 MB parts through the portal (`/api/multipart-upload/*`), which talks to S3 server-side.
 *   1. POST get-upload-id               { keyPath, type }            → { uploadId }
 *   2. PUT  upload-part-command  (×n)   headers Key/PartNumber/UploadId/ContentLength, body = chunk → { response: { ETag } }
 *   3. POST completed-multipart-upload  { Key, UploadId, Parts }     → { success: true }
 */
export async function multipartUpload(
  config: ResolvedConfig,
  presignedUrl: string,
  file: File,
  contentType: string,
  onProgress?: ProgressFn
): Promise<void> {
  const mp = config.multipart!;
  const base = mp.basePath.replace(/\/+$/, '');
  const keyPath = keyPathFromPresignedUrl(presignedUrl);

  const { uploadId } = await requestRaw<{ uploadId?: string }>(config, `${base}/get-upload-id`, {
    method: 'POST',
    body: { keyPath, type: contentType },
  });
  if (!uploadId) throw new ApiError('Storage did not return an upload id');

  const parts: { PartNumber: number; ETag: string }[] = [];
  const total = file.size;
  let done = 0;
  const partCount = Math.max(1, Math.ceil(total / mp.chunkSize));

  for (let i = 0; i < partCount; i++) {
    const chunk = file.slice(i * mp.chunkSize, Math.min(total, (i + 1) * mp.chunkSize));
    const partNumber = i + 1;
    let etag: string | undefined;
    let lastError: unknown;
    for (let attempt = 0; attempt < PART_ATTEMPTS && !etag; attempt++) {
      try {
        const res = await xhrSend<{ response?: { ETag?: string } }>(
          config,
          'PUT',
          apiUrl(config, `${base}/upload-part-command`),
          chunk,
          {
            'Content-Type': 'application/octet-stream',
            Key: keyPath,
            PartNumber: String(partNumber),
            UploadId: uploadId,
            ContentLength: String(chunk.size),
          },
          // Bytes reaching the portal are only half the trip: it still forwards the part to S3.
          // Count a part fully only once the portal confirms it, so 100% isn't shown early.
          { withApiHeaders: true, onProgress: (loaded) => onProgress?.(done + loaded * IN_FLIGHT_WEIGHT, total) }
        );
        etag = res?.response?.ETag;
        if (!etag) lastError = new ApiError(`Storage returned no ETag for part ${partNumber}`);
      } catch (err) {
        lastError = err;
        if (err instanceof ApiError && err.status === 401) throw err;
      }
    }
    if (!etag) throw lastError instanceof Error ? lastError : new ApiError(`Upload of part ${partNumber} failed`);
    parts.push({ PartNumber: partNumber, ETag: etag });
    done += chunk.size;
    onProgress?.(done, total);
  }

  const completed = await requestRaw<{ success?: boolean }>(config, `${base}/completed-multipart-upload`, {
    method: 'POST',
    body: { Key: keyPath, UploadId: uploadId, Parts: parts },
  });
  if (!completed?.success) throw new ApiError('Storage did not confirm the upload');
}

/** Fallback without the proxy: PUT the whole file to the presigned URL (no API headers — they break the signature). */
export async function directUpload(
  config: ResolvedConfig,
  presignedUrl: string,
  file: File,
  contentType: string,
  onProgress?: ProgressFn
): Promise<void> {
  await xhrSend(config, 'PUT', presignedUrl, file, { 'Content-Type': contentType, ...config.presignedHeaders }, {
    withApiHeaders: false,
    onProgress: (loaded) => onProgress?.(loaded, file.size),
  });
}
