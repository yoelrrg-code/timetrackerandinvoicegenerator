import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useTheme } from '@/hooks/use-theme';
import { ThemedText } from '@/components/themed-text';
import { FontSize, FontWeight, Radius, Spacing } from '@/constants/theme';

type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'muted';

const INVOICE_STATUS_MAP: Record<string, BadgeVariant> = {
  draft: 'muted',
  sent: 'warning',
  paid: 'success',
  cancelled: 'error',
};

interface BadgeProps extends Omit<ViewProps, 'children'> {
  label: string;
  variant?: BadgeVariant;
  /** Convenience: pass an invoice status string and auto-map to variant */
  invoiceStatus?: string;
  /** Optional trailing element (e.g. a chevron icon), rendered in the badge color. */
  trailing?: (color: string) => ReactNode;
}

export function Badge({ label, variant, invoiceStatus, trailing, style, ...props }: BadgeProps) {
  const theme = useTheme();
  const resolvedVariant = invoiceStatus
    ? (INVOICE_STATUS_MAP[invoiceStatus] ?? 'default')
    : (variant ?? 'default');

  const colorMap: Record<BadgeVariant, { bg: string; text: string }> = {
    default: { bg: theme.accent + '22', text: theme.accent },
    success: { bg: theme.success + '22', text: theme.success },
    warning: { bg: theme.warning + '22', text: theme.warning },
    error: { bg: theme.error + '22', text: theme.error },
    muted: { bg: theme.surfaceMuted, text: theme.mutedForeground },
  };

  const { bg, text } = colorMap[resolvedVariant];

  return (
    <View
      accessibilityLabel={label}
      {...props}
      style={[styles.badge, { backgroundColor: bg }, style]}
    >
      <ThemedText style={[styles.label, { color: text }]}>{label}</ThemedText>
      {trailing?.(text)}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.half,
  },
  label: {
    fontSize: FontSize.footnote,
    fontWeight: FontWeight.semibold,
    textTransform: 'capitalize',
  },
});
