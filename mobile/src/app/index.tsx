import { Host, Picker } from '@expo/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { Colors, DecisionColor, Fonts, HoldColor, MaxContentWidth, Spacing } from '@/constants/theme';
import { AGENT_COUNT, CLASSES, pct, price, type AssetClass, type Decision, type Row } from '@/lib/desk';
import { useDesk } from '@/lib/desk-context';

const TITLE: Record<Decision, string> = { kaufen: 'Kaufen', warten: 'Warten', lassen: 'Nicht kaufen' };
const SUB: Record<Decision, string> = {
  kaufen: 'Mindestens vier Ja-Stimmen, Trader dafür, kein Veto.',
  warten: 'Einiges spricht dafür, aber es fehlt eine Bestätigung.',
  lassen: 'Zu viele Gegenstimmen oder Abwärtstrend.',
};
type Filter = 'all' | AssetClass;

export default function Today() {
  const c = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data, rows, loading, error, source, refresh } = useDesk();
  const [filter, setFilter] = useState<Filter>('all');

  const shown = useMemo(() => rows.filter((r) => filter === 'all' || r.cls === filter), [rows, filter]);
  const sections = useMemo(
    () => (['kaufen', 'warten', 'lassen'] as Decision[]).map((d) => ({ key: d, data: shown.filter((r) => r.decision === d) })),
    [shown],
  );
  const changed = shown.filter((r) => r.prev && r.prev !== r.decision);
  const adv = (k: string) => shown.filter((r) => r.advisor === k).length;
  const last = Math.max(0, ...shown.map((r) => r.t));

  const open = (r: Row) => router.navigate({ pathname: '/desk', params: { sym: r.sym, view: 'chart' } });

  if (!data) {
    return (
      <View style={[styles.center, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {loading ? (
          <>
            <ActivityIndicator color={c.text} />
            <Text style={[styles.muted, { color: c.textSecondary }]}>Lade Kurse und Urteile …</Text>
          </>
        ) : (
          <>
            <Text style={[styles.h2, { color: c.text }]}>Keine Daten</Text>
            <Text style={[styles.muted, { color: c.textSecondary, textAlign: 'center' }]}>
              Die Tagesdaten konnten nicht geladen werden ({error}). Prüfe die Internetverbindung.
            </Text>
            <Pressable onPress={refresh} style={[styles.button, { backgroundColor: c.text }]} accessibilityRole="button">
              <Text style={{ color: c.background, fontWeight: '600', fontSize: 16 }}>Erneut versuchen</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      <Text style={[styles.h1, { color: c.text }]} accessibilityRole="header">
        {last ? new Date(last * 1000).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Heute'}
      </Text>
      <Text style={[styles.lead, { color: c.textSecondary }]}>
        {AGENT_COUNT} Agenten, {shown.length} Werte: <Text style={{ color: DecisionColor.kaufen, fontWeight: '700' }}>{sections[0].data.length} kaufen</Text>,{' '}
        {sections[1].data.length} warten, {sections[2].data.length} nicht kaufen.
      </Text>
      <Text style={[styles.small, { color: c.textSecondary }]}>
        Kurse bis {new Date(data.generated * 1000).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr
        {source === 'speicher' ? ' · offline, letzter gespeicherter Stand' : ''}
      </Text>

      <Host matchContents style={styles.picker}>
        <Picker selectedValue={filter} onValueChange={(v) => setFilter(v as Filter)} accessibilityLabel="Anlageklasse">
          <Picker.Item label="Alle Klassen" value="all" />
          {(Object.keys(CLASSES) as AssetClass[]).map((k) => (
            <Picker.Item key={k} label={CLASSES[k]} value={k} />
          ))}
        </Picker>
      </Host>

      {changed.length > 0 && (
        <View style={[styles.card, { backgroundColor: c.backgroundElement }]}>
          <Text style={[styles.cardTitle, { color: c.text }]}>Geändert seit gestern</Text>
          <View style={styles.chips}>
            {changed.slice(0, 12).map((r) => (
              <Pressable key={r.sym} onPress={() => open(r)} style={[styles.chip, { borderColor: c.line }]} accessibilityRole="button">
                <Text style={{ color: c.text, fontSize: 14 }}>
                  {r.label}: {TITLE[r.prev as Decision].toLowerCase()} → <Text style={{ fontWeight: '700', color: DecisionColor[r.decision] }}>{TITLE[r.decision].toLowerCase()}</Text>
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <View style={[styles.card, { backgroundColor: c.backgroundElement }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>Wenn du die Werte schon besitzt</Text>
        <Text style={{ color: c.textSecondary, fontSize: 14, lineHeight: 20 }}>
          Der Berater rät bei <Text style={{ color: HoldColor.halten, fontWeight: '700' }}>{adv('halten')}</Text> zu halten, bei{' '}
          <Text style={{ color: HoldColor['teilweise verkaufen'], fontWeight: '700' }}>{adv('teilweise verkaufen')}</Text> zu teilweise verkaufen und bei{' '}
          <Text style={{ color: HoldColor.verkaufen, fontWeight: '700' }}>{adv('verkaufen')}</Text> zu verkaufen. Angenommen ist ein Kauf vor drei Monaten; eigene Käufe trägst du im Desk unter Chart ein.
        </Text>
      </View>
    </View>
  );

  return (
    <SectionList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.three, paddingBottom: insets.bottom + Spacing.five }]}
      sections={sections}
      keyExtractor={(r) => r.sym}
      ListHeaderComponent={header}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={c.text} />}
      renderSectionHeader={({ section }) => (
        <View style={styles.sectionHead}>
          <View style={styles.row}>
            <View style={[styles.dot, { backgroundColor: DecisionColor[section.key as Decision] }]} />
            <Text style={[styles.h2, { color: c.text }]}>{TITLE[section.key as Decision]}</Text>
            <Text style={[styles.count, { color: c.textSecondary }]}>{section.data.length}</Text>
          </View>
          <Text style={[styles.small, { color: c.textSecondary }]}>{SUB[section.key as Decision]}</Text>
          {section.data.length === 0 && <Text style={[styles.muted, { color: c.textSecondary }]}>Gerade kein Wert.</Text>}
        </View>
      )}
      renderItem={({ item: r }) => (
        <Pressable
          onPress={() => open(r)}
          accessibilityRole="button"
          accessibilityHint="Öffnet den Wert im Desk"
          style={({ pressed }) => [styles.item, { backgroundColor: pressed ? c.backgroundSelected : c.backgroundElement }]}>
          <View style={styles.itemTop}>
            <Text style={[styles.sym, { color: c.text }]} numberOfLines={1}>
              {r.label}
              {r.prev && r.prev !== r.decision ? <Text style={[styles.newTag, { color: c.textSecondary }]}>  neu</Text> : null}
            </Text>
            <Text style={[styles.num, { color: c.text }]}>
              {price(r.price, r.sym, r.cur)} <Text style={{ color: r.chg > 0 ? c.up : r.chg < 0 ? c.down : c.textSecondary }}>{pct(r.chg)}</Text>
            </Text>
          </View>
          <Text style={[styles.why, { color: c.textSecondary }]} numberOfLines={2}>
            <Text style={{ color: c.text, fontFamily: Fonts?.mono }}>{r.buys}/{AGENT_COUNT} Ja</Text> · {r.name} · {r.why}
          </Text>
          {r.owner && r.advisor ? (
            <Text style={[styles.small, { color: c.textSecondary }]}>
              Besitzer <Text style={{ color: HoldColor[r.owner], fontWeight: '700' }}>{r.owner}</Text> · Berater{' '}
              <Text style={{ color: HoldColor[r.advisor], fontWeight: '700' }}>{r.advisor}</Text>
            </Text>
          ) : null}
        </Pressable>
      )}
      ListFooterComponent={
        <Text style={[styles.small, { color: c.textSecondary, marginTop: Spacing.four }]}>
          Auswertung fester Regeln, keine Anlageberatung.
        </Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.two },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  header: { gap: Spacing.two, marginBottom: Spacing.two },
  h1: { fontSize: 32, lineHeight: 36, fontWeight: '700' },
  h2: { fontSize: 22, fontWeight: '700' },
  lead: { fontSize: 17, lineHeight: 24 },
  small: { fontSize: 13, lineHeight: 18 },
  muted: { fontSize: 15 },
  picker: { alignSelf: 'flex-start', marginVertical: Spacing.one },
  card: { borderRadius: 14, padding: Spacing.three, gap: Spacing.two },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  sectionHead: { marginTop: Spacing.four, marginBottom: Spacing.one, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5 },
  count: { fontSize: 17, fontWeight: '600' },
  item: { borderRadius: 14, padding: 14, gap: 4, marginBottom: Spacing.two },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.two },
  sym: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  newTag: { fontSize: 12, fontWeight: '600' },
  num: { fontSize: 15, fontFamily: Fonts?.mono },
  why: { fontSize: 14, lineHeight: 19 },
  button: { borderRadius: 12, paddingHorizontal: 20, minHeight: 48, justifyContent: 'center' },
});
