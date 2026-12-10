import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import LegacyDesk from '@/components/legacy-desk';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Colors } from '@/constants/theme';
import { DATA_BASE } from '@/lib/data';

export default function DeskScreen() {
  const { sym, view } = useLocalSearchParams<{ sym?: string; view?: string }>();
  const c = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top }}>
      <LegacyDesk dataBase={DATA_BASE} sym={sym} view={view} dom={{ style: { flex: 1 }, matchContents: false }} />
    </View>
  );
}
