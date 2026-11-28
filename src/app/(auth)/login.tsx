import { StyleSheet, View, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Card } from '@/components/ui/card';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function LoginScreen() {
  const { status, signIn, error } = useAuth();
  const theme = useTheme();

  const isLoading = status === 'loading';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe}>
        {/* Header */}
        <View style={styles.hero}>
          <Image
            source={require('@/assets/images/logo.svg')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <ThemedText type="title" style={styles.title} accessibilityRole="header">
            Work Time Tracker & Invoice Generator
          </ThemedText>
          <ThemedText style={[styles.subtitle, { color: theme.mutedForeground }]}>
            Track time, manage projects, generate invoices.
          </ThemedText>
        </View>

        {/* Login card */}
        <Card style={styles.card}>
          {error && (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[styles.errorBanner, { backgroundColor: theme.error + '18' }]}
            >
              <ThemedText style={[styles.errorText, { color: theme.error }]}>
                {error === 'no_invitation' || error?.includes('invitation')
                  ? 'Your account does not have an invitation. Ask your workspace owner to invite you.'
                  : error}
              </ThemedText>
            </View>
          )}

          <Button
            label="Sign in with Google"
            onPress={signIn}
            loading={isLoading}
            fullWidth
            size="lg"
          />

          <ThemedText style={[styles.hint, { color: theme.mutedForeground }]}>
            Only invited accounts can sign in.
          </ThemedText>
        </Card>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safe: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    justifyContent: 'center',
    gap: Spacing.four,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.two,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    marginBottom: Spacing.two,
  },
  title: {
    fontSize: 28,
    textAlign: 'center',
    lineHeight: 36
  },
  subtitle: {
    fontSize: FontSize.callout,
    textAlign: 'center',
    lineHeight: 22,
  },
  card: {
    gap: Spacing.three,
  },
  errorBanner: {
    borderRadius: Radius.md,
    padding: Spacing.two,
  },
  errorText: {
    fontSize: FontSize.small,
    lineHeight: 18,
  },
  hint: {
    fontSize: FontSize.footnote,
    textAlign: 'center',
  },
});
