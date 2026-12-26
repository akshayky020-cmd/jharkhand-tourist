const SESSION_KEY = 'jt_guest_session';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

let memoryToken: string | null = null;

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getGuestSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  let existing = window.sessionStorage.getItem(SESSION_KEY);
  if (!existing) {
    existing = `sess_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
    window.sessionStorage.setItem(SESSION_KEY, existing);
  }
  return existing;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const targetUrl = url.startsWith('/') && API_BASE_URL ? `${API_BASE_URL}${url}` : url;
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
