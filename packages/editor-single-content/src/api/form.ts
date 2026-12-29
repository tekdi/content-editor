import type { ResolvedConfig } from '../config';
import type { FormField, Framework } from '../types';
import { request } from './http';

/** curl 7 (form read) — the metadata fields for the review form. */
export async function readMetadataForm(config: ResolvedConfig): Promise<FormField[]> {
  const result = await request<{ form?: { data?: { fields?: FormField[] } } }>(config, 'action/data/v1/form/read', {
    method: 'POST',
    body: { request: config.formRequest },
  });
  return result.form?.data?.fields ?? [];
}

/** curl 8 — taxonomy terms + associations that drive the dependent dropdowns (domain → subDomain → subject). */
export async function readFramework(config: ResolvedConfig): Promise<Framework | null> {
  if (!config.framework) return null;
  const result = await request<{ framework: Framework }>(
    config,
    `action/framework/v3/read/${encodeURIComponent(config.framework)}`
  );
  return result.framework;
}
