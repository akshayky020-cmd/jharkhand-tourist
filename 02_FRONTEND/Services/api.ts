const SESSION_KEY = 'jt_guest_session';
// Production uses same-origin /api and /uploads routes which Vercel proxies to
// the existing Render backend (see vercel.json). This avoids cross-origin
// preflight/CORS failures and keeps the auth cookie first-party.
const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
export const API_BASE_URL = configuredApiBaseUrl.replace(/\/+$/, '');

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

export const DEFAULT_API_TIMEOUT_MS = 45000;

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
}

export class ApiRequestError extends Error {
  status?: number;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(
    message: string,
    details: { status?: number; isNetworkError?: boolean; isTimeout?: boolean } = {}
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = details.status;
    this.isNetworkError = Boolean(details.isNetworkError);
    this.isTimeout = Boolean(details.isTimeout);
  }
}

function statusFallbackMessage(status: number): string {
  if (status === 401) return 'Please sign in again to continue.';
  if (status === 403) return 'You do not have permission to perform this action.';
  if (status === 404) return 'The requested information could not be found.';
  if (status === 408 || status === 504) {
    return 'The server is taking too long to respond. Please try again.';
  }
  if (status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (status >= 500) return 'The service is temporarily unavailable. Please try again shortly.';
  return 'We could not complete your request. Please try again.';
}

function looksTechnical(message: string): boolean {
  return /(failed to fetch|networkerror|load failed|typeerror|syntaxerror|unexpected token|econn|enotfound|etimedout|socket hang up|aborterror|unexpected server error)/i.test(
    message
  );
}

function serverErrorMessage(body: unknown, status: number): string {
  const raw =
    body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error.trim()
      : '';
  if (!raw || looksTechnical(raw)) return statusFallbackMessage(status);
  return raw;
}

export async function apiFetch<T>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const { timeoutMs = DEFAULT_API_TIMEOUT_MS, signal: externalSignal, ...fetchOptions } = options;
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };
  const isFormData = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
  const hasContentType = Object.keys(headers).some((key) => key.toLowerCase() === 'content-type');
  if (fetchOptions.body !== undefined && fetchOptions.body !== null && !isFormData && !hasContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const targetUrl = resolveApiUrl(url);
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(targetUrl, {
      ...fetchOptions,
      credentials: 'include',
      headers,
      signal: controller.signal,
    });

    let body: unknown;
    if (res.status !== 204 && res.status !== 205) {
      try {
        body = await res.json();
      } catch {
        if (res.ok) {
          throw new ApiRequestError('We received an unexpected response from the server. Please try again.');
        }
      }
    }

    if (!res.ok) {
      throw new ApiRequestError(serverErrorMessage(body, res.status), { status: res.status });
    }

    return body as T;
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      if (timedOut) {
        throw new ApiRequestError(
          'The server is taking too long to respond. Please check your connection and try again.',
          { isTimeout: true }
        );
      }
      throw new ApiRequestError('The request was cancelled. Please try again.', { isNetworkError: true });
    }
    throw new ApiRequestError(
      'Unable to connect to the server. Please check your internet connection and try again.',
      { isNetworkError: true }
    );
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}
