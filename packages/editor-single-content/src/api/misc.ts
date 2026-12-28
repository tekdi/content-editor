import type { ResolvedConfig } from '../config';
import { readCookie, readStorage, request, requestRaw } from './http';

export interface TenantConfig {
  CHANNEL_ID?: string;
  CONTENT_FRAMEWORK?: string;
  [key: string]: unknown;
}

/**
 * Old editor bootstrap: channel + content framework from the portal's tenant config.
 * Used only when the host config leaves `channel` / `framework` out. Cached like the MFE does.
 */
export async function readTenantConfig(config: ResolvedConfig): Promise<TenantConfig | null> {
  const tenantId = config.tenantId ?? readStorage('tenantId') ?? readCookie('tenantId');
  if (!tenantId) return null;
  const cacheKey = `tenantConfig_${tenantId}`;
  const cached = readStorage(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as TenantConfig;
    } catch {
      // fall through to a fresh read
    }
  }
  const result = await requestRaw<TenantConfig>(config, `api/tenantConfig?tenantId=${encodeURIComponent(tenantId)}`);
  try {
    localStorage.setItem(cacheKey, JSON.stringify(result));
  } catch {
    // storage unavailable
  }
  return result;
}

/** Keyword suggestions (`keywordSuggest`). Returns [] on any failure — the endpoint is 500 on QA. */
export async function suggestKeywords(config: ResolvedConfig, text: string): Promise<string[]> {
  try {
    const result = await request<{ terms?: { lemma?: string }[] }>(config, 'action/vocabulary/v3/term/suggest', {
      method: 'POST',
      body: { request: { text, limit: 100 } },
    });
    return (result.terms ?? []).map((t) => t.lemma ?? '').filter(Boolean);
  } catch {
    return [];
  }
}
