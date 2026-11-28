import * as Haptics from 'expo-haptics';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/hooks/use-theme';
import { ThemedText } from '@/components/themed-text';
import { FontSize, FontWeight, MinTouchTarget, Radius, Spacing } from '@/constants/theme';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

const PADDING_H = { sm: Spacing.three - Spacing.one, md: Spacing.three, lg: Spacing.four - Spacing.one } as const;
const FONT_SIZE = { sm: FontSize.small, md: FontSize.callout, lg: FontSize.bodyLarge } as const;
// Every size meets the minimum touch target; larger sizes are taller.
const MIN_HEIGHT = { sm: MinTouchTarget, md: 48, lg: 56 } as const;

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled,
  onPress,
  style,
  accessibilityLabel,
  accessibilityState,
  ...props
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = Boolean(disabled || loading);

  const handlePress = (e: GestureResponderEvent) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress?.(e);
  };

  const bgColor = {
    primary: theme.accent,
    secondary: theme.muted,
    ghost: 'transparent',
    destructive: theme.error,
  }[variant];

  const textColor = {
    primary: theme.accentForeground,
    secondary: theme.text,
    ghost: theme.accent,
    destructive: theme.onAccent,
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading, ...accessibilityState }}
      {...props}
      disabled={isDisabled}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bgColor,
          minHeight: MIN_HEIGHT[size],
          paddingHorizontal: PADDING_H[size],
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
          alignSelf: fullWidth ? 'stretch' : 'auto',
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: theme.border,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <ThemedText
          style={[styles.label, { color: textColor, fontSize: FONT_SIZE[size] }]}
        >
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  label: {
    fontWeight: FontWeight.semibold,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
});
