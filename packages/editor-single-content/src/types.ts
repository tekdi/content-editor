/**
 * Public contract of `<single-content-editor>`.
 *
 * The host passes one JSON object (`element.config = {...}` or the `config` attribute).
 * Only `base_url` and `primaryCategories` are needed to render the first screen; the
 * create/save calls also need the user + channel keys below. Extra keys are kept
 * untouched so the contract can grow without breaking existing hosts.
 */

/** One card on the "Content Type" step. Key spelling follows the host JSON (`MUIicon`, `Description`). */
export interface PrimaryCategoryOption {
  name: string;
  /** Sent as `primaryCategory` on create. */
  value: string;
  /**
   * Icon: a name from the bundled set (see `CATEGORY_ICONS` in components/CategoryIcon.tsx,
   * e.g. `DescriptionOutlined`), or an image URL (`https://…`, `data:image/…`).
   */
  MUIicon?: string;
  Description?: string;
  /** Lower-case alias accepted too. */
  description?: string;
  /** Optional: restrict the upload step to these file extensions for this category (e.g. `["pdf","mp4"]`). */
  allowedFileTypes?: string[];
}

/** A file type the upload step accepts. */
export interface FileTypeOption {
  /** Extension without dot, lower case: `pdf`, `mp4`, `zip`… */
  extension: string;
  /** mimeType sent to the content API for this file. */
  mimeType: string;
  /** Content-Type used when sending the bytes to storage. Defaults to the browser's type (H5P / ZIP: octet-stream). */
  uploadContentType?: string;
  /** Shown in "Supported formats: …". Defaults to the upper-cased extension. */
  label?: string;
}

/** Host branding. Every key is optional. */
export interface SingleContentThemeConfig {
  /** Main brand color: buttons, stepper, selected card (any CSS color). */
  primary?: string;
  secondary?: string;
  buttonShape?: 'square' | 'rounded' | 'pill';
  /** CSS font-family for the whole component. Defaults to the host page's font. */
  fontFamily?: string;
}

/** Body of `action/data/v1/form/read` — the metadata form shown on step 3. */
export interface FormReadRequest {
  action: string;
  subType: string;
  type: string;
  rootOrgId?: string;
  framework?: string;
  [key: string]: unknown;
}

export interface SingleContentEditorConfig {
  /** API origin, e.g. `https://dev-lap.prathamdigital.org`. Empty string = same origin. */
  base_url: string;
  /** Alias of `base_url` (the shell components use this spelling). */
  baseurl?: string;
  /** Optional logo shown left of the stepper. */
  brandLogo?: string;
  primaryCategories: PrimaryCategoryOption[];

  // ---- Who is creating, and where (needed by create / lock / update) ----
  /** Channel / root org, e.g. `scp-channel`. Used for createdFor, organisation, X-Channel-Id. */
  channel?: string;
  /** Framework id, e.g. `pos-framework`. Used on create and to load dependent dropdown values. */
  framework?: string;
  /** Logged-in user id: `createdBy`, `lastUpdatedBy`, lock owner. */
  userId?: string;
  /** Logged-in user's display name: `creator`, lock creatorInfo. */
  userName?: string;
  /** Defaults to `[channel]`. */
  createdFor?: string[];
  /** Defaults to `[channel]`. */
  organisation?: string[];
  /** Defaults to `channel`. */
  copyright?: string;
  /** Defaults to `Resource`. */
  contentType?: string;
  /** Defaults to `Learn`. */
  resourceType?: string;
  /** Name given to a newly created content before the user types a title. Defaults to `Untitled Content`. */
  defaultContentName?: string;

  /**
   * Open an existing content (`do_…`) straight on the Metadata step, with its saved values. The Content type
   * and Upload steps are hidden. Draft content is editable; any other status (e.g. Review) is read-only.
   */
  do_id?: string;
  /** Alias of `do_id`. */
  identifier?: string;

  // ---- Upload step ----
  /**
   * Regex (string, no slashes) a YouTube URL must match. Replaces the server-side
   * `asset/v3/validate` call. A default covering youtu.be / watch / embed / shorts / live is built in.
   */
  youtubeUrlRegex?: string;
  /** Overrides the default accepted file types (PDF, MP4, WebM, MP3, WAV, EPUB, H5P, HTML ZIP). */
  fileTypes?: FileTypeOption[];
  /** Reject files larger than this. Default 150 (the old editor's `defaultContentFileSize`). */
  maxFileSizeMB?: number;
  /**
   * Storage the presigned URL points at. Default `{ provider: "aws", presigned_headers: { "x-amz-acl": "private" } }`
   * as on Pratham. The headers are used only by the direct PUT (when multipart is off).
   */
  cloudStorage?: { provider?: string; presigned_headers?: Record<string, string> };
  /**
   * Upload files through the portal's S3 multipart proxy (`/api/multipart-upload/*`, 5 MB parts), like the
   * old editor. Default: `true` (every file upload). `false` = PUT straight to the presigned URL.
   */
  multipartUpload?: boolean | { basePath?: string; chunkSizeMB?: number };
  /** Non-YouTube domains whose links are accepted as `text/x-url`. YouTube is always accepted. Default none. */
  extContWhitelistedDomains?: string[];
  /** Call `asset/v3/validate?field=license` before using a YouTube URL (rejects non-CC videos). Default false. */
  validateYoutubeLicense?: boolean;
  /** Link to the H5P guidelines shown under the drop zone. Default: the old editor's PDF. `false` hides it. */
  h5pGuidelinesUrl?: string | false;
  /** License consent text shown under the upload area (the old editor showed a CC license notice). */
  licenseConsentText?: string;
  /** Large-file mode (old "Create New Large Content"): only video, up to `maxSizeGB` (default 15), with ETA + Retry. */
  largeFileUpload?: { enabled?: boolean; maxSizeGB?: number; allowedFileTypes?: string[] };
  /** How long to keep polling `/api/content-upload/get-status` after an H5P / HTML ZIP attach times out. Default 10. */
  archiveStatusPollMinutes?: number;

  // ---- Metadata step ----
  /** Overrides the `form/read` request body. Defaults to the content review form for `framework` / `channel`. */
  formRequest?: FormReadRequest;
  /**
   * Field codes rendered first under "Basic Information", in this order. Other plain fields (text, keywords,
   * file…) follow in form order; dropdowns and framework fields go under "Taxonomy".
   */
  basicInfoFields?: string[];
  /** Taxonomy fields shown first, full width, above the two-column grid. Default `["program"]`. */
  taxonomyLeadFields?: string[];
  /** Label overrides by field code. Default `{ appicon: "Thumbnail" }`. */
  fieldLabels?: Record<string, string>;
  /** Field codes rendered with the rich-text (B / I / U / lists / link) editor. Defaults to `["description"]`. */
  richTextFields?: string[];
  /**
   * Dependent dropdowns. `mode`: options when several parent values are selected — `union` (default: the
   * terms of every selected value) or `intersection` (old editor: only terms common to all).
   * `clearDependents`: empty child fields, down the chain, whenever a parent changes (default true).
   */
  cascade?: { mode?: 'intersection' | 'union'; clearDependents?: boolean };
  /** Suggest keywords from `vocabulary/v3/term/suggest` while typing (3+ chars). Default false (500 on QA). */
  keywordSuggest?: boolean;
  /** Banner over a PDF preview. Default "Please review all the pages in this PDF." `false` hides it. */
  pdfReviewWarning?: string | false;
  /**
   * Content player (content-player-v2) used to preview uploaded content: PDF, video, audio, EPUB,
   * H5P, HTML ZIP, YouTube. `url` defaults to `{base_url}/sbplayer/libs/content-player-v2/index.html`.
   * The page is scripted (`setData`), so it must be on the same origin as the page hosting the editor.
   * `config` is passed as the Sunbird player `config` block. `false` disables it (browser preview only).
   */
  player?: false | { url?: string; config?: Record<string, unknown> };
  /**
   * "Limited sharing" (unlisted publish) next to Send for Review. Off by default — the old `/action` endpoint
   * answers 500 on QA. `true` uses it; `{ url }` points elsewhere (`{id}` is replaced), e.g. the middleware endpoint.
   */
  limitedSharing?: boolean | { url?: string };
  /** Send Sunbird telemetry (IMPRESSION / INTERACT / ERROR) to `/app/telemetry`. Default false. */
  telemetry?: boolean | { url?: string; pdata?: { id: string; ver: string; pid: string } };
  /** App icon picker: max upload size (MB, default 1). */
  appIconMaxSizeMB?: number;

  // ---- Transport ----
  /**
   * Auth JWT. When unset, `localStorage.token`, then an existing `authToken` cookie, is used.
   * How it is sent is set by `authMode`.
   */
  authToken?: string;
  /**
   * How the token is sent. `cookie` (default): written to the `authCookieName` cookie, which the
   * browser attaches to API calls (the Pratham gateway reads this). `header`: `Authorization: Bearer`.
   * `both`: cookie and header.
   */
  authMode?: 'cookie' | 'header' | 'both';
  /** Cookie name for `authMode` cookie/both. Default `authToken`. */
  authCookieName?: string;
  /**
   * Cookie `Domain`, e.g. `.prathamdigital.org`, so a page on one subdomain can send the cookie
   * to the API on another. Unset = the host page's own host only.
   */
  authCookieDomain?: string;
  /** Sent as `tenantid`. When unset, `localStorage.tenantId` is used if present. */
  tenantId?: string;
  /** Send cookies on cross-origin calls (`fetch` credentials `include`). Default true when `authMode` uses the cookie. */
  withCredentials?: boolean;
  /** Extra headers on every API call. Default `{ "user-id": "content-editor" }` is always sent. */
  headers?: Record<string, string>;

  theme?: SingleContentThemeConfig;
  [key: string]: unknown;
}

/**
 * Events dispatched on the element (`bubbles` + `composed`). Hosts subscribe by
 * name, so names and payloads must stay stable — add new ones, don't rename.
 */
export const SINGLE_CONTENT_EVENTS = [
  'single-content:ready', // { step } — config accepted and first screen rendered
  'single-content:step-change', // { step } — 'category' | 'upload' | 'metadata'
  'single-content:category-selected', // { primaryCategory }
  'single-content:created', // { identifier, versionKey, primaryCategory, mimeType }
  'single-content:uploaded', // { identifier, artifactUrl, mimeType }
  'single-content:saved', // { identifier, versionKey, values } — Save as Draft finished
  'single-content:submitted', // { identifier, status } — Send for Review finished
  'single-content:cancel', // { identifier? } — Cancel (after discard confirmation if dirty)
  'single-content:limited-shared', // { identifier } — Limited sharing (unlisted publish) finished
  'single-content:unauthorized', // {} — an API call answered 401 (session expired)
  'single-content:error', // { message, cause }
] as const;

export type SingleContentEvent = (typeof SINGLE_CONTENT_EVENTS)[number];

export type EmitFn = (event: SingleContentEvent, detail?: unknown) => void;

export type Step = 'category' | 'upload' | 'metadata';

/** What the user picked on the upload step. */
export type SelectedAsset =
  | { kind: 'file'; file: File; mimeType: string; uploadContentType: string; objectUrl: string }
  | { kind: 'youtube'; url: string; videoId: string }
  | { kind: 'url'; url: string };

/** Content record as returned by `content/v3/read` (only fields the UI relies on are typed). */
export interface ContentRecord {
  identifier: string;
  versionKey: string;
  name?: string;
  status?: string;
  mimeType?: string;
  primaryCategory?: string;
  artifactUrl?: string;
  /** Extracted package URL for H5P / HTML ZIP, set by the server after upload. */
  streamingUrl?: string;
  createdBy?: string;
  [key: string]: unknown;
}

// ---- form/read + framework/read ----

export interface RangeOption {
  key?: string;
  name?: string;
  value?: string;
}

export interface FormField {
  code: string;
  name?: string;
  label?: string;
  description?: string;
  dataType?: string;
  inputType: string;
  placeholder?: string;
  required?: boolean;
  visible?: boolean;
  editable?: boolean;
  index?: number;
  /** Codes of the fields whose options are narrowed by this field's value. */
  depends?: string[];
  range?: RangeOption[];
  renderingHints?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FrameworkAssociation {
  identifier?: string;
  name: string;
  code?: string;
  category: string;
}

export interface FrameworkTerm {
  identifier?: string;
  name: string;
  code?: string;
  index?: number;
  associations?: FrameworkAssociation[];
}

export interface FrameworkCategory {
  identifier?: string;
  code: string;
  index?: number;
  terms?: FrameworkTerm[];
}

export interface Framework {
  identifier: string;
  categories: FrameworkCategory[];
}

export type FormValues = Record<string, unknown>;
export type FormErrors = Record<string, string | undefined>;
