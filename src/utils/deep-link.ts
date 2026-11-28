const OAUTH_REDIRECT = /^[^?#]*oauthredirect(?:[/?#]|$)/;

/**
 * Decides where expo-router should navigate for an incoming system link.
 *
 * The Google OAuth redirect is consumed by expo-auth-session, not by a route,
 * so it must not navigate (or, on a cold start, it should land on the root).
 * Returning null tells expo-router to ignore the link.
 */
export function resolveSystemPath(path: string, initial: boolean): string | null {
  if (OAUTH_REDIRECT.test(path)) {
    return initial ? '/' : null;
  }
  return path;
}
