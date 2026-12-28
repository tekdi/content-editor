import type { ResolvedConfig } from '../config';
import { apiUrl, deviceId, generateId, readCookie, readStorage, syncAuthCookie } from './http';

type Eid = 'IMPRESSION' | 'INTERACT' | 'ERROR';

/**
 * Sunbird telemetry, same shape and endpoint as the old generic editor (`POST /app/telemetry`,
 * form-urlencoded `event=<json>`). Fire-and-forget; only when `config.telemetry` is set.
 */
export function sendTelemetry(config: ResolvedConfig, eid: Eid, edata: Record<string, unknown>, objectId = ''): void {
  if (!config.telemetry) return;
  const userId = config.userId ?? readStorage('userId') ?? readCookie('userId') ?? '';
  const event = {
    eid,
    ver: '3.0',
    mid: `${eid}:${generateId()}`,
    ets: Date.now(),
    actor: { id: userId, type: 'User' },
    context: {
      channel: config.channel ?? '',
      pdata: config.telemetry.pdata,
      env: 'single-content-editor',
      sid: '',
      did: deviceId(),
      cdata: [],
      rollup: config.channel ? { l1: config.channel } : {},
    },
    object: { id: objectId, type: 'Content', ver: '0' },
    tags: config.channel ? [config.channel] : [],
    edata,
  };
  try {
    syncAuthCookie(config);
    void fetch(apiUrl(config, config.telemetry.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      credentials: config.withCredentials ? 'include' : 'same-origin',
      body: `event=${encodeURIComponent(JSON.stringify(event))}`,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // never let telemetry break the editor
  }
}
