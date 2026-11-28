import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type DimensionValue,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Optional element rendered on the right side of the title row. */
  headerRight?: ReactNode;
  /**
   * Wrap the content in a ScrollView. Disable when the content already
   * contains a virtualized list (FlatList) to avoid nesting it in a ScrollView.
   */
  scroll?: boolean;
  maxHeight?: DimensionValue;
  /** Called after the Modal finished dismissing (iOS only, see RN Modal docs). */
  onDismiss?: () => void;
  children: ReactNode;
}

/**
 * Bottom sheet modal. Handles the backdrop, keyboard avoidance on iOS and
 * Android, the Android back button and the bottom safe-area inset.
 * See https://docs.expo.dev/guides/keyboard-handling/
 */
export function Sheet({
  visible,
  onClose,
  title,
  headerRight,
  scroll = true,
  maxHeight = '85%',
  onDismiss,
  children,
}: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      {/* Expo apps are edge-to-edge on Android, so the window does not resize for
          the keyboard; 'padding' is the documented behavior on both platforms. */}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={[styles.overlay, { backgroundColor: theme.overlay }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: theme.background,
                borderColor: theme.border,
                maxHeight,
                paddingBottom: Spacing.four + insets.bottom,
              },
            ]}
          >
            <View style={styles.titleRow}>
              <ThemedText type="smallBold" accessibilityRole="header" style={styles.title}>
                {title}
              </ThemedText>
              {headerRight}
            </View>
            {scroll ? (
              <ScrollView
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {children}
              </ScrollView>
            ) : (
              <View style={[styles.content, styles.flexShrink]}>{children}</View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    borderTopWidth: 1,
    paddingTop: Spacing.four,
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.one,
  },
  title: { fontSize: FontSize.headline, flexShrink: 1 },
  content: { gap: Spacing.two },
});
