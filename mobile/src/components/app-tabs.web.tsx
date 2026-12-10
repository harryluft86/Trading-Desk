import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, type PressableProps } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { Colors } from '@/constants/theme';

/** Web-Ersatz für NativeTabs (die es im Browser nicht gibt). */
export default function AppTabs() {
  const c = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList style={StyleSheet.flatten([styles.bar, { backgroundColor: c.background, borderTopColor: c.line }])}>
          {[
            ['index', '/', 'Heute'],
            ['desk', '/desk', 'Desk'],
          ].map(([name, href, label]) => (
            <TabTrigger key={name} name={name} href={href as '/'} asChild>
              <TabButton label={label} active={c.text} idle={c.textSecondary} />
            </TabTrigger>
          ))}
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52 },
});

// TabTrigger (asChild) reicht isFocused und onPress an das Kind weiter
function TabButton({ label, active, idle, isFocused, ...rest }: PressableProps & { label: string; active: string; idle: string; isFocused?: boolean }) {
  return (
    <Pressable {...rest} style={styles.item} accessibilityRole="tab" accessibilityState={{ selected: !!isFocused }}>
      <Text style={{ color: isFocused ? active : idle, fontWeight: isFocused ? '700' : '500', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}
