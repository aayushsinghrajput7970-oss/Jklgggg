/**
 * Centralized API & WebSocket base URL resolver for AAYUSH AI.
 *
 * When deployed as a unified Node/Cloud Run service, VITE_API_BASE_URL is omitted
 * and requests use same-origin relative URLs (/api/* and /ws/live).
 *
 * When the static frontend is hosted separately on Netlify or Firebase Hosting,
 * set VITE_API_BASE_URL (e.g. https://your-backend.run.app) in the frontend
 * build environment so API calls and Live Voice/Video WebSockets connect cleanly
 * to the deployed Express backend (server.ts).
 */

export function getApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
  if (!raw) return '';
  const cleaned = raw.replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function liveWsUrl(params: Record<string, string>): string {
  const qs = new URLSearchParams(params).toString();
  const base = getApiBaseUrl();
  if (base) {
    const wsBase = base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}/ws/live?${qs}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/live?${qs}`;
}

export function detectStaticHostWithoutBackend(resp: Response, rawText = ''): string | null {
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  const looksHtml = ct.includes('text/html') || /^\s*<!doctype\s+html|^\s*<html/i.test(rawText);
  if ((resp.status === 404 || resp.status === 405) && (looksHtml || !ct.includes('json'))) {
    const hasConfiguredBase = Boolean(getApiBaseUrl());
    return hasConfiguredBase
      ? `Backend endpoint returned HTTP ${resp.status}. Verify that server.ts is deployed and running at ${getApiBaseUrl()}.`
      : 'Backend API server is not running on this static host (HTTP 404). Deploy server.ts to Cloud Run/Node.js, then set VITE_API_BASE_URL in Netlify Environment Variables and redeploy.';
  }
  return null;
}
