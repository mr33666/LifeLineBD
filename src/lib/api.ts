import { auth } from './firebase';

// In-memory Bearer token for email/password role sessions (never stored in localStorage/sessionStorage)
let customBearerToken: string | null = null;

export function setCustomAuthToken(token: string | null) {
  customBearerToken = token;
}

export function getCustomAuthToken(): string | null {
  return customBearerToken;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (customBearerToken) {
    headers.set('Authorization', `Bearer ${customBearerToken}`);
  } else {
    const currentUser = auth.currentUser;
    if (currentUser) {
      const token = await currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 429) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (payload.error === 'RESOURCE_EXHAUSTED') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    throw new Error(payload.error || 'Rate limit reached. Please wait a moment.');
  }

  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}
