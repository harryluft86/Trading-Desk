import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { useColorScheme } from '@/hooks/use-color-scheme';
import AppTabs from '@/components/app-tabs';
import { DeskProvider, useDesk } from '@/lib/desk-context';

SplashScreen.preventAutoHideAsync();

function HideSplashWhenReady() {
  const { loading, data, error } = useDesk();
  useEffect(() => {
    if (!loading || data || error) SplashScreen.hideAsync();
  }, [loading, data, error]);
  return null;
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <DeskProvider>
        <HideSplashWhenReady />
        <AppTabs />
      </DeskProvider>
    </ThemeProvider>
  );
}
