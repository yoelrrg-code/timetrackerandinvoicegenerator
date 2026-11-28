import { resolveSystemPath } from '@/utils/deep-link';

/** Rewrites incoming native links before expo-router navigates to them. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  return resolveSystemPath(path, initial);
}
