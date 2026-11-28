import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { useAuth } from '@/context/auth-context';
import {
  getTimeEntries,
  getProjects,
  getClients,
  getInvoices,
  type TimeEntry,
  type Project,
  type Client,
  type Invoice,
} from '@/services/api';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { ThemedText } from '@/components/themed-text';
import { KpiAmount } from '@/components/ui/kpi-amount';
import { ThemedView } from '@/components/themed-view';
import {
  FontSize,
  FontWeight,
  Radius,
  ScreenBottomPadding,
  Spacing,
  touchHitSlop,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { entryDateKey, toLocalDateKey } from '@/utils/date';
import { escapeHtml } from '@/utils/html';
import {
  computeTimeAmountCents,
  decimalToCents,
  formatCents,
  formatCurrencyTotals,
  sumCentsByCurrency,
} from '@/utils/money';

type DatePreset = 'all' | 'month' | 'q1' | 'q2' | 'q3' | 'q4' | 'year';

const DEFAULT_CURRENCY = 'USD';

function calculateDurationMs(entry: TimeEntry): number {
  const start = new Date(entry.start_time).getTime();
  const end = entry.end_time ? new Date(entry.end_time).getTime() : start;
  if (isNaN(start) || isNaN(end)) return 0;
  return Math.max(end - start, 0);
}

function calculateDurationHours(entry: TimeEntry): number {
  return calculateDurationMs(entry) / (1000 * 60 * 60);
}

function formatHours(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function BarChart({ dailyMap }: { dailyMap: Record<string, number> }) {
  const theme = useTheme();

  // Last 7 days
  const days: { key: string; label: string }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = toLocalDateKey(d);
    const label = d.toLocaleDateString([], { weekday: 'short' }).slice(0, 3);
    days.push({ key, label });
  }

  const maxHours = Math.max(...days.map((d) => dailyMap[d.key] || 0), 1);
  const summary = days
    .map((d) => `${d.label}: ${(dailyMap[d.key] || 0).toFixed(1)} hours`)
    .join(', ');

  return (
    <View
      style={chart.container}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Daily activity, last 7 days. ${summary}`}
    >
      {days.map((d) => {
        const hours = dailyMap[d.key] || 0;
        const heightPct = Math.max((hours / maxHours) * 100, 6);
        return (
          <View key={d.key} style={chart.col}>
            <ThemedText style={[chart.valueLabel, { color: hours > 0 ? theme.accent : theme.mutedForeground }]}>
              {hours > 0 ? `${hours.toFixed(1)}h` : '-'}
            </ThemedText>
            <View style={[chart.track, { backgroundColor: theme.muted }]}>
              <View
                style={[
                  chart.bar,
                  {
                    height: `${heightPct}%`,
                    backgroundColor: hours > 0 ? theme.accent : theme.border,
                  },
                ]}
              />
            </View>
            <ThemedText style={[chart.dayLabel, { color: theme.mutedForeground }]}>
              {d.label}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

const chart = StyleSheet.create({
  container: { flexDirection: 'row', gap: Spacing.two, height: 140, alignItems: 'flex-end', paddingTop: Spacing.three - Spacing.one },
  col: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  track: { flex: 1, width: '100%', borderRadius: Radius.md, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: '100%', borderRadius: Radius.md },
  valueLabel: { fontSize: FontSize.micro, fontWeight: FontWeight.semibold, textAlign: 'center' },
  dayLabel: { fontSize: FontSize.caption, fontWeight: FontWeight.medium, textAlign: 'center', textTransform: 'capitalize' },
});

export default function DashboardScreen() {
  const theme = useTheme();
  const toast = useToast();
  const { activeWorkspace } = useAuth();

  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Filters state
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [selectedClientId, setSelectedClientId] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [invoicedFilter, setInvoicedFilter] = useState<'all' | 'invoiced' | 'uninvoiced'>('all');

  const [showFilterModal, setShowFilterModal] = useState(false);

  // Incremented on every load and on unmount; stale responses are dropped.
  const loadSeqRef = useRef(0);

  const load = useCallback(async () => {
    if (!activeWorkspace?.id) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [e, p, c, inv] = await Promise.all([
        getTimeEntries(activeWorkspace.id, 300),
        getProjects(activeWorkspace.id),
        getClients(activeWorkspace.id).catch(() => []),
        getInvoices(activeWorkspace.id).catch(() => []),
      ]);
      if (seq !== loadSeqRef.current) return;
      setEntries(e || []);
      setProjects(p || []);
      setClients(c || []);
      setInvoices(inv || []);
    } catch (err: any) {
      if (seq !== loadSeqRef.current) return;
      console.error('[Dashboard load] error:', err);
      setError(err.message || 'Failed to load report data');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [activeWorkspace?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => () => { loadSeqRef.current++; }, []);

  // Lookup Maps
  const projLookup: Record<string, Project> = {};
  projects.forEach((pr) => { projLookup[pr.id] = pr; });

  const clientLookup: Record<string, Client> = {};
  clients.forEach((cl) => { clientLookup[cl.id] = cl; });

  // Filtered entries calculation
  const filteredEntries = entries.filter((entry) => {
    // Project filter
    if (selectedProjectId !== 'all' && entry.project_id !== selectedProjectId) {
      return false;
    }

    // Client filter
    if (selectedClientId !== 'all') {
      const proj = entry.project_id ? projLookup[entry.project_id] : null;
      const clientId = proj?.client_id;
      if (clientId !== selectedClientId) return false;
    }

    // Date preset filter
    if (datePreset !== 'all' && entry.start_time) {
      const entryDate = new Date(entry.start_time);
      const now = new Date();
      const currentYear = now.getFullYear();
      const entryYear = entryDate.getFullYear();
      const entryMonth = entryDate.getMonth();

      if (datePreset === 'month') {
        if (entryYear !== currentYear || entryMonth !== now.getMonth()) return false;
      } else if (datePreset === 'q1') {
        if (entryYear !== currentYear || entryMonth > 2) return false;
      } else if (datePreset === 'q2') {
        if (entryYear !== currentYear || entryMonth < 3 || entryMonth > 5) return false;
      } else if (datePreset === 'q3') {
        if (entryYear !== currentYear || entryMonth < 6 || entryMonth > 8) return false;
      } else if (datePreset === 'q4') {
        if (entryYear !== currentYear || entryMonth < 9 || entryMonth > 11) return false;
      } else if (datePreset === 'year') {
        if (entryYear !== currentYear) return false;
      }
    }

    return true;
  });

  const fallbackCurrency = projects[0]?.currency || DEFAULT_CURRENCY;

  // Billable amount of an entry in integer cents, in its project's currency.
  const entryAmount = (entry: TimeEntry): { cents: number; currency: string } => {
    const proj = entry.project ?? (entry.project_id ? projLookup[entry.project_id] : undefined);
    const currency = proj?.currency || fallbackCurrency;
    if (!entry.is_billable || !proj) return { cents: 0, currency };
    const cents = computeTimeAmountCents(calculateDurationMs(entry), decimalToCents(proj.hourly_rate)) ?? 0;
    return { cents, currency };
  };

  // Aggregations matching Next.js Web logic. Money is summed in cents and
  // kept per currency: amounts in different currencies are never added.
  let totalWorkedHours = 0;
  const billableItems: { cents: number; currency: string }[] = [];
  const dailyMap: Record<string, number> = {};
  const projectStatsMap: Record<
    string,
    { id: string; name: string; hours: number; billableCents: number; currency: string }
  > = {};

  filteredEntries.forEach((entry) => {
    const hours = calculateDurationHours(entry);
    totalWorkedHours += hours;

    // Daily map (local calendar dates)
    const dateKey = entryDateKey(entry.entry_date, entry.start_time);
    dailyMap[dateKey] = (dailyMap[dateKey] || 0) + hours;

    // Project breakdown
    const projId = entry.project_id || 'unassigned';
    const projName = entry.project?.name || projLookup[entry.project_id || '']?.name || 'No project';
    const amount = entryAmount(entry);

    if (!projectStatsMap[projId]) {
      projectStatsMap[projId] = { id: projId, name: projName, hours: 0, billableCents: 0, currency: amount.currency };
    }

    projectStatsMap[projId].hours += hours;

    if (amount.cents > 0) {
      projectStatsMap[projId].billableCents += amount.cents;
      billableItems.push(amount);
    }
  });

  const totalBillable = formatCurrencyTotals(
    sumCentsByCurrency(billableItems, (i) => i.currency, (i) => i.cents),
    fallbackCurrency
  );
  const projectStats = Object.values(projectStatsMap).sort((a, b) => b.hours - a.hours);
  const maxProjectHours = Math.max(...projectStats.map((p) => p.hours), 1);
  const paidInvoicesTotal = formatCurrencyTotals(
    sumCentsByCurrency(
      invoices.filter((i) => i.status === 'paid'),
      (i) => i.currency,
      (i) => decimalToCents(i.total_amount)
    ),
    fallbackCurrency
  );

  // PDF Export Handler
  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const rowsHtml = filteredEntries
        .map((e) => {
          const proj = e.project_id ? projLookup[e.project_id] : null;
          const hours = calculateDurationHours(e);
          const amount = entryAmount(e);
          return `
            <tr>
              <td style="padding: 8px; border-bottom: 1px solid #ddd;">${escapeHtml(e.title)}</td>
              <td style="padding: 8px; border-bottom: 1px solid #ddd;">${escapeHtml(proj?.name || 'No project')}</td>
              <td style="padding: 8px; border-bottom: 1px solid #ddd;">${escapeHtml(entryDateKey(e.entry_date, e.start_time))}</td>
              <td style="padding: 8px; border-bottom: 1px solid #ddd;">${hours.toFixed(2)}h</td>
              <td style="padding: 8px; border-bottom: 1px solid #ddd;">${escapeHtml(formatCents(amount.cents, amount.currency))}</td>
            </tr>
          `;
        })
        .join('');

      const html = `
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <style>
              body { font-family: Helvetica, Arial, sans-serif; padding: 20px; color: #111; }
              h1 { font-size: 22px; margin-bottom: 4px; }
              .meta { font-size: 13px; color: #555; margin-bottom: 20px; }
              .kpi-table { width: 100%; margin-bottom: 20px; border-collapse: collapse; }
              .kpi-card { background: #f4f4f5; padding: 12px; border-radius: 8px; text-align: center; }
              table { width: 100%; border-collapse: collapse; margin-top: 10px; }
              th { text-align: left; background: #18181b; color: #fff; padding: 8px; font-size: 12px; }
              td { font-size: 12px; }
            </style>
          </head>
          <body>
            <h1>Time Tracker Report</h1>
            <div class="meta">Workspace: ${escapeHtml(activeWorkspace?.name ?? '')} | Total Entries: ${filteredEntries.length}</div>
            
            <table class="kpi-table">
              <tr>
                <td class="kpi-card"><strong>Total Worked:</strong> ${totalWorkedHours.toFixed(1)}h</td>
                <td class="kpi-card"><strong>Billable Amount:</strong> ${escapeHtml(totalBillable)}</td>
              </tr>
            </table>

            <h3>Filtered Entries</h3>
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Project</th>
                  <th>Date</th>
                  <th>Hours</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </body>
        </html>
      `;

      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
      } else {
        const file = await Print.printToFileAsync({ html });
        if (file?.uri && (await Sharing.isAvailableAsync())) {
          await Sharing.shareAsync(file.uri);
        }
      }
    } catch (e: any) {
      toast.show(e.message || 'Error exporting report.', { variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const hasActiveFilters = selectedProjectId !== 'all' || selectedClientId !== 'all' || datePreset !== 'all';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Header */}
          <View style={styles.headerRow}>
            <ThemedText type="subtitle" style={styles.header} accessibilityRole="header">
              Reports & Analytics
            </ThemedText>
            <View style={{ flexDirection: 'row', gap: Spacing.two }}>
              <Button
                label={hasActiveFilters ? 'Filters (Active)' : 'Filters'}
                accessibilityLabel={hasActiveFilters ? 'Filters, active' : 'Filters'}
                variant={hasActiveFilters ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setShowFilterModal(true)}
              />
              <Button
                label="PDF"
                accessibilityLabel="Export report as PDF"
                variant="secondary"
                size="sm"
                loading={exporting}
                onPress={handleExportPDF}
              />
            </View>
          </View>

          {loading ? (
            <ActivityIndicator color={theme.accent} style={{ marginTop: Spacing.four }} />
          ) : error ? (
            <EmptyState iconName="alert-circle-outline" title="Error loading report" description={error} />
          ) : entries.length === 0 ? (
            <EmptyState iconName="bar-chart-outline" title="No time entries recorded" description="Start tracking time in the Timer tab to see your reports here." />
          ) : (
            <>
              {/* Primary KPI: billable money gets the full width and the largest type. */}
              <Card style={styles.heroCard}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.heroIconWrapper, { backgroundColor: theme.success + '22' }]}>
                  <Ionicons name="cash" size={26} color={theme.success} />
                </View>
                <View style={styles.heroBody}>
                  <ThemedText style={[styles.kpiLabel, { color: theme.mutedForeground }]}>
                    Billable Amount
                  </ThemedText>
                  <KpiAmount formatted={totalBillable} color={theme.success} style={styles.heroValue} />
                </View>
              </Card>

              {/* Secondary KPIs, side by side */}
              <View style={styles.bentoRow}>
                <Card style={styles.bentoCard}>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.kpiIconWrapper, { backgroundColor: theme.accent + '22' }]}>
                    <Ionicons name="time" size={20} color={theme.accent} />
                  </View>
                  <ThemedText
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.6}
                    style={[styles.kpiValue, { color: theme.text }]}
                  >
                    {totalWorkedHours.toFixed(1)}h
                  </ThemedText>
                  <ThemedText style={[styles.kpiLabel, { color: theme.mutedForeground }]}>
                    Total Worked
                  </ThemedText>
                </Card>

                <Card style={styles.bentoCard}>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.kpiIconWrapper, { backgroundColor: theme.warning + '22' }]}>
                    <Ionicons name="checkmark-circle" size={20} color={theme.warning} />
                  </View>
                  <KpiAmount formatted={paidInvoicesTotal} color={theme.warning} style={styles.kpiValue} />
                  <ThemedText style={[styles.kpiLabel, { color: theme.mutedForeground }]}>
                    Paid Invoices
                  </ThemedText>
                </Card>
              </View>

              {/* Bento Card: Daily Activity Chart */}
              <Card style={{ gap: Spacing.two }}>
                <View style={styles.cardHeaderRow}>
                  <Ionicons name="calendar-outline" size={18} color={theme.accent} />
                  <ThemedText type="smallBold" style={[styles.sectionTitle, { color: theme.mutedForeground }]}>Daily Activity (Last 7 Days)</ThemedText>
                </View>
                <BarChart dailyMap={dailyMap} />
              </Card>

              {/* Bento Card: Project Breakdown */}
              {projectStats.length > 0 && (
                <Card style={{ gap: Spacing.three }}>
                  <View style={styles.cardHeaderRow}>
                    <Ionicons name="pie-chart-outline" size={18} color={theme.accent} />
                    <ThemedText type="smallBold" style={[styles.sectionTitle, { color: theme.mutedForeground }]}>Project Breakdown ({projectStats.length})</ThemedText>
                  </View>

                  {projectStats.map((p) => {
                    const pct = Math.min(Math.max((p.hours / maxProjectHours) * 100, 4), 100);
                    return (
                      <View key={p.id} style={styles.projectBlock}>
                        <View style={styles.projectRow}>
                          <ThemedText style={{ flex: 1, fontWeight: FontWeight.semibold, fontSize: FontSize.body }} numberOfLines={1}>
                            {p.name}
                          </ThemedText>
                          <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.small, fontWeight: FontWeight.medium }}>
                            {p.hours.toFixed(1)}h
                          </ThemedText>
                          <ThemedText style={[styles.amount, { color: theme.success }]}>
                            {formatCents(p.billableCents, p.currency)}
                          </ThemedText>
                        </View>
                        {/* Progress bar */}
                        <View style={[styles.progressTrack, { backgroundColor: theme.muted }]}>
                          <View style={[styles.progressBar, { width: `${pct}%`, backgroundColor: theme.accent }]} />
                        </View>
                      </View>
                    );
                  })}
                </Card>
              )}

              {/* Filtered Entries List */}
              <View style={styles.listHeaderRow}>
                <ThemedText type="smallBold" style={[styles.sectionTitle, { color: theme.mutedForeground }]}>
                  Filtered Entries ({filteredEntries.length})
                </ThemedText>
              </View>

              {filteredEntries.length === 0 ? (
                <EmptyState iconName="filter-outline" title="No matching entries" description="Try clearing filters to view entries." />
              ) : (
                filteredEntries.map((entry) => {
                  const proj = entry.project_id ? projLookup[entry.project_id] : null;
                  const hours = calculateDurationHours(entry);
                  const amount = entryAmount(entry);

                  return (
                    <Card key={entry.id} style={styles.entryItemCard}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <View style={{ flex: 1, marginRight: Spacing.two }}>
                          <ThemedText style={{ fontWeight: FontWeight.semibold, fontSize: FontSize.callout }}>{entry.title}</ThemedText>
                          <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.footnote, marginTop: Spacing.half }}>
                            {proj?.name ?? 'No project'} · {entryDateKey(entry.entry_date, entry.start_time)}
                          </ThemedText>
                        </View>

                        <View style={{ alignItems: 'flex-end', gap: Spacing.half }}>
                          <ThemedText style={{ fontWeight: FontWeight.bold, color: theme.accent, fontSize: FontSize.callout }}>
                            {formatHours(hours)}
                          </ThemedText>
                          {entry.is_billable && (
                            <ThemedText style={{ color: theme.success, fontWeight: FontWeight.semibold, fontSize: FontSize.footnote }}>
                              {formatCents(amount.cents, amount.currency)}
                            </ThemedText>
                          )}
                        </View>
                      </View>
                    </Card>
                  );
                })
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      {/* Filter Modal */}
      <Sheet
        visible={showFilterModal}
        onClose={() => setShowFilterModal(false)}
        title="Filter Reports"
        maxHeight="80%"
        headerRight={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset filters"
            hitSlop={touchHitSlop(20, 96)}
            onPress={() => {
              setSelectedProjectId('all');
              setSelectedClientId('all');
              setDatePreset('all');
            }}
          >
            <ThemedText style={{ color: theme.accent, fontSize: FontSize.small, fontWeight: FontWeight.semibold }}>
              Reset Filters
            </ThemedText>
          </Pressable>
        }
      >
        {/* Date Preset */}
        <ThemedText style={styles.filterLabel}>Time Period</ThemedText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          accessibilityRole="radiogroup"
        >
          {DATE_PRESETS.map((p) => (
            <Chip
              key={p.id}
              label={p.label}
              role="radio"
              selected={datePreset === p.id}
              onPress={() => setDatePreset(p.id)}
            />
          ))}
        </ScrollView>

        {/* Project Filter */}
        <ThemedText style={styles.filterLabel}>Project</ThemedText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          accessibilityRole="radiogroup"
        >
          <Chip
            label="All Projects"
            role="radio"
            selected={selectedProjectId === 'all'}
            onPress={() => setSelectedProjectId('all')}
          />
          {projects.map((pr) => (
            <Chip
              key={pr.id}
              label={pr.name}
              role="radio"
              selected={selectedProjectId === pr.id}
              onPress={() => setSelectedProjectId(pr.id)}
            />
          ))}
        </ScrollView>

        {/* Client Filter */}
        {clients.length > 0 && (
          <>
            <ThemedText style={styles.filterLabel}>Client</ThemedText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
              accessibilityRole="radiogroup"
            >
              <Chip
                label="All Clients"
                role="radio"
                selected={selectedClientId === 'all'}
                onPress={() => setSelectedClientId('all')}
              />
              {clients.map((cl) => (
                <Chip
                  key={cl.id}
                  label={cl.name}
                  role="radio"
                  selected={selectedClientId === cl.id}
                  onPress={() => setSelectedClientId(cl.id)}
                />
              ))}
            </ScrollView>
          </>
        )}

        <Button
          label="Apply Filters"
          onPress={() => setShowFilterModal(false)}
          fullWidth
          size="md"
          style={{ marginTop: Spacing.two }}
        />
      </Sheet>
    </ThemedView>
  );
}

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'all', label: 'All Time' },
  { id: 'month', label: 'This Month' },
  { id: 'q1', label: 'Q1' },
  { id: 'q2', label: 'Q2' },
  { id: 'q3', label: 'Q3' },
  { id: 'q4', label: 'Q4' },
  { id: 'year', label: 'This Year' },
];

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1 },
  scroll: { padding: Spacing.four, gap: Spacing.three, paddingBottom: ScreenBottomPadding },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.one },
  header: { fontSize: FontSize.title2, lineHeight: 30, flexShrink: 1 },
  bentoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  heroCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three },
  heroIconWrapper: { width: 48, height: 48, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  heroBody: { flex: 1, gap: 2 },
  heroValue: { fontSize: FontSize.title1, lineHeight: 32, fontWeight: FontWeight.bold, letterSpacing: -0.5 },
  bentoCard: { flex: 1, alignItems: 'flex-start', gap: 6, padding: Spacing.three },
  kpiIconWrapper: { width: 36, height: 36, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  kpiValue: { fontSize: FontSize.title3, fontWeight: FontWeight.bold, letterSpacing: -0.5 },
  kpiLabel: { fontSize: FontSize.caption, fontWeight: FontWeight.medium },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  sectionTitle: { textTransform: 'uppercase', fontSize: FontSize.caption, letterSpacing: 0.5 },
  projectBlock: { gap: 6 },
  projectRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  amount: { fontWeight: FontWeight.semibold, minWidth: 60, textAlign: 'right', fontSize: FontSize.small },
  progressTrack: { height: 6, borderRadius: 3, width: '100%', overflow: 'hidden' },
  progressBar: { height: '100%', borderRadius: 3 },
  listHeaderRow: { marginTop: Spacing.two },
  entryItemCard: { marginBottom: Spacing.half },
  filterLabel: { fontSize: FontSize.footnote, fontWeight: FontWeight.semibold, marginTop: Spacing.one, marginBottom: Spacing.half },
  chipRow: { gap: 6, paddingVertical: Spacing.one },
});
