import type { ResolvedConfig } from '../config';
import { ARCHIVE_MIME_TYPES, URL_MIME_TYPE, YOUTUBE_MIME_TYPE } from '../config';
import type { ContentRecord, FormValues, SelectedAsset } from '../types';
import { ApiError, deviceId, generateId, request, requestRaw } from './http';
import { directUpload, multipartUpload, type ProgressFn } from './multipart';

/** Fields asked of `content/v3/read` — the same list the legacy generic editor requests. */
const READ_FIELDS = [
  'body', 'collaborators', 'editorState', 'stageIcons', 'templateId', 'languageCode', 'template', 'gradeLevel',
  'status', 'concepts', 'versionKey', 'name', 'appIcon', 'contentType', 'owner', 'domain', 'code', 'visibility',
  'createdBy', 'description', 'language', 'mediaType', 'mimeType', 'osId', 'createdOn', 'lastUpdatedOn',
  'audience', 'ageGroup', 'attributions', 'artifactUrl', 'board', 'subject', 'keywords', 'config', 'resourceType',
  'medium', 'publisher', 'year', 'pkgVersion', 'framework', 'rejectReasons', 'rejectComment', 'topic', 'ownedBy',
  'ownershipType', 'creators', 'contributors', 'reservedDialcodes', 'qrCodeProcessId', 'channel', 'purpose',
  'assets', 'assetsMap', 'copyright', 'author', 'copyrightYear', 'origin', 'license', 'displayScore', 'courseType',
  'licenseterms', 'primaryCategory', 'additionalCategories', 'maxAttempts', 'verticals', 'programs', 'subDomain',
  'targetAgeGroup', 'primaryUser', 'contentLanguage', 'program', 'url', 'access', 'subtopic', 'subTopic',
  'resource', 'posterImage', 'appicon', 'department', 'englishName', 'streamingUrl', 'previewUrl', 'size',
].join(',');

export interface WriteResult {
  identifier: string;
  node_id?: string;
  versionKey: string;
}

interface UploadResult extends WriteResult {
  artifactUrl?: string;
  content_url?: string;
}

export interface LockInfo {
  lockKey: string;
  expiresAt?: string;
  expiresIn?: number;
}

const enc = encodeURIComponent;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function assetMimeType(asset: SelectedAsset): string {
  if (asset.kind === 'youtube') return YOUTUBE_MIME_TYPE;
  if (asset.kind === 'url') return URL_MIME_TYPE;
  return asset.mimeType;
}

/** Old editor step A: rejects YouTube videos that aren't CC-licensed. Optional (`validateYoutubeLicense`). */
export async function validateYoutubeLicense(config: ResolvedConfig, url: string): Promise<void> {
  let result: { license?: { valid?: boolean } };
  try {
    result = await request(config, 'action/asset/v3/validate?field=license', {
      method: 'POST',
      body: { request: { asset: { provider: 'youtube', url } } },
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) throw err;
    throw new ApiError(err instanceof Error && err.message ? err.message : 'Please provide valid YouTube URL', undefined, err);
  }
  if (result.license?.valid === false) throw new ApiError('Please provide valid YouTube URL — the video must have a Creative Commons license.');
}

/** curl 1 — create the content node. */
export function createContent(config: ResolvedConfig, primaryCategory: string, mimeType: string): Promise<WriteResult> {
  return request<WriteResult>(config, 'action/content/v3/create', {
    method: 'POST',
    body: {
      request: {
        content: {
          name: config.defaultContentName,
          code: generateId(),
          mimeType,
          createdBy: config.userId,
          createdFor: config.createdFor,
          contentType: config.contentType,
          resourceType: config.resourceType,
          creator: config.userName,
          framework: config.framework,
          organisation: config.organisation,
          // Without it the server answers "Required Metadata channel not set".
          channel: config.channel,
          primaryCategory,
        },
      },
    },
  });
}

/** curl 2 — lock the new content for this user. */
export function createLock(config: ResolvedConfig, identifier: string, mimeType: string): Promise<LockInfo> {
  return request<LockInfo>(config, 'action/lock/v1/create', {
    method: 'POST',
    headers: { 'X-device-Id': deviceId() },
    body: {
      request: {
        resourceId: identifier,
        resourceType: 'Content',
        resourceInfo: JSON.stringify({ identifier, mimeType, framework: config.framework, contentType: config.contentType }),
        creatorInfo: JSON.stringify({ name: config.userName, id: config.userId }),
        createdBy: config.userId,
      },
    },
  });
}

/** Keeps the lock alive (old editor: on a timer while the editor is open). */
export function refreshLock(config: ResolvedConfig, identifier: string, lockKey: string): Promise<LockInfo> {
  return request<LockInfo>(config, 'action/lock/v1/refresh', {
    method: 'PATCH',
    headers: { 'X-device-Id': deviceId() },
    body: { request: { resourceId: identifier, resourceType: 'Content', lockId: lockKey } },
  });
}

/** Presigned storage URL for a file about to be attached to `identifier`. */
async function getPresignedUrl(config: ResolvedConfig, identifier: string, fileName: string): Promise<string> {
  const result = await request<{ pre_signed_url?: string }>(config, `action/content/v3/upload/url/${enc(identifier)}`, {
    method: 'POST',
    body: { request: { content: { fileName } } },
  });
  if (!result.pre_signed_url) throw new ApiError('Server did not return an upload URL');
  return result.pre_signed_url;
}

/** Links an uploaded artifact (YouTube URL, link or storage URL) to the content — curl 3 / curl 7. */
function attachArtifact(config: ResolvedConfig, identifier: string, fileUrl: string, mimeType: string) {
  const form = new FormData();
  form.append('fileUrl', fileUrl);
  form.append('mimeType', mimeType);
  return request<UploadResult>(config, `action/content/v3/upload/${enc(identifier)}`, { method: 'POST', body: form });
}

/**
 * H5P / HTML ZIP: the server extracts the archive inside the attach call, which can time out at the
 * proxy even though it succeeds. Like the old editor, poll the portal's status endpoint every 20 s.
 */
async function waitForArchive(config: ResolvedConfig, fileUrl: string, onStatus?: (msg: string) => void): Promise<void> {
  const deadline = Date.now() + config.archivePollMs;
  while (Date.now() < deadline) {
    onStatus?.('Processing package on the server…');
    await sleep(20_000);
    const res = await requestRaw<{ success?: boolean }>(config, 'api/content-upload/get-status', {
      method: 'POST',
      body: { contenturl: fileUrl },
    });
    if (res?.success === true) return;
    if (res?.success !== false) throw new ApiError('Unable to upload content!');
  }
  throw new ApiError('The package is still being processed. Try again in a few minutes.');
}

export interface UploadCallbacks {
  onProgress?: ProgressFn;
  onStatus?: (message: string) => void;
}

/**
 * Attaches the selected asset to the content.
 * - YouTube / link: the URL itself is the artifact.
 * - File: presigned URL → bytes to storage (S3 multipart through the portal, or direct PUT)
 *   → attach the storage URL (query string stripped) → for archives, poll until extracted.
 */
export async function uploadAsset(
  config: ResolvedConfig,
  identifier: string,
  asset: SelectedAsset,
  { onProgress, onStatus }: UploadCallbacks = {}
): Promise<Partial<UploadResult>> {
  if (asset.kind !== 'file') return attachArtifact(config, identifier, asset.url, assetMimeType(asset));

  const signedUrl = await getPresignedUrl(config, identifier, asset.file.name);
  if (config.multipart) await multipartUpload(config, signedUrl, asset.file, asset.uploadContentType, onProgress);
  else await directUpload(config, signedUrl, asset.file, asset.uploadContentType, onProgress);

  const fileUrl = signedUrl.split('?')[0];
  onStatus?.('Attaching file to content…');
  try {
    return await attachArtifact(config, identifier, fileUrl, asset.mimeType);
  } catch (err) {
    if (!ARCHIVE_MIME_TYPES.includes(asset.mimeType) || (err instanceof ApiError && err.status === 401)) throw err;
    await waitForArchive(config, fileUrl, onStatus);
    return { identifier, artifactUrl: fileUrl };
  }
}

/** curl 4 / 6 — read in edit mode; the returned versionKey is required by the next update. */
export async function readContent(config: ResolvedConfig, identifier: string): Promise<ContentRecord> {
  const result = await request<{ content: ContentRecord }>(
    config,
    `action/content/v3/read/${enc(identifier)}?mode=edit&fields=${READ_FIELDS}`
  );
  return result.content;
}

/** curl 5 — PATCH update. `versionKey` must come from the latest read. */
export function updateContent(config: ResolvedConfig, identifier: string, versionKey: string, values: FormValues): Promise<WriteResult> {
  return request<WriteResult>(config, `action/content/v3/update/${enc(identifier)}`, {
    method: 'PATCH',
    body: { request: { content: { ...values, versionKey, lastUpdatedBy: config.userId } } },
  });
}

function isStaleVersion(err: unknown): boolean {
  return err instanceof ApiError && (err.code === 'ERR_STALE_VERSION_KEY' || /stale|version\s*key/i.test(err.message));
}

/**
 * Reads the latest versionKey, then updates — the spec requires a fresh read before every update.
 * If someone saved in between (`ERR_STALE_VERSION_KEY`), re-reads once and retries, as the old editor's conflict flow does.
 */
export async function readThenUpdate(config: ResolvedConfig, identifier: string, values: FormValues) {
  const current = await readContent(config, identifier);
  try {
    return await updateContent(config, identifier, current.versionKey, values);
  } catch (err) {
    if (!isStaleVersion(err)) throw err;
    const again = await readContent(config, identifier);
    return updateContent(config, identifier, again.versionKey, values);
  }
}

/** "Send for Review": moves the content from Draft to Review. */
export function submitForReview(config: ResolvedConfig, identifier: string): Promise<unknown> {
  return request<unknown>(config, `action/content/v3/review/${enc(identifier)}`, {
    method: 'POST',
    body: { request: { content: {} } },
    allowEmptyResult: true,
  });
}

/** "Limited sharing": unlisted publish. */
export function limitedShare(config: ResolvedConfig, identifier: string): Promise<unknown> {
  return request<unknown>(config, config.limitedSharingUrl!.replace('{id}', enc(identifier)), {
    method: 'POST',
    body: { request: { content: { lastPublishedBy: config.userId } } },
    allowEmptyResult: true,
  });
}
