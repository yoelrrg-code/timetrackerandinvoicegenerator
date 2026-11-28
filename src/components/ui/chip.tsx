import {
  Pressable,
  StyleSheet,
  type AccessibilityRole,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { ThemedText } from '@/components/themed-text';
import {
  FontSize,
  FontWeight,
  MinTouchTarget,
  Radius,
  Spacing,
  touchHitSlop,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ChipRole = 'radio' | 'checkbox' | 'switch' | 'button';
type ChipSize = 'sm' | 'md';

interface ChipProps extends Omit<PressableProps, 'style' | 'children' | 'accessibilityRole'> {
  label: string;
  selected?: boolean;
  /**
   * Screen-reader semantics. Use 'radio' for single choice groups,
   * 'checkbox' for multi-select and 'switch' for on/off toggles.
   */
  role?: ChipRole;
  /** Tinted chip (e.g. user-defined tag colors). Overrides the neutral palette. */
  tint?: string;
  /** Fill color when selected. Defaults to the accent color. */
  selectedColor?: string;
  /** Transparent background when not selected. */
  outline?: boolean;
  size?: ChipSize;
  style?: StyleProp<ViewStyle>;
}

const VISUAL_HEIGHT = { sm: 36, md: MinTouchTarget } as const;

export function Chip({
  label,
  selected = false,
  role = 'button',
  tint,
  selectedColor,
  outline = false,
  size = 'sm',
  style,
  accessibilityLabel,
  accessibilityState,
  disabled,
  ...props
}: ChipProps) {
  const theme = useTheme();
  const fill = selectedColor ?? tint ?? theme.accent;

  const backgroundColor = selected
    ? fill
    : tint
      ? tint + '22'
      : outline
        ? 'transparent'
        : theme.surfaceMuted;
  const borderColor = selected ? fill : tint ?? theme.border;
  const textColor = selected ? theme.onAccent : tint ?? theme.text;

  const state =
    role === 'button'
      ? { selected, disabled: Boolean(disabled) }
      : { checked: selected, disabled: Boolean(disabled) };

  return (
    <Pressable
      accessibilityRole={role as AccessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ ...state, ...accessibilityState }}
      hitSlop={touchHitSlop(VISUAL_HEIGHT[size])}
      {...props}
      disabled={disabled}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: VISUAL_HEIGHT[size],
          paddingHorizontal: size === 'md' ? Spacing.three : Spacing.three - Spacing.one,
          backgroundColor,
          borderColor,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <ThemedText
        style={[
          styles.label,
          {
            color: textColor,
            fontSize: size === 'md' ? FontSize.bodyLarge : FontSize.footnote,
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minWidth: MinTouchTarget,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontWeight: FontWeight.semibold,
    lineHeight: 20,
  },
});
