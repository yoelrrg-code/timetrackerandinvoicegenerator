import * as AuthSession from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { BASE_URL, assertApiConfigured, refreshAccessToken } from '@/services/api';

const SECURE_KEYS = {
  accessToken: 'auth.accessToken',
  refreshToken: 'auth.refreshToken',
} as const;

// ─── Token storage (Web fallback + SecureStore native) ─────────────────────────

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      localStorage.setItem(key, value);
    } catch {}
  } else {
    await SecureStore.setItemAsync(key, value);
  }
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      localStorage.removeItem(key);
    } catch {}
  } else {
    await SecureStore.deleteItemAsync(key);
  }
}

export async function saveTokens(accessToken: string, refreshToken: string) {
  await Promise.all([
    setItem(SECURE_KEYS.accessToken, accessToken),
    setItem(SECURE_KEYS.refreshToken, refreshToken),
  ]);
}

export async function clearTokens() {
  await Promise.all([
    deleteItem(SECURE_KEYS.accessToken),
    deleteItem(SECURE_KEYS.refreshToken),
  ]);
}

export async function getStoredAccessToken(): Promise<string | null> {
  return getItem(SECURE_KEYS.accessToken);
}

export async function getStoredRefreshToken(): Promise<string | null> {
  return getItem(SECURE_KEYS.refreshToken);
}

// ─── Google OAuth ─────────────────────────────────────────────────────────────

export interface AuthUser {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
}

export interface SignInResult {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

/**
 * Initiates Google OAuth using expo-auth-session and exchanges the
 * resulting Google access token for our own JWT pair via the BFF.
 *
 * The caller should use the hook returned by useGoogleAuth() instead
 * of calling this directly — it handles the native browser flow.
 */
export async function exchangeGoogleToken(googleAccessToken: string): Promise<SignInResult> {
  assertApiConfigured();
  const res = await fetch(`${BASE_URL}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessToken: googleAccessToken }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = body?.message ?? body?.error ?? 'Authentication failed';
    throw new Error(message);
  }

  const data: SignInResult = await res.json();
  await saveTokens(data.accessToken, data.refreshToken);
  return data;
}

// ─── Sign out ─────────────────────────────────────────────────────────────────

/**
 * Revokes the session on the server (best effort, only when a refresh token
 * is stored) and always clears local tokens.
 */
export async function signOut() {
  try {
    const [accessToken, refreshToken] = await Promise.all([
      getStoredAccessToken(),
      getStoredRefreshToken(),
    ]);
    if (refreshToken) {
      await fetch(`${BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ refreshToken }),
      });
    }
  } catch {
    // Best effort — always clear local tokens regardless
  } finally {
    await clearTokens();
  }
}

// ─── Session restore ──────────────────────────────────────────────────────────

/**
 * Called on app start. Tries to restore the session from SecureStore.
 * Returns a valid access token, or null if the session has expired.
 */
export async function restoreSession(): Promise<string | null> {
  const refreshToken = await getStoredRefreshToken();
  if (!refreshToken) return null;

  const accessToken = await getStoredAccessToken();
  if (accessToken) return accessToken;

  // Access token missing — try refresh (shared single-flight implementation)
  return refreshAccessToken();
}
