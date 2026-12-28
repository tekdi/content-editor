import type { ResolvedConfig } from '../config';

export class ApiError extends Error {
  /** Server error code (`params.err`), e.g. `ERR_STALE_VERSION_KEY`. */
  readonly code?: string;
  constructor(message: string, readonly status?: number, readonly cause?: unknown) {
    super(message);
    this.name = 'ApiError';
    const params = (cause as { params?: { err?: string } } | undefined)?.params;
    this.code = params?.err ?? undefined;
  }
}

export const SESSION_EXPIRED_MESSAGE = 'Your session has timed out due to inactivity. Please login to resume!';

interface ServerResponse<T> {
  params?: { status?: string; errmsg?: string | null; err?: string | null };
  responseCode?: string;
  result?: T;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function readCookie(name: string): string | null {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/[.$?*|{}()[\]\\/+^]/g, '\\$&')}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Stable per-browser id, sent as `X-device-Id` on lock calls (like the legacy editor). */
export function deviceId(): string {
  const KEY = 'singleContentEditor.deviceId';
  let id = readStorage(KEY);
  if (!id) {
    id = generateId().replace(/-/g, '');
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // storage unavailable — a fresh id per load is acceptable
    }
  }
  return id;
}

export function authToken(config: ResolvedConfig): string | null {
  return config.authToken || readStorage('token') || readCookie(config.authCookieName);
}

/**
 * JS can't set a `Cookie` request header, so for cookie auth the token is written to
 * `document.cookie` and the browser attaches it. The browser only sends a cookie to the host
 * (or `authCookieDomain`) it belongs to, so the API must be on that host / domain.
 */
export function syncAuthCookie(config: ResolvedConfig): void {
  if (config.authMode === 'header') return;
  const token = authToken(config);
  if (!token || readCookie(config.authCookieName) === token) return;
  try {
    const secure = location.protocol === 'https:';
    document.cookie = [
      `${config.authCookieName}=${token}`,
      'path=/',
      config.authCookieDomain ? `domain=${config.authCookieDomain}` : '',
      // SameSite=None (needed for cross-site calls) requires Secure, which needs https.
      secure ? 'SameSite=None; Secure' : 'SameSite=Lax',
    ].filter(Boolean).join('; ');
  } catch {
    // cookies unavailable (sandboxed frame) — nothing to do
  }
}

/** Headers on every API call. Browser-controlled headers (Cookie, Origin, Referer, sec-*) can't be set from JS. */
export function baseHeaders(config: ResolvedConfig): Record<string, string> {
  syncAuthCookie(config);
  const token = config.authMode === 'cookie' ? null : authToken(config);
  const tenantId = config.tenantId ?? readStorage('tenantId');
  return {
    Accept: 'application/json',
    'user-id': 'content-editor',
    'X-Requested-With': 'XMLHttpRequest',
    'X-msgid': generateId(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(tenantId ? { tenantid: tenantId } : {}),
    // The content service reads the channel from this header when the body has none.
    ...(config.channel ? { 'X-Channel-Id': config.channel } : {}),
    ...config.headers,
  };
}

export function apiUrl(config: ResolvedConfig, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${config.baseUrl}/${path.replace(/^\/+/, '')}`;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
  /** JSON-serialised unless it is FormData / Blob / string. */
  body?: unknown;
  headers?: Record<string, string>;
  /** Some endpoints (review) answer without a `result`; accept that. */
  allowEmptyResult?: boolean;
}

function isRawBody(body: unknown): boolean {
  return (
    (typeof FormData !== 'undefined' && body instanceof FormData) ||
    (typeof Blob !== 'undefined' && body instanceof Blob) ||
    typeof body === 'string'
  );
}

async function send(config: ResolvedConfig, path: string, options: RequestOptions): Promise<{ res: Response; json: unknown }> {
  const { method = 'GET', body } = options;
  const raw = isRawBody(body);
  const headers: Record<string, string> = { ...baseHeaders(config), ...options.headers };
  // FormData: the browser sets Content-Type itself (it adds the multipart boundary).
  if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(apiUrl(config, path), {
      method,
      headers,
      credentials: config.withCredentials ? 'include' : 'same-origin',
      body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body),
    });
  } catch (err) {
    throw new ApiError(`Network error calling ${path.split('?')[0]}`, undefined, err);
  }
  if (res.status === 401) {
    config.onUnauthorized?.();
    throw new ApiError(SESSION_EXPIRED_MESSAGE, 401);
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    // non-JSON body — callers decide
  }
  return { res, json };
}

/** Calls `{base_url}/{path}` and unwraps the Sunbird-style `result`. */
export async function request<T>(config: ResolvedConfig, path: string, options: RequestOptions = {}): Promise<T> {
  const { res, json: raw } = await send(config, path, options);
  const json = raw as ServerResponse<T> | undefined;
  const statusOk = json?.params?.status ? json.params.status === 'successful' : res.ok;
  if (!res.ok || !statusOk || (json?.result === undefined && !options.allowEmptyResult)) {
    const msg = json?.params?.errmsg || json?.params?.err || `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, json);
  }
  return (json?.result ?? {}) as T;
}

/** For the portal's own `/api/*` endpoints, which answer plain JSON (no `params` / `result`). */
export async function requestRaw<T>(config: ResolvedConfig, path: string, options: RequestOptions = {}): Promise<T> {
  const { res, json } = await send(config, path, options);
  if (!res.ok) {
    const msg = (json as { message?: string } | undefined)?.message || `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, json);
  }
  return json as T;
}

/**
 * XHR send with upload progress (fetch has no upload progress events). Returns the parsed
 * JSON body, or null. `withApiHeaders` adds auth headers — never for a presigned storage URL,
 * where extra headers break the signature.
 */
export function xhrSend<T = unknown>(
  config: ResolvedConfig,
  method: 'PUT' | 'POST',
  url: string,
  body: Blob,
  headers: Record<string, string>,
  { withApiHeaders, onProgress }: { withApiHeaders: boolean; onProgress?: (loaded: number) => void }
): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    if (withApiHeaders) xhr.withCredentials = config.withCredentials;
    const all = withApiHeaders ? { ...baseHeaders(config), ...headers } : headers;
    for (const [k, v] of Object.entries(all)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => onProgress?.(e.loaded);
    xhr.onload = () => {
      if (xhr.status === 401 && withApiHeaders) {
        config.onUnauthorized?.();
        reject(new ApiError(SESSION_EXPIRED_MESSAGE, 401));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new ApiError(`Upload failed (${xhr.status})`, xhr.status));
        return;
      }
      try {
        resolve(xhr.responseText ? (JSON.parse(xhr.responseText) as T) : null);
      } catch {
        resolve(null);
      }
    };
    xhr.onerror = () => reject(new ApiError('Network error uploading file'));
    xhr.send(body);
  });
}
