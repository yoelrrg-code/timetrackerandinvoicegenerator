import { StyleSheet, View, type ViewProps } from 'react-native';
import { useTheme } from '@/hooks/use-theme';
import { Radius, Spacing } from '@/constants/theme';

interface CardProps extends ViewProps {
  padding?: keyof typeof Spacing;
  glow?: boolean;
}

/** Surface container. Accessibility props are forwarded to the underlying View. */
export function Card({ style, padding = 'three', glow = false, children, ...props }: CardProps) {
  const theme = useTheme();
  return (
    <View
      {...props}
      style={[
        styles.card,
        {
          backgroundColor: theme.backgroundElement,
          padding: Spacing[padding],
          borderColor: glow ? theme.accent + '44' : theme.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xxl,
    borderWidth: 1,
  },
});
