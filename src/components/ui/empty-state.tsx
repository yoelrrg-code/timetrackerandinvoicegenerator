import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { FontSize, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface EmptyStateProps {
  iconName: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
}

export function EmptyState({ iconName, title, description }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View style={styles.container}>
      <View
        style={[styles.iconWrapper, { backgroundColor: theme.backgroundElement }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Ionicons name={iconName} size={36} color={theme.accent} />
      </View>
      <ThemedText type="smallBold" style={[styles.title, { color: theme.text }]}>
        {title}
      </ThemedText>
      {description && (
        <ThemedText style={[styles.desc, { color: theme.mutedForeground }]}>
          {description}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.six,
  },
  iconWrapper: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.one,
  },
  title: {
    fontSize: FontSize.headline,
    textAlign: 'center',
  },
  desc: {
    fontSize: FontSize.small,
    textAlign: 'center',
    lineHeight: 18,
  },
});
