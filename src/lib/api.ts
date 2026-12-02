import { auth } from './firebase';

// Token disimpan hanya di memori JavaScript (tidak pernah di localStorage/sessionStorage)
let inMemoryCustomToken: string | null = null;

export function setInMemoryToken(token: string | null) {
  inMemoryCustomToken = token;
}

export function getInMemoryToken(): string | null {
  return inMemoryCustomToken;
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (inMemoryCustomToken) {
    return inMemoryCustomToken;
  }
  const currentUser = auth.currentUser;
  if (currentUser) {
    return await currentUser.getIdToken();
  }
  return null;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getActiveBearerToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message = data?.error || `Terjadi kesalahan (${res.status}).`;
    throw new Error(message);
  }

  return data as T;
}

export async function fetchProtectedProofBlobUrl(paymentId: number): Promise<string> {
  const token = await getActiveBearerToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`/api/payments/${paymentId}/proof`, { headers });
  if (!res.ok) {
    throw new Error('Gagal memuat gambar bukti transfer.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
