const rawApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
const isLocalBrowser =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export interface ResolveApiOptions {
  isLocal?: boolean;
  isProd?: boolean;
}

export function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url.trim());
}

export function resolveApiBaseUrl(
  rawUrl?: string,
  isLocalOrOpts: boolean | ResolveApiOptions = false
): string {
  const opts =
    typeof isLocalOrOpts === 'boolean'
      ? { isLocal: isLocalOrOpts, isProd: import.meta.env.PROD }
      : { isLocal: Boolean(isLocalOrOpts.isLocal), isProd: Boolean(isLocalOrOpts.isProd) };

  const trimmed = rawUrl?.trim().replace(/\/+$/, '');

  // Production builds must use VITE_API_URL and never fall back to localhost
  if (opts.isProd) {
    if (!trimmed || isLocalhostUrl(trimmed)) {
      return '';
    }
    return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
  }

  if (opts.isLocal) {
    return 'http://localhost:5000/api';
  }

  if (!trimmed) {
    return 'http://localhost:5000/api';
  }
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

export const API_BASE_URL = resolveApiBaseUrl(rawApiUrl, {
  isLocal: isLocalBrowser,
  isProd: import.meta.env.PROD,
});

export const API_CONFIG_ERROR: string | null = !API_BASE_URL
  ? rawApiUrl && isLocalhostUrl(rawApiUrl)
    ? 'Production build error: VITE_API_URL cannot point to localhost. Set VITE_API_URL to your Render backend URL and redeploy.'
    : 'Production build error: VITE_API_URL is not configured. Set VITE_API_URL in Cloudflare Pages Environment Variables and redeploy.'
  : null;

if (API_CONFIG_ERROR) {
  console.error(API_CONFIG_ERROR);
}

const TOKEN_STORAGE_KEY = 'flavours_staff_jwt';

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  options?: { auth?: boolean }
): Promise<T> {
  if (API_CONFIG_ERROR || !API_BASE_URL) {
    throw new Error(API_CONFIG_ERROR ?? 'Backend API URL (VITE_API_URL) is not configured.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (options?.auth !== false) {
    const token = getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }

  if (!res.ok) {
    const message = typeof json.error === 'string' ? json.error : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return json as T;
}

export const api = {
  get: <T>(path: string, opts?: { auth?: boolean }) => request<T>('GET', path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: { auth?: boolean }) =>
    request<T>('POST', path, body, opts),
  patch: <T>(path: string, body?: unknown, opts?: { auth?: boolean }) =>
    request<T>('PATCH', path, body, opts),
};
