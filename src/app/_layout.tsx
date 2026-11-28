import { useEffect, useState, type ReactNode } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme, ActivityIndicator, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { ToastProvider } from '@/components/ui/toast';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { FontSize, FontWeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { status, error, retryRestore } = useAuth();
  const colorScheme = useColorScheme();
  const theme = useTheme();
  // Only the initial session restore (and its retries) blocks the navigator.
  // Later 'loading' states (e.g. during sign-in) keep the current screen mounted.
  const [isRestoring, setIsRestoring] = useState(true);

  if (isRestoring && status !== 'loading') {
    setIsRestoring(false);
  }

  useEffect(() => {
    if (!isRestoring) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isRestoring]);

  const handleRetry = () => {
    setIsRestoring(true);
    retryRestore();
  };

  const isAuthenticated = status === 'authenticated';

  let content: ReactNode;
  if (isRestoring) {
    content = (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.background,
        }}
      >
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  } else if (status === 'error') {
    // Session restore failed for a recoverable reason (offline, server error).
    // Stored tokens are kept, so do not send the user to the login screen.
    content = (
      <View
        accessibilityRole="alert"
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: Spacing.three,
          padding: Spacing.four,
          backgroundColor: theme.background,
        }}
      >
        <ThemedText
          accessibilityRole="header"
          style={{ fontSize: FontSize.title2, fontWeight: FontWeight.semibold, textAlign: 'center' }}
        >
          Couldn&apos;t connect
        </ThemedText>
        <ThemedText style={{ color: theme.mutedForeground, textAlign: 'center' }}>
          Check your internet connection and try again.
        </ThemedText>
        {error ? (
          <ThemedText
            style={{ color: theme.mutedForeground, fontSize: FontSize.small, textAlign: 'center' }}
          >
            {error}
          </ThemedText>
        ) : null}
        <Button
          label="Retry"
          onPress={handleRetry}
          accessibilityHint="Tries to reconnect to the server"
        />
      </View>
    );
  } else {
    content = (
      <>
        <AnimatedSplashOverlay />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={isAuthenticated}>
            <Stack.Screen name="(tabs)" />
          </Stack.Protected>
          <Stack.Protected guard={!isAuthenticated}>
            {/* (auth) has no _layout, so its route is flattened to "(auth)/login" */}
            <Stack.Screen name="(auth)/login" />
          </Stack.Protected>
        </Stack>
      </>
    );
  }

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      {/* Status bar icons must contrast with the themed background. */}
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      {content}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <ToastProvider>
        <RootNavigator />
      </ToastProvider>
    </AuthProvider>
  );
}
