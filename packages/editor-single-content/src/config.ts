import type { FileTypeOption, FormReadRequest, PrimaryCategoryOption, SingleContentEditorConfig } from './types';

/**
 * Accepted on the upload step unless the host passes `fileTypes`. mimeTypes match the old generic
 * editor exactly (including `wav` → `audio/mp3`, which is what that editor sends).
 */
export const DEFAULT_FILE_TYPES: FileTypeOption[] = [
  { extension: 'pdf', mimeType: 'application/pdf', label: 'PDF' },
  { extension: 'mp4', mimeType: 'video/mp4', label: 'MP4' },
  { extension: 'webm', mimeType: 'video/webm', label: 'WebM' },
  { extension: 'mp3', mimeType: 'audio/mp3', label: 'MP3' },
  { extension: 'wav', mimeType: 'audio/mp3', label: 'WAV' },
  { extension: 'epub', mimeType: 'application/epub', label: 'EPUB' },
  { extension: 'h5p', mimeType: 'application/vnd.ekstep.h5p-archive', label: 'H5P', uploadContentType: 'application/octet-stream' },
  { extension: 'zip', mimeType: 'application/vnd.ekstep.html-archive', label: 'HTML ZIP', uploadContentType: 'application/octet-stream' },
];

export const YOUTUBE_MIME_TYPE = 'video/x-youtube';
export const URL_MIME_TYPE = 'text/x-url';
/** Archives the server extracts after upload; the attach call can time out while it does. */
export const ARCHIVE_MIME_TYPES = ['application/vnd.ekstep.h5p-archive', 'application/vnd.ekstep.html-archive'];

/**
 * youtu.be/ID, youtube.com/watch?v=ID (any param order), /embed/ID, /shorts/ID, /live/ID, /v/ID,
 * on www. / m. / music. and youtube-nocookie.com. Video ids are 11 chars of [A-Za-z0-9_-].
 */
export const DEFAULT_YOUTUBE_REGEX =
  '^(?:https?:\\/\\/)?(?:(?:www|m|music)\\.)?(?:youtube\\.com\\/(?:watch\\?(?:[^#]*&)?v=|embed\\/|shorts\\/|live\\/|v\\/)|youtube-nocookie\\.com\\/embed\\/|youtu\\.be\\/)([A-Za-z0-9_-]{11})(?:[?&#][^\\s]*)?$';

/** Order of the "Basic Information" section (from the design); fields not listed go under "Details". */
export const DEFAULT_BASIC_INFO_FIELDS = ['name', 'description', 'englishName', 'keywords', 'appicon'];
export const DEFAULT_RICH_TEXT_FIELDS = ['description'];
export const DEFAULT_CONTENT_NAME = 'Untitled Content';
export const DEFAULT_MAX_FILE_MB = 150;
export const DEFAULT_H5P_GUIDELINES = '/content-plugins/org.ekstep.uploadcontent-1.6/assets/h5pcontentguidelines.pdf';
export const DEFAULT_PDF_WARNING = 'Please review all the pages in this PDF.';

/** The old editor's `window.config.previewConfig`. */
export const DEFAULT_PREVIEW_CONFIG: Record<string, unknown> = {
  repos: ['/sunbird-plugins/renderer'],
  plugins: [{ id: 'org.sunbird.player.endpage', ver: 1.1, type: 'plugin' }],
  showEndPage: false,
  overlay: { showUser: false },
};

/** Normalized config: aliases resolved, defaults applied. Components read only this shape. */
export interface ResolvedConfig {
  raw: SingleContentEditorConfig;
  baseUrl: string;
  brandLogo?: string;
  categories: PrimaryCategoryOption[];
  channel?: string;
  framework?: string;
  userId?: string;
  userName?: string;
  createdFor?: string[];
  organisation?: string[];
  copyright?: string;
  contentType: string;
  resourceType: string;
  defaultContentName: string;
  identifier?: string;
  youtubeRegex: RegExp;
  /** Lower-case hosts accepted as `text/x-url` (YouTube is handled separately). */
  urlDomains: string[];
  validateYoutubeLicense: boolean;
  fileTypes: FileTypeOption[];
  maxFileSizeBytes: number;
  largeFile: { enabled: boolean; maxSizeBytes: number; allowedFileTypes: string[] };
  storageProvider: string;
  presignedHeaders: Record<string, string>;
  /** null = direct PUT to the presigned URL. */
  multipart: { basePath: string; chunkSize: number } | null;
  archivePollMs: number;
  h5pGuidelinesUrl: string | null;
  licenseConsentText?: string;
  formRequest: FormReadRequest;
  basicInfoFields: string[];
  richTextFields: string[];
  cascade: { mode: 'intersection' | 'union'; clearDependents: boolean };
  keywordSuggest: boolean;
  pdfWarning: string | null;
  player: { previewUrl: string; previewConfig: Record<string, unknown> } | null;
  limitedSharingUrl: string | null;
  telemetry: { url: string; pdata: { id: string; ver: string; pid: string } } | null;
  appIconMaxSizeBytes: number;
  authToken?: string;
  authMode: 'cookie' | 'header' | 'both';
  authCookieName: string;
  authCookieDomain?: string;
  tenantId?: string;
  withCredentials: boolean;
  headers: Record<string, string>;
  /** Set by the view: called when any API call answers 401. */
  onUnauthorized?: () => void;
}

function compileRegex(source: string | undefined): RegExp {
  if (source) {
    try {
      return new RegExp(source, 'i');
    } catch {
      console.warn('[single-content-editor] Invalid "youtubeUrlRegex" — using the built-in pattern.');
    }
  }
  return new RegExp(DEFAULT_YOUTUBE_REGEX, 'i');
}

function nonEmpty<T>(list: T[] | undefined): T[] | undefined {
  return list && list.length ? list : undefined;
}

const MB = 1024 * 1024;

export function resolveConfig(config: SingleContentEditorConfig): ResolvedConfig {
  const channel = config.channel;
  const authMode = config.authMode === 'header' || config.authMode === 'both' ? config.authMode : 'cookie';
  const baseUrl = String(config.base_url ?? config.baseurl ?? '').replace(/\/+$/, '');
  const prefix = (path: string) => (/^https?:\/\//i.test(path) ? path : `${baseUrl}/${path.replace(/^\/+/, '')}`);

  const storageProvider = (config.cloudStorage?.provider ?? 'aws').toLowerCase();
  const multipartOpt = config.multipartUpload ?? storageProvider === 'aws';
  const multipart =
    multipartOpt === false
      ? null
      : {
          basePath: (typeof multipartOpt === 'object' && multipartOpt.basePath) || 'api/multipart-upload',
          chunkSize: Math.max(5, (typeof multipartOpt === 'object' && multipartOpt.chunkSizeMB) || 5) * MB, // S3 minimum part size is 5 MB
        };

  const largeFile = {
    enabled: config.largeFileUpload?.enabled === true,
    maxSizeBytes: (config.largeFileUpload?.maxSizeGB ?? 15) * 1024 * MB,
    allowedFileTypes: (config.largeFileUpload?.allowedFileTypes ?? ['mp4', 'webm']).map((e) => e.replace(/^\./, '').toLowerCase()),
  };

  let fileTypes = (nonEmpty(config.fileTypes) ?? DEFAULT_FILE_TYPES).map((t) => ({
    ...t,
    extension: t.extension.replace(/^\./, '').toLowerCase(),
  }));
  if (largeFile.enabled) {
    const filtered = fileTypes.filter((t) => largeFile.allowedFileTypes.includes(t.extension));
    if (filtered.length) fileTypes = filtered;
  }

  const limited = config.limitedSharing;
  const telemetry = config.telemetry;
  const player = config.player;

  return {
    raw: config,
    baseUrl,
    brandLogo: config.brandLogo,
    categories: Array.isArray(config.primaryCategories) ? config.primaryCategories : [],
    channel,
    framework: config.framework,
    userId: config.userId,
    userName: config.userName,
    createdFor: nonEmpty(config.createdFor) ?? (channel ? [channel] : undefined),
    organisation: nonEmpty(config.organisation) ?? (channel ? [channel] : undefined),
    copyright: config.copyright ?? channel,
    contentType: config.contentType ?? 'Resource',
    resourceType: config.resourceType ?? 'Learn',
    defaultContentName: config.defaultContentName ?? DEFAULT_CONTENT_NAME,
    identifier: config.identifier || undefined,
    youtubeRegex: compileRegex(config.youtubeUrlRegex),
    urlDomains: (config.extContWhitelistedDomains ?? [])
      .map((d) => d.trim().toLowerCase().replace(/^www\./, ''))
      .filter((d) => d && !/(^|\.)(youtube\.com|youtu\.be)$/.test(d)),
    validateYoutubeLicense: config.validateYoutubeLicense === true,
    fileTypes,
    maxFileSizeBytes: largeFile.enabled
      ? largeFile.maxSizeBytes
      : (config.maxFileSizeMB && config.maxFileSizeMB > 0 ? config.maxFileSizeMB : DEFAULT_MAX_FILE_MB) * MB,
    largeFile,
    storageProvider,
    presignedHeaders:
      config.cloudStorage?.presigned_headers ??
      (storageProvider === 'azure' ? { 'x-ms-blob-type': 'BlockBlob' } : storageProvider === 'aws' ? { 'x-amz-acl': 'private' } : {}),
    multipart,
    archivePollMs: (config.archiveStatusPollMinutes ?? 10) * 60 * 1000,
    h5pGuidelinesUrl: config.h5pGuidelinesUrl === false ? null : prefix(config.h5pGuidelinesUrl ?? DEFAULT_H5P_GUIDELINES),
    licenseConsentText: config.licenseConsentText || undefined,
    formRequest: config.formRequest ?? {
      action: 'review',
      subType: 'resource',
      type: 'content',
      ...(channel ? { rootOrgId: channel } : {}),
      ...(config.framework ? { framework: config.framework } : {}),
      popup: true,
      editMode: true,
    },
    basicInfoFields: config.basicInfoFields ?? DEFAULT_BASIC_INFO_FIELDS,
    richTextFields: config.richTextFields ?? DEFAULT_RICH_TEXT_FIELDS,
    cascade: {
      mode: config.cascade?.mode === 'union' ? 'union' : 'intersection',
      clearDependents: config.cascade?.clearDependents !== false,
    },
    keywordSuggest: config.keywordSuggest === true,
    pdfWarning: config.pdfReviewWarning === false ? null : (config.pdfReviewWarning ?? DEFAULT_PDF_WARNING),
    player:
      player === false
        ? null
        : {
            previewUrl: prefix(player?.previewUrl ?? '/content/preview/preview.html'),
            previewConfig: player?.previewConfig ?? DEFAULT_PREVIEW_CONFIG,
          },
    limitedSharingUrl: !limited
      ? null
      : (typeof limited === 'object' && limited.url) || 'action/content/v3/unlisted/publish/{id}',
    telemetry: !telemetry
      ? null
      : {
          url: (typeof telemetry === 'object' && telemetry.url) || 'app/telemetry',
          pdata: (typeof telemetry === 'object' && telemetry.pdata) || { id: 'dev.admin.portal', ver: '1.0.0', pid: 'admin-portal.singleContentEditor' },
        },
    appIconMaxSizeBytes: (config.appIconMaxSizeMB ?? 1) * MB,
    authToken: config.authToken,
    authMode,
    authCookieName: config.authCookieName || 'authToken',
    authCookieDomain: config.authCookieDomain,
    tenantId: config.tenantId,
    withCredentials: config.withCredentials ?? authMode !== 'header',
    headers: config.headers ?? {},
  };
}

/** Config keys each API action needs — checked before the call so the user sees a clear message. */
export const REQUIRED_FOR = {
  create: ['channel', 'framework', 'userId', 'userName'],
  save: ['userId'],
} as const;

export function missingConfig(config: ResolvedConfig, action: keyof typeof REQUIRED_FOR): string[] {
  return REQUIRED_FOR[action].filter((key) => !config[key]);
}
