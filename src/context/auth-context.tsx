import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type PropsWithChildren,
} from 'react';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import {
  exchangeGoogleToken,
  signOut as authSignOut,
  restoreSession,
  getStoredAccessToken,
  getStoredRefreshToken,
  saveTokens,
  clearTokens,
  type AuthUser,
} from '@/services/auth';
import {
  ApiError,
  getMe,
  getWorkspaces,
  configureApiAuth,
  setOnSessionExpired,
  type Workspace,
} from '@/services/api';

import { Platform } from 'react-native';

// Required for expo-auth-session on Android/Web popup redirect
if (Platform.OS === 'web') {
  try {
    WebBrowser.maybeCompleteAuthSession({ skipCondition: true } as any);
  } catch (e) {
    // Ignore cross-origin popup close warnings in browsers
  }
} else {
  WebBrowser.maybeCompleteAuthSession();
}

// ─── Types ────────────────────────────────────────────────────────────────────

/** 'error': session restore failed for a recoverable reason (offline, 5xx). */
type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** The active workspace the user is working in */
  activeWorkspace: Workspace | null;
  workspaces: Workspace[];
  setActiveWorkspace: (workspace: Workspace) => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Retries the session restore after a recoverable failure (status 'error'). */
  retryRestore: () => void;
  error: string | null;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

// ─── Wire API client token handlers (module-level — runs before any render) ───
configureApiAuth({
  getAccessToken: getStoredAccessToken,
  getRefreshToken: getStoredRefreshToken,
  setTokens: saveTokens,
  clearTokens,
});

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState<string | null>(null);

  // expo-auth-session Google provider
  const [_request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    // No redirectUri override: the provider defaults to `<applicationId>:/oauthredirect`
    // on native, the only form Google accepts for Android/iOS clients.
  });

  const resetSession = useCallback(() => {
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspace(null);
    setStatus('unauthenticated');
  }, []);

  /** Loads workspaces and selects the first one (or none if the list is empty). */
  const loadWorkspaces = useCallback(async () => {
    const ws = await getWorkspaces();
    setWorkspaces(ws);
    setActiveWorkspace(ws[0] ?? null);
  }, []);

  // ─── React to unrecoverable refresh failures from the API client ─────────

  useEffect(() => {
    setOnSessionExpired(resetSession);
    return () => setOnSessionExpired(null);
  }, [resetSession]);

  // ─── Session restore on app start ─────────────────────────────────────────

  // Incremented per restore attempt and on unmount; stale attempts are ignored.
  const restoreSeqRef = useRef(0);

  const runRestore = useCallback(async () => {
    const seq = ++restoreSeqRef.current;
    const isStale = () => seq !== restoreSeqRef.current;
    setStatus('loading');
    setError(null);

    try {
      const token = await restoreSession();
      if (isStale()) return;
      if (!token) {
        resetSession();
        return;
      }

      // The stored tokens don't carry the profile, so fetch it alongside the workspaces.
      const [me] = await Promise.all([getMe(), loadWorkspaces()]);
      if (isStale()) return;
      if (me) setUser(me);
      setStatus('authenticated');
    } catch (err) {
      if (isStale()) return;
      if (err instanceof ApiError && err.status === 401) {
        // Tokens were already cleared by the API client (setOnSessionExpired).
        resetSession();
        return;
      }
      // Offline / server error: keep the stored tokens so the user can retry.
      setError(err instanceof Error ? err.message : 'Could not reach the server.');
      setStatus('error');
    }
  }, [loadWorkspaces, resetSession]);

  useEffect(() => {
    runRestore();
    return () => {
      restoreSeqRef.current++;
    };
  }, [runRestore]);

  const retryRestore = useCallback(() => {
    runRestore();
  }, [runRestore]);

  // ─── Handle Google OAuth response ─────────────────────────────────────────

  useEffect(() => {
    if (response?.type !== 'success') return;

    const { authentication } = response;
    if (!authentication?.accessToken) {
      setError('Google authentication did not return an access token.');
      return;
    }

    setStatus('loading');
    setError(null);

    exchangeGoogleToken(authentication.accessToken)
      .then(async ({ user: authUser }) => {
        setUser(authUser);
        await loadWorkspaces();
        setStatus('authenticated');
      })
      .catch(async (err: Error) => {
        // exchangeGoogleToken may already have persisted tokens (e.g. when
        // loadWorkspaces fails), so never leave a half-signed-in session.
        try {
          await clearTokens();
        } catch {
          // Best effort
        }
        resetSession();
        setError(err.message);
      });
  }, [response, loadWorkspaces, resetSession]);

  // ─── Actions ──────────────────────────────────────────────────────────────

  const signIn = useCallback(async () => {
    setError(null);
    await promptAsync();
  }, [promptAsync]);

  const handleSignOut = useCallback(async () => {
    try {
      // Revokes server-side when possible and always clears stored tokens
      await authSignOut();
    } finally {
      resetSession();
    }
  }, [resetSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      workspaces,
      activeWorkspace,
      setActiveWorkspace,
      signIn,
      signOut: handleSignOut,
      retryRestore,
      error,
    }),
    [status, user, workspaces, activeWorkspace, signIn, handleSignOut, retryRestore, error]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
