const SESSION_KEY = 'jt_guest_session';
const DEFAULT_PRODUCTION_API_BASE_URL = 'https://jharkhand-tourist-b5ao.onrender.com';
const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
export const API_BASE_URL = (
  configuredApiBaseUrl || (import.meta.env.PROD ? DEFAULT_PRODUCTION_API_BASE_URL : '')
).replace(/\/+$/, '');

let memoryToken: string | null = null;

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

function randomSessionSuffix(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function getGuestSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  let existing = window.sessionStorage.getItem(SESSION_KEY);
  if (!existing) {
    existing = `sess_${randomSessionSuffix()}`;
    window.sessionStorage.setItem(SESSION_KEY, existing);
  }
  return existing;
}

export function resolveApiUrl(url: string): string {
  if (!url) return url;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/') && API_BASE_URL) {
    return `${API_BASE_URL}${url}`;
  }
  return url;
}

/**
 * Resolve backend-hosted media (e.g. /uploads/payment-proof/...) against the
 * configured API origin while leaving bundled frontend assets and absolute URLs
 * untouched.
 */
export function resolveMediaUrl(url: string | undefined): string {
  const raw = (url || '').trim();
  if (!raw) return '';
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  if (/^\/?uploads\//.test(raw)) {
    const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
    return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
  }
  return raw;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {}),
  };
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const hasContentType = Object.keys(headers).some((key) => key.toLowerCase() === 'content-type');
  if (options.body !== undefined && options.body !== null && !isFormData && !hasContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const targetUrl = resolveApiUrl(url);
  const res = await fetch(targetUrl, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    let errMessage = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) errMessage = body.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errMessage);
  }

  return (await res.json()) as T;
}
