# @editor/editor-single-content

`<single-content-editor>` is a web component for creating a single piece of content in three steps:

1. **Content Type**: one card per entry in `primaryCategories`.
2. **Upload**: drop or choose a file and it is uploaded straight away (the content is created on the first upload), then played on the right in content-player-v2. A YouTube URL is attached with **Attach** (or Enter).
3. **Metadata**: a form built from `form/read`. Dependent dropdowns (domain → subDomain → subject) are driven by `framework/read`. The footer has **Save as Draft** and **Send for Review**.

The component renders inside a shadow root, so host CSS does not leak in and its CSS does not leak out. It works in any page: plain HTML, React, Angular, Next.js, and others.

## Build

```bash
npm run build:single-content        # from the repo root
npm run dev:single-content          # playground (index.html) on :4400; /action is proxied to dev-lap
```

The build writes these files to `dist/`:

| File | Use |
| --- | --- |
| `editor-single-content.iife.js` | Plain `<script>` tag. React and MUI are bundled in, and the element registers itself. |
| `editor-single-content.es.js` / `.umd.cjs` | Bundlers. React is a peer dependency. |

`npm run build:pratham` also copies the IIFE into the Pratham workspace MFE (see `scripts/publish-webcomponents.mjs`).

## Usage

```html
<script src="/webcomponents/editor-single-content.iife.js"></script>
<single-content-editor id="editor" style="display:block;height:100vh"></single-content-editor>
<script>
  const el = document.getElementById('editor');
  el.config = {
    base_url: 'https://dev-lap.prathamdigital.org',
    brandLogo: 'https://dev-lap.prathamdigital.org/logo.png',
    channel: 'scp-channel',
    framework: 'pos-framework',
    userId: '<logged-in user id>',
    userName: '<logged-in user display name>',
    primaryCategories: [
      { name: 'Learning Resource', value: 'Learning Resource', MUIicon: 'DescriptionOutlined', Description: 'PDFs, videos, audio files, documents' },
      { name: 'Story', value: 'Story', MUIicon: 'ImportContactsOutlined', Description: 'Stories, case studies, examples' },
      { name: 'Interactive', value: 'Interactive', MUIicon: 'SportsEsportsOutlined', Description: 'H5P, HTML ZIP, interactive exercises' },
      { name: 'Activity', value: 'Activity', MUIicon: 'EditOutlined', Description: 'Worksheets, exercises, hands-on tasks' }
    ]
  };
  el.addEventListener('single-content:submitted', (e) => console.log('in review', e.detail.identifier));
  el.addEventListener('single-content:cancel', () => history.back());
</script>
```

You can pass the config in either of two ways: set the `config` property to an object (as above), or set the `config` attribute to a JSON string, e.g. `el.setAttribute('config', JSON.stringify({...}))`.

When you bundle the component instead of using the script tag:

```ts
import { registerSingleContentEditor } from '@editor/editor-single-content';
registerSingleContentEditor(); // importing in a browser also auto-registers
```

## Config

Defaults match the old Sunbird generic editor on Pratham (see `live_old_editor.md`), so a host normally passes only the first block.

| Key | Required | Default | Notes |
| --- | --- | --- | --- |
| `base_url` | yes | — | Portal origin. Use `''` for the same origin. `baseurl` is also accepted. `/action/*`, `/api/*`, `/sbplayer/libs/content-player-v2/` and `/app/telemetry` are all called on it. |
| `primaryCategories` | yes | — | `{ name, value, MUIicon, Description, allowedFileTypes? }`. `value` is sent as `primaryCategory`. |
| `userId` | for create/save | — | Sent as `createdBy`, `lastUpdatedBy`, `lastPublishedBy` and the lock owner. |
| `userName` | for create | — | Sent as `creator` and in the lock's `creatorInfo`. |
| `channel` | for create | `/api/tenantConfig` → `CHANNEL_ID` | Sent as `channel` on create and `X-Channel-Id` on every call. Used as the default for `createdFor`, `organisation` and `copyright`. |
| `framework` | for create | `/api/tenantConfig` → `CONTENT_FRAMEWORK` | If `channel` or `framework` is missing, the tenant config is read (tenant id from `tenantId`, `localStorage.tenantId` or the `tenantId` cookie). |
| `brandLogo` | | — | Shown to the left of the stepper. |
| `do_id` | | — | Opens an existing content (`do_…`) directly on the Metadata step with its saved values; the Content type / Upload steps are hidden. Only its creator (`userId` = the content's `createdBy`) can edit it; anyone else sees it read-only with a banner. For the creator: Draft is editable and shows the reviewer's `rejectComment` / `rejectReasons` at the top; Live is editable (changes go live after review); Review is read-only ("This content is in review…"). Read-only views replace Save / Send for Review with Close. `identifier` is an alias. |
| **Upload** | | | |
| `fileTypes` | | PDF, MP4, WebM, MP3, WAV, EPUB, H5P, HTML ZIP | `{ extension, mimeType, label?, uploadContentType? }[]`. As in the old editor, `wav` is sent as `audio/mp3`, and H5P/ZIP go to storage as `application/octet-stream`. |
| `maxFileSizeMB` | | no limit | Optional size cap. Files are uploaded in 5 MB chunks, so no limit is needed; when set, it is checked and shown under the drop zone. |
| `multipartUpload` | | `true` | Uploads through the portal's `/api/multipart-upload/*` in 5 MB parts, like the old editor. `false` = PUT straight to the presigned URL. `{ basePath, chunkSizeMB }` to change it. |
| `cloudStorage` | | `{ provider: "aws", presigned_headers: { "x-amz-acl": "private" } }` | `presigned_headers` is used only by the direct PUT. For `provider: "azure"`, the default header is `x-ms-blob-type: BlockBlob`. |
| `archiveStatusPollMinutes` | | `10` | When attaching an H5P/HTML ZIP times out, `/api/content-upload/get-status` is polled every 20 s for this long. |
| `largeFileUpload` | | off | `{ enabled, maxSizeGB = 15, allowedFileTypes = ["mp4","webm"] }`. Video only; the URL field is hidden; shows progress, ETA and Retry. |
| `youtubeUrlRegex` | | built in | Regex source string. Covers youtu.be, `watch?v=`, `/embed/`, `/shorts/` and `/live/`. |
| `validateYoutubeLicense` | | `false` | Calls `asset/v3/validate?field=license` first, which rejects videos without a CC license, as the old editor does. |
| `extContWhitelistedDomains` | | none | Other domains whose links are accepted, as `text/x-url` (old `extContWhitelistedDomains`). |
| `h5pGuidelinesUrl` | | the old editor's guidelines PDF | `false` hides the link. |
| `licenseConsentText` | | — | Text shown under the upload area (the old editor showed a CC license notice). |
| **Metadata** | | | |
| `formRequest` | | content review form (`popup`, `editMode` set) | The body of `form/read`. |
| `basicInfoFields` | | `name, description, englishName, keywords, appicon` | Shown first under **Basic Information**, in this order; other plain fields (text, keywords, file) follow. Dropdowns, framework categories and dependent fields go under **Taxonomy**, in a two-column grid. |
| `fieldLabels` | | `{ appicon: "Thumbnail" }` | Label overrides by field code. |
| `taxonomyLeadFields` | | `["program"]` | Taxonomy fields shown first, full width, above the grid. |
| `richTextFields` | | `["description"]` | Fields that get the B / I / U / list / link editor. |
| `cascade` | | `{ mode: "union", clearDependents: true }` | Dependent dropdowns: with several parent values selected, the terms of every selected value are offered (`mode: "intersection"` = only terms common to all, as the old editor did). Changing a parent empties its dependent fields, down the chain; `clearDependents: false` keeps the values that are still valid. |
| `keywordSuggest` | | `false` | Suggestions from `vocabulary/v3/term/suggest` (that endpoint returns 500 on QA). |
| `appIconMaxSizeMB` | | `1` | App icon picker: search my/all images (10 per page, "Load more" for the next 10) or upload a JPG/PNG. Saved to the content as `appIcon`. |
| `pdfReviewWarning` | | "Please review all the pages in this PDF." | `false` hides it. |
| `player` | | `{ url: "{base_url}/sbplayer/libs/content-player-v2/index.html" }` | content-player-v2 (the players MFE build), used to preview uploaded PDF, video, audio, EPUB, H5P, HTML ZIP and YouTube. The editor calls the page's `setData()`, so it must be on the same origin as the host page; otherwise a browser preview of the file is shown. `config` overrides the Sunbird `config` block (default: no end page, no exit / share / download). `false` disables it. |
| `limitedSharing` | | off | `true` adds "Limited sharing" (unlisted publish) next to Send for Review. `{ url }` points it elsewhere (`{id}` is replaced). The old `/action/content/v3/unlisted/publish` returns 500 on QA. |
| `telemetry` | | off | `true` sends IMPRESSION / INTERACT / ERROR to `/app/telemetry`, as the old editor did. |
| `contentType` / `resourceType` | | `Resource` / `Learn` | Sent on create. |
| `defaultContentName` | | `Untitled Content` | The name given at create. The title field shows it as empty. |
| **Transport** | | | |
| `authToken` | | `localStorage.token`, then an existing `authToken` cookie | The JWT. How it is sent is set by `authMode`. |
| `authMode` | | `"cookie"` | `cookie`: written to the `authCookieName` cookie, which the browser sends with API calls (the Pratham gateway reads it there). `header`: `Authorization: Bearer …`. `both`: cookie and header. |
| `authCookieName` | | `"authToken"` | Cookie name used for the token. |
| `authCookieDomain` | | — (host page only) | e.g. `.prathamdigital.org`, so a page on one subdomain sends the cookie to an API on another. |
| `tenantId` | | `localStorage.tenantId` | Sent as the `tenantid` header. |
| `withCredentials` | | `true` (cookie modes), `false` (`header`) | Sends cookies on cross-origin calls. The API must answer with `Access-Control-Allow-Credentials: true` and the exact origin. |
| `headers` | | — | Extra headers for every API call. `user-id: content-editor` and `X-Requested-With` are always sent. |
| `theme` | | — | `{ primary, secondary, buttonShape: 'square' \| 'rounded' \| 'pill', fontFamily }` |

`MUIicon` takes one of the icon names bundled in `src/components/CategoryIcon.tsx` (exported as `CATEGORY_ICONS`), or an image URL. The icon set is curated to keep the IIFE small. To support another icon, add it to that file.

## Events

Every event bubbles and is `composed`, so it crosses the shadow root. The payload is in `event.detail`.

| Event | Detail |
| --- | --- |
| `single-content:ready` | `{ step, identifier? }` |
| `single-content:step-change` | `{ step }`, where `step` is `category`, `upload` or `metadata` |
| `single-content:category-selected` | `{ primaryCategory }` |
| `single-content:created` | `{ identifier, versionKey, primaryCategory, mimeType }` |
| `single-content:uploaded` | `{ identifier, artifactUrl, mimeType }` |
| `single-content:saved` | `{ identifier, versionKey, values }`. `values` holds only the changed fields. |
| `single-content:submitted` | `{ identifier, status }` |
| `single-content:cancel` | `{ identifier? }`. Fired after the discard confirmation if there were unsaved changes. |
| `single-content:limited-shared` | `{ identifier }` |
| `single-content:unauthorized` | `{}`. An API call answered 401; the component shows the session-timeout dialog. |
| `single-content:error` | `{ message, cause }` |

## API sequence

Same calls, payloads and order as the old generic editor.

| Action | Calls |
| --- | --- |
| Open, without `channel`/`framework` | `GET /api/tenantConfig?tenantId=…` |
| File dropped / URL attached, first time | [`asset/v3/validate?field=license` if enabled] → `content/v3/create` → `lock/v1/create` → upload → `content/v3/read` |
| Upload a YouTube URL or link | `content/v3/upload/{id}` (multipart: `fileUrl` = the URL, `mimeType` = `video/x-youtube` or `text/x-url`) |
| Upload a file | `content/v3/upload/url/{id}` → `/api/multipart-upload/get-upload-id` → `upload-part-command` ×n (5 MB) → `completed-multipart-upload` → `content/v3/upload/{id}` (`fileUrl` = presigned URL without its query string) |
| H5P / HTML ZIP attach times out | Poll `POST /api/content-upload/get-status` `{ contenturl }` every 20 s |
| While the editor is open | `PATCH lock/v1/refresh` on a timer, once a lock was taken |
| Change the category after create | `read` → PATCH `content/v3/update/{id}` with `{ primaryCategory }` |
| Replace the asset after create | PATCH `mimeType` if it changed, then upload again on the same content |
| Metadata step | `data/v1/form/read`, `framework/v3/read/{framework}`; app icon: `composite/v3/search`, or `content/v3/create` + `upload` for a new image |
| Save as Draft | `read` (for a fresh `versionKey`) → PATCH `update` (changed fields + `name`, `contentType`, `mimeType`, and `copyright` if empty) → `read`. On `ERR_STALE_VERSION_KEY`, it re-reads and retries once. |
| Send for Review | Validate required fields → save as above → `content/v3/review/{id}` → `read` |
| Limited sharing | Confirm → save → `content/v3/unlisted/publish/{id}` `{ lastPublishedBy }` |

## Not included

- **Read-only player settings sidebar** (overlay / page number / orientation for PDF and EPUB): the old editor only displayed it, and the design has no place for it.
- **Reviewer actions** (publish, request changes, retire, ECAR download): a separate review screen, not part of creating content.
