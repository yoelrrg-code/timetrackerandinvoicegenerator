import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { ThemedText } from '@/components/themed-text';
import { FontSize, FontWeight, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ToastVariant = 'success' | 'error' | 'info';

interface ToastOptions {
  variant?: ToastVariant;
  /** Milliseconds before auto-dismiss. Defaults to 3s (5s for errors). */
  duration?: number;
}

interface ToastState {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  show: (message: string, options?: ToastOptions) => void;
  hide: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const ICONS: Record<ToastVariant, keyof typeof Ionicons.glyphMap> = {
  success: 'checkmark-circle',
  error: 'alert-circle',
  info: 'information-circle',
};

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * App-wide, non-blocking feedback messages. Toasts render above the navigator,
 * so errors raised while a Modal is open should be shown inline instead.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const seqRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const dismiss = useCallback(
    (id: number) => {
      clearTimer();
      Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: USE_NATIVE_DRIVER }).start(() => {
        // A newer toast may have been shown during the fade-out; keep it.
        setToast((current) => (current?.id === id ? null : current));
      });
    },
    [opacity]
  );

  const show = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const variant = options.variant ?? 'info';
      const id = ++seqRef.current;
      clearTimer();
      setToast({ id, message, variant });
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: USE_NATIVE_DRIVER }).start();
      // Android announces through accessibilityLiveRegion; iOS needs an explicit announcement.
      if (Platform.OS === 'ios') {
        AccessibilityInfo.announceForAccessibility(message);
      }
      const duration = options.duration ?? (variant === 'error' ? 5000 : 3000);
      timerRef.current = setTimeout(() => dismiss(id), duration);
    },
    [dismiss, opacity]
  );

  // Reads the latest id from the ref so the context value stays stable.
  const hide = useCallback(() => {
    dismiss(seqRef.current);
  }, [dismiss]);

  useEffect(() => clearTimer, []);

  const value = useMemo(() => ({ show, hide }), [show, hide]);

  const accentColor = toast
    ? { success: theme.success, error: theme.error, info: theme.accent }[toast.variant]
    : theme.accent;

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && (
        <View pointerEvents="box-none" style={[styles.host, { top: insets.top + Spacing.two }]}>
          <Animated.View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              styles.toast,
              { opacity, backgroundColor: theme.backgroundElement, borderColor: accentColor },
            ]}
          >
            <Pressable
              onPress={() => dismiss(toast.id)}
              accessibilityRole="button"
              accessibilityLabel={toast.message}
              accessibilityHint="Dismisses this message"
              style={styles.pressable}
            >
              <Ionicons name={ICONS[toast.variant]} size={20} color={accentColor} />
              <ThemedText style={[styles.message, { color: theme.text }]}>{toast.message}</ThemedText>
            </Pressable>
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside <ToastProvider>.');
  }
  return ctx;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    alignItems: 'center',
  },
  toast: {
    width: '100%',
    maxWidth: MaxContentWidth / 2,
    borderRadius: Radius.xl,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pressable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  message: {
    flex: 1,
    fontSize: FontSize.body,
    lineHeight: 20,
    fontWeight: FontWeight.medium,
  },
});
