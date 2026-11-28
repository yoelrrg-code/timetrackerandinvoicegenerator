import { View, type StyleProp, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';

type KpiAmountProps = {
  /** Totals from formatCurrencyTotals, e.g. "$1.00 · €2.00". */
  formatted: string;
  color: string;
  style?: StyleProp<TextStyle>;
};

/**
 * Renders one line per currency. Each line shrinks to fit its card instead of
 * wrapping, so an amount is never broken in the middle of its digits.
 */
export function KpiAmount({ formatted, color, style }: KpiAmountProps) {
  return (
    <View style={{ alignSelf: 'stretch' }}>
      {formatted.split(' · ').map((line) => (
        <ThemedText
          key={line}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={[style, { color }]}
        >
          {line}
        </ThemedText>
      ))}
    </View>
  );
}
