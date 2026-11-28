import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ListRenderItem,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction } from '@/utils/confirm';
import { escapeHtml, escapeHtmlMultiline } from '@/utils/html';
import {
  centsToDecimal,
  computeLineAmountCents,
  decimalToCents,
  formatCents,
  formatCurrencyTotals,
  parseDecimal,
  parseMoneyToCents,
  scaledToNumber,
  sumCents,
  sumCentsByCurrency,
} from '@/utils/money';
import { toLocalDateKey } from '@/utils/date';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { useAuth } from '@/context/auth-context';
import {
  getInvoices,
  getClients,
  getProjects,
  createInvoice,
  updateInvoiceStatus,
  deleteInvoice,
  sendInvoiceEmail,
  getSettings,
  type Invoice,
  type Client,
  type Project,
  type CompanySettings,
} from '@/services/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { DatePicker } from '@/components/ui/date-picker';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import {
  FontSize,
  FontWeight,
  MinTouchTarget,
  Radius,
  ScreenBottomPadding,
  Spacing,
  touchHitSlop,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const MAX_HOURS_FRACTION_DIGITS = 4;
const INVOICE_STATUSES = ['draft', 'sent', 'paid', 'cancelled'] as const;

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function InvoicesScreen() {
  const theme = useTheme();
  const toast = useToast();
  const { activeWorkspace } = useAuth();
  const groupId = activeWorkspace?.id;

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);

  const [loading, setLoading] = useState(true);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  // Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('all');
  const [invoiceNumber, setInvoiceNumber] = useState(`INV-${Date.now().toString().slice(-6)}`);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'EUR'>('USD');
  const [itemDescription, setItemDescription] = useState('Professional Services');
  const [itemHours, setItemHours] = useState('10');
  const [itemRate, setItemRate] = useState('50');
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  // Invoice whose status chooser is open.
  const [statusTarget, setStatusTarget] = useState<Invoice | null>(null);

  // Incremented on every load and on unmount; stale responses are dropped.
  const loadSeqRef = useRef(0);

  const loadData = useCallback(async (showSpinner = true) => {
    if (!activeWorkspace?.id) return;
    const seq = ++loadSeqRef.current;
    if (showSpinner) setLoading(true);
    try {
      const [inv, cl, pr, settingsData] = await Promise.all([
        getInvoices(activeWorkspace.id),
        getClients(activeWorkspace.id).catch(() => []),
        getProjects(activeWorkspace.id).catch(() => []),
        getSettings(activeWorkspace.id).catch(() => null),
      ]);
      if (seq !== loadSeqRef.current) return;
      setInvoices(inv || []);
      setClients(cl || []);
      setProjects(pr || []);
      setCompanySettings(settingsData?.companySettings || null);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      console.error('[Invoices load] error:', err);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [activeWorkspace?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => () => { loadSeqRef.current++; }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData(false);
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  const openCreateModal = () => {
    setFormError(null);
    setShowCreateModal(true);
  };

  // Handle Client Selection inside Modal
  const handleSelectClient = (cId: string) => {
    setSelectedClientId(cId);
    const client = clients.find((c) => c.id === cId);
    if (client) {
      setClientName(client.name);
      setClientEmail(client.email || '');
      if (client.currency === 'EUR' || client.currency === 'USD') {
        setCurrency(client.currency);
      }
    }
  };

  // Create Invoice Submission
  const handleCreateInvoice = async () => {
    if (!activeWorkspace?.id) return;
    if (!clientName.trim()) {
      setFormError('Select or enter a client name.');
      return;
    }
    setFormError(null);

    const hours = parseDecimal(itemHours, MAX_HOURS_FRACTION_DIGITS);
    const rateCents = parseMoneyToCents(itemRate);

    const nextHoursError =
      hours === null || hours.units <= 0
        ? `Enter hours greater than 0 (up to ${MAX_HOURS_FRACTION_DIGITS} decimals).`
        : null;
    const nextRateError =
      rateCents === null ? 'Enter a rate of 0 or more (up to 2 decimals).' : null;
    setHoursError(nextHoursError);
    setRateError(nextRateError);
    if (hours === null || rateCents === null || nextHoursError || nextRateError) return;

    const lineAmountCents = computeLineAmountCents(hours, rateCents);
    if (lineAmountCents === null) {
      setRateError('The line amount is too large.');
      return;
    }
    const totalCents = sumCents([lineAmountCents]);

    setSubmitting(true);
    try {
      const newInv = await createInvoice({
        groupId: activeWorkspace.id,
        projectId: selectedProjectId === 'all' ? null : selectedProjectId,
        invoiceNumber,
        clientName,
        clientEmail: clientEmail.trim() || null,
        issueDate: toLocalDateKey(new Date()),
        dueDate: dueDate || null,
        // API boundary: the wire format uses decimal major units, so cents are
        // converted back here. The server must recompute these totals.
        totalAmount: centsToDecimal(totalCents),
        currency,
        lineItems: [
          {
            description: itemDescription,
            hours: scaledToNumber(hours),
            rate: centsToDecimal(rateCents),
            amount: centsToDecimal(lineAmountCents),
          },
        ],
      });

      setInvoices((prev) => [newInv, ...prev]);
      setShowCreateModal(false);
      setInvoiceNumber(`INV-${Date.now().toString().slice(-6)}`);
      toast.show(`Invoice ${newInv.invoice_number} created.`, { variant: 'success' });
    } catch (err: any) {
      // The modal is still open, so the error is shown inline.
      setFormError(err.message || 'Failed to create invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  // Status Change Handler
  const applyStatusChange = useCallback(
    async (inv: Invoice, nextStatus: Invoice['status']) => {
      if (!groupId) return;
      try {
        const updated = await updateInvoiceStatus(inv.id, groupId, nextStatus);
        setInvoices((prev) => prev.map((item) => (item.id === inv.id ? updated : item)));
      } catch (err: any) {
        toast.show(err.message || 'Failed to update status.', { variant: 'error' });
      }
    },
    [groupId, toast]
  );

  const handleStatusChange = useCallback((inv: Invoice, nextStatus: Invoice['status']) => {
    if (inv.status === nextStatus) return;

    // Moving away from 'paid' rewrites the payment record, so require confirmation.
    if (inv.status === 'paid') {
      confirmAction({
        title: 'Change Paid Invoice',
        message: `Invoice ${inv.invoice_number} is marked as paid. Change its status to "${nextStatus}"? This affects your paid totals.`,
        confirmText: 'Change Status',
        onConfirm: () => applyStatusChange(inv, nextStatus),
      });
      return;
    }

    applyStatusChange(inv, nextStatus);
  }, [applyStatusChange]);

  // iOS cannot present the paid-status confirmation Alert while the chooser
  // Modal is still animating out, so the change runs from the Modal's
  // onDismiss there. Other platforms apply it right away.
  const pendingStatusRef = useRef<{ inv: Invoice; status: Invoice['status'] } | null>(null);

  const flushPendingStatus = useCallback(() => {
    const pending = pendingStatusRef.current;
    pendingStatusRef.current = null;
    if (pending) handleStatusChange(pending.inv, pending.status);
  }, [handleStatusChange]);

  const handleChooseStatus = (nextStatus: Invoice['status']) => {
    const target = statusTarget;
    setStatusTarget(null);
    if (!target) return;
    pendingStatusRef.current = { inv: target, status: nextStatus };
    if (Platform.OS !== 'ios') flushPendingStatus();
  };

  // Send Email Handler
  const handleSendEmail = useCallback(async (inv: Invoice) => {
    if (!groupId) return;
    if (!inv.client_email) {
      toast.show('This invoice has no client email address.', { variant: 'error' });
      return;
    }

    setSendingEmailId(inv.id);
    try {
      await sendInvoiceEmail(groupId, inv.id);
      setInvoices((prev) =>
        prev.map((item) => (item.id === inv.id ? { ...item, status: 'sent' } : item))
      );
      toast.show(`Invoice ${inv.invoice_number} sent to ${inv.client_email}.`, { variant: 'success' });
    } catch (err: any) {
      toast.show(err.message || 'Failed to send invoice email.', { variant: 'error' });
    } finally {
      setSendingEmailId(null);
    }
  }, [groupId, toast]);

  // Delete Handler
  const handleDeleteInvoice = useCallback(async (invId: string) => {
    if (!groupId) return;
    try {
      await deleteInvoice(invId, groupId);
      setInvoices((prev) => prev.filter((i) => i.id !== invId));
    } catch (err: any) {
      toast.show(err.message || 'Failed to delete invoice.', { variant: 'error' });
    }
  }, [groupId, toast]);

  const confirmDeleteInvoice = useCallback((inv: Invoice) => {
    confirmAction(
      inv.status === 'paid'
        ? {
            title: 'Delete Paid Invoice',
            message: `Invoice ${inv.invoice_number} has already been paid (${formatCents(decimalToCents(inv.total_amount), inv.currency)}). Deleting it removes the payment record from your history.`,
            confirmText: 'Delete Paid Invoice',
            onConfirm: () => handleDeleteInvoice(inv.id),
          }
        : {
            title: 'Delete Invoice',
            message: 'Are you sure you want to delete this invoice?',
            confirmText: 'Delete',
            onConfirm: () => handleDeleteInvoice(inv.id),
          }
    );
  }, [handleDeleteInvoice]);

  // Download PDF — layout matches Next.js InvoicePDF.tsx exactly
  const handleDownloadPDF = useCallback(async (inv: Invoice) => {
    try {
      const companyName = companySettings?.company_name || activeWorkspace?.name || 'My Company';
      const companyAddress = companySettings?.address || '';
      const companyTax = companySettings?.tax_id || '';
      const invoiceNotes = inv.notes || companySettings?.invoice_notes || '';

      // Every dynamic value below must go through escapeHtml to prevent HTML injection.
      const formatMoney = (value: number | string | null | undefined) =>
        escapeHtml(formatCents(decimalToCents(value), inv.currency));

      const lineItemsHtml = (inv.line_items || [])
        .map((item: any) => {
          const tagString =
            item.tags && item.tags.length > 0
              ? ` [Tags: ${item.tags.map((t: any) => `#${t.name}`).join(', ')}]`
              : '';
          const itemTitle = item.title || item.description || 'Task';
          const itemDesc =
            item.description && item.description !== item.title ? item.description : null;

          return `
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px; width: 50%;">
                <div style="font-weight: bold; font-size: 10px; color: #0f172a;">${escapeHtml(itemTitle)}${escapeHtml(tagString)}</div>
                ${itemDesc ? `<div style="font-size: 10px; color: #334155; opacity: 0.5; margin-top: 2px;">${escapeHtmlMultiline(itemDesc)}</div>` : ''}
              </td>
              <td style="padding: 8px; text-align: right; font-size: 10px; width: 15%;">${escapeHtml(Number(item.hours).toFixed(2))} hrs</td>
              <td style="padding: 8px; text-align: right; font-size: 10px; width: 15%;">${formatMoney(item.rate)}</td>
              <td style="padding: 8px; text-align: right; font-size: 10px; width: 20%;">${formatMoney(item.amount)}</td>
            </tr>
          `;
        })
        .join('');

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <style>
              body {
                font-family: Helvetica, Arial, sans-serif;
                padding: 40px;
                color: #334155;
                background: #ffffff;
                font-size: 10px;
              }
              .header {
                display: flex;
                justify-content: space-between;
                margin-bottom: 30px;
              }
              .title {
                font-size: 24px;
                font-weight: bold;
                color: #0284c7;
              }
              .subtitle { margin-top: 4px; color: #64748b; font-size: 10px; }
              .company-name { font-size: 14px; font-weight: bold; color: #0f172a; margin-bottom: 2px; }
              .company-user { font-size: 10px; color: #64748b; margin-bottom: 4px; }
              .info-grid {
                display: flex;
                justify-content: space-between;
                margin-bottom: 20px;
              }
              .info-col { width: 45%; }
              .label {
                font-size: 10px;
                font-weight: bold;
                color: #64748b;
                margin-bottom: 2px;
              }
              table {
                width: 100%;
                border-collapse: collapse;
                margin-top: 10px;
                margin-bottom: 20px;
              }
              th {
                background: #f1f5f9;
                text-align: left;
                padding: 8px;
                font-size: 10px;
                font-weight: bold;
                color: #475569;
                border-bottom: 1px solid #cbd5e1;
              }
              .total-container { display: flex; justify-content: flex-end; margin-top: 10px; }
              .total-box {
                width: 40%;
                padding: 10px;
                background: #f8fafc;
                border-radius: 4px;
                border: 1px solid #e2e8f0;
                display: flex;
                justify-content: space-between;
                font-size: 12px;
                font-weight: bold;
                color: #0f172a;
              }
              .notes-box {
                margin-top: 30px;
                padding-top: 10px;
                border-top: 1px solid #e2e8f0;
              }
            </style>
          </head>
          <body>
            <!-- Header -->
            <div class="header">
              <div>
                <div class="title">INVOICE</div>
                <div class="subtitle">#${escapeHtml(inv.invoice_number)}</div>
              </div>
              <div style="text-align: right;">
                <div class="company-name">${escapeHtml(companyName)}</div>
                ${companyAddress ? `<div>${escapeHtmlMultiline(companyAddress)}</div>` : ''}
                ${companyTax ? `<div>Tax ID: ${escapeHtml(companyTax)}</div>` : ''}
              </div>
            </div>

            <!-- Info Grid -->
            <div class="info-grid">
              <div class="info-col">
                <div class="label">Billed To:</div>
                <div style="font-weight: bold; font-size: 11px; color: #0f172a;">${escapeHtml(inv.client_name)}</div>
                ${(inv as any).client_tax_id ? `<div style="margin-top: 1px;">Tax ID / RUT / CIF: ${escapeHtml((inv as any).client_tax_id)}</div>` : ''}
                ${(inv as any).client_address ? `<div style="margin-top: 1px;">${escapeHtmlMultiline((inv as any).client_address)}</div>` : ''}
                ${inv.client_email ? `<div style="margin-top: 1px;">${escapeHtml(inv.client_email)}</div>` : ''}
              </div>
              <div class="info-col">
                <div class="label">Invoice Details:</div>
                <div>Issue Date: ${escapeHtml(inv.issue_date)}</div>
                ${inv.due_date ? `<div style="margin-top: 2px;">Due Date: ${escapeHtml(inv.due_date)}</div>` : ''}
              </div>
            </div>

            <!-- Line Items Table -->
            <table>
              <thead>
                <tr>
                  <th style="width: 50%;">Description</th>
                  <th style="width: 15%; text-align: right;">Hours</th>
                  <th style="width: 15%; text-align: right;">Rate</th>
                  <th style="width: 20%; text-align: right;">Amount</th>
                </tr>
              </thead>
              <tbody>${lineItemsHtml}</tbody>
            </table>

            <!-- Total -->
            <div class="total-container">
              <div class="total-box">
                <span>Total Due:</span>
                <span>${formatMoney(inv.total_amount)}</span>
              </div>
            </div>

            <!-- Notes -->
            ${invoiceNotes ? `
              <div class="notes-box">
                <div class="label">Notes &amp; Payment Terms:</div>
                <div style="color: #475569; font-size: 10px; margin-top: 4px;">${escapeHtmlMultiline(invoiceNotes)}</div>
              </div>
            ` : ''}
          </body>
        </html>
      `;

      if (Platform.OS === 'web') {
        // On Web: generate blob URL and trigger <a> download
        const { uri } = await Print.printToFileAsync({ html });
        const a = document.createElement('a');
        a.href = uri;
        a.download = `${inv.invoice_number}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        // On Native: write to file and open share sheet
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            dialogTitle: `Download ${inv.invoice_number}`,
            UTI: 'com.adobe.pdf',
          });
        }
      }
    } catch (err: any) {
      toast.show(err.message || 'Error generating invoice PDF.', { variant: 'error' });
    }
  }, [companySettings, activeWorkspace?.name, toast]);

  // Total KPIs
  // Totals are kept per currency: USD and EUR amounts must never be added together.
  const kpiFallbackCurrency = companySettings?.default_currency || 'USD';
  const totalByCurrency = (status: Invoice['status']) =>
    formatCurrencyTotals(
      sumCentsByCurrency(
        invoices.filter((i) => i.status === status),
        (i) => i.currency,
        (i) => decimalToCents(i.total_amount)
      ),
      kpiFallbackCurrency
    );
  const paidTotal = totalByCurrency('paid');
  const pendingTotal = totalByCurrency('sent');
  const draftCount = invoices.filter((i) => i.status === 'draft').length;

  const renderInvoice: ListRenderItem<Invoice> = useCallback(
    ({ item }) => (
      <InvoiceCard
        invoice={item}
        isSending={sendingEmailId === item.id}
        onOpenStatus={setStatusTarget}
        onSendEmail={handleSendEmail}
        onDownload={handleDownloadPDF}
        onDelete={confirmDeleteInvoice}
      />
    ),
    [sendingEmailId, handleSendEmail, handleDownloadPDF, confirmDeleteInvoice]
  );

  const listHeader = (
    <View style={styles.listHeader}>
      <View style={styles.headerRow}>
        <ThemedText type="subtitle" style={styles.header} accessibilityRole="header">
          Invoices
        </ThemedText>
        <Button
          label="+ New Invoice"
          accessibilityLabel="New invoice"
          size="sm"
          onPress={openCreateModal}
        />
      </View>

      {/* Top KPIs. Multi-currency totals stack one currency per line. */}
      <View style={styles.kpiRow}>
        <Card style={styles.kpiCard} accessible accessibilityLabel={`Paid invoices: ${paidTotal}`}>
          <ThemedText style={[styles.kpiValue, { color: theme.success }]}>
            {stackTotals(paidTotal)}
          </ThemedText>
          <ThemedText style={[styles.kpiLabel, { color: theme.mutedForeground }]}>
            Paid Invoices
          </ThemedText>
        </Card>

        <Card style={styles.kpiCard} accessible accessibilityLabel={`Sent or pending: ${pendingTotal}`}>
          <ThemedText style={[styles.kpiValue, { color: theme.warning }]}>
            {stackTotals(pendingTotal)}
          </ThemedText>
          <ThemedText style={[styles.kpiLabel, { color: theme.mutedForeground }]}>
            Sent / Pending
          </ThemedText>
        </Card>

        <Card style={styles.kpiCard} accessible accessibilityLabel={`Drafts: ${draftCount}`}>
          <ThemedText style={[styles.kpiValue, { color: theme.text }]}>
            {draftCount}
          </ThemedText>
          <ThemedText style={[styles.kpiLabel, { color: theme.mutedForeground }]}>
            Drafts
          </ThemedText>
        </Card>
      </View>
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <FlatList
          data={loading ? [] : invoices}
          keyExtractor={(inv) => inv.id}
          renderItem={renderInvoice}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={theme.accent} style={{ marginTop: Spacing.four }} />
            ) : (
              <EmptyState
                iconName="receipt-outline"
                title="No invoices yet"
                description="Create your first client invoice to bill for your tracked work."
              />
            )
          }
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.accent}
              colors={[theme.accent]}
            />
          }
        />
      </SafeAreaView>

      {/* Status chooser */}
      <Sheet
        visible={statusTarget !== null}
        onClose={() => setStatusTarget(null)}
        onDismiss={flushPendingStatus}
        title={`Change Status${statusTarget ? ` · ${statusTarget.invoice_number}` : ''}`}
      >
        <View accessibilityRole="radiogroup" style={{ gap: Spacing.two }}>
          {INVOICE_STATUSES.map((st) => {
            const selected = statusTarget?.status === st;
            return (
              <Pressable
                key={st}
                accessibilityRole="radio"
                accessibilityLabel={capitalize(st)}
                accessibilityState={{ checked: selected }}
                onPress={() => handleChooseStatus(st)}
                style={({ pressed }) => [
                  styles.statusOption,
                  {
                    borderColor: selected ? theme.accent : theme.border,
                    backgroundColor: selected ? theme.accent + '15' : 'transparent',
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Badge label={st} invoiceStatus={st} />
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={selected ? theme.accent : theme.mutedForeground}
                />
              </Pressable>
            );
          })}
        </View>
      </Sheet>

      {/* New Invoice Modal */}
      <Sheet
        visible={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create New Invoice"
      >
        {/* Select Client */}
        <ThemedText style={styles.fieldLabel}>Client</ThemedText>
        {clients.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chipRow}
            accessibilityRole="radiogroup"
          >
            {clients.map((cl) => (
              <Chip
                key={cl.id}
                label={cl.name}
                role="radio"
                selected={selectedClientId === cl.id}
                onPress={() => handleSelectClient(cl.id)}
              />
            ))}
          </ScrollView>
        ) : null}

        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="Client Name *"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Client name, required"
          value={clientName}
          onChangeText={(text) => {
            setClientName(text);
            setFormError(null);
          }}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="organizationName"
          returnKeyType="next"
        />

        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="Client Email (optional)"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Client email, optional"
          value={clientEmail}
          onChangeText={setClientEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />

        {/* Invoice Number & Due Date */}
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}>
            <ThemedText style={styles.fieldLabel}>Invoice Number</ThemedText>
            <TextInput
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              accessibilityLabel="Invoice number"
              value={invoiceNumber}
              onChangeText={setInvoiceNumber}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
            />
          </View>

          <View style={{ flex: 1 }}>
            <DatePicker
              label="Due Date"
              value={dueDate}
              onChange={setDueDate}
            />
          </View>
        </View>

        {/* Item Details */}
        <ThemedText style={styles.fieldLabel}>Line Item Details</ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="Item Description"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Line item description"
          value={itemDescription}
          onChangeText={setItemDescription}
          autoCapitalize="sentences"
          returnKeyType="done"
        />

        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}>
            <ThemedText style={styles.fieldLabel}>Hours</ThemedText>
            <TextInput
              style={[
                styles.input,
                { color: theme.text, borderColor: hoursError ? theme.error : theme.border },
              ]}
              keyboardType="decimal-pad"
              value={itemHours}
              onChangeText={(text) => {
                setItemHours(text);
                setHoursError(null);
              }}
              accessibilityLabel="Hours"
              returnKeyType="done"
            />
            {hoursError ? (
              <ThemedText style={[styles.errorText, { color: theme.error }]}>{hoursError}</ThemedText>
            ) : null}
          </View>

          <View style={{ flex: 1 }}>
            <ThemedText style={styles.fieldLabel}>Hourly Rate ({currency})</ThemedText>
            <TextInput
              style={[
                styles.input,
                { color: theme.text, borderColor: rateError ? theme.error : theme.border },
              ]}
              keyboardType="decimal-pad"
              value={itemRate}
              onChangeText={(text) => {
                setItemRate(text);
                setRateError(null);
              }}
              accessibilityLabel={`Hourly rate in ${currency}`}
              returnKeyType="done"
            />
            {rateError ? (
              <ThemedText style={[styles.errorText, { color: theme.error }]}>{rateError}</ThemedText>
            ) : null}
          </View>
        </View>

        {formError ? (
          <ThemedText
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.formError, { color: theme.error }]}
          >
            {formError}
          </ThemedText>
        ) : null}

        <Button
          label="Generate Invoice"
          onPress={handleCreateInvoice}
          loading={submitting}
          fullWidth
          size="md"
          style={{ marginTop: Spacing.two }}
        />
      </Sheet>
    </ThemedView>
  );
}

/** Shows one currency total per line in the KPI cards. */
function stackTotals(formatted: string): string {
  return formatted.split(' · ').join('\n');
}

interface CardActionProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  accessibilityLabel: string;
  color: string;
  background: string;
  loading?: boolean;
  onPress: () => void;
}

function CardAction({ icon, label, accessibilityLabel, color, background, loading = false, onPress }: CardActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cardAction,
        { backgroundColor: background, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <Ionicons name={icon} size={16} color={color} />
      )}
      <ThemedText style={[styles.cardActionLabel, { color }]}>{label}</ThemedText>
    </Pressable>
  );
}

interface InvoiceCardProps {
  invoice: Invoice;
  isSending: boolean;
  onOpenStatus: (inv: Invoice) => void;
  onSendEmail: (inv: Invoice) => void;
  onDownload: (inv: Invoice) => void;
  onDelete: (inv: Invoice) => void;
}

const InvoiceCard = memo(function InvoiceCard({
  invoice: inv,
  isSending,
  onOpenStatus,
  onSendEmail,
  onDownload,
  onDelete,
}: InvoiceCardProps) {
  const theme = useTheme();

  return (
    <Card style={styles.invoiceCard}>
      <View style={styles.cardTopRow}>
        <View style={{ flex: 1 }}>
          <View style={styles.numberRow}>
            <ThemedText style={styles.invoiceNumber} numberOfLines={1}>
              {inv.invoice_number}
            </ThemedText>
            {/* The badge is the single status control: it opens the status chooser. */}
            <Pressable
              onPress={() => onOpenStatus(inv)}
              accessibilityRole="button"
              accessibilityLabel={`Status: ${capitalize(inv.status)}`}
              accessibilityHint="Opens the status chooser"
              hitSlop={touchHitSlop(30)}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <Badge
                label={inv.status}
                invoiceStatus={inv.status}
                trailing={(color) => <Ionicons name="chevron-down" size={12} color={color} />}
              />
            </Pressable>
          </View>
          <ThemedText style={[styles.invoiceMeta, { color: theme.mutedForeground }]}>
            {inv.client_name} {inv.project_name ? `· ${inv.project_name}` : ''}
          </ThemedText>
          <ThemedText style={[styles.invoiceDates, { color: theme.mutedForeground }]}>
            Issued: {inv.issue_date} {inv.due_date ? `| Due: ${inv.due_date}` : ''}
          </ThemedText>
        </View>

        <ThemedText style={[styles.invoiceTotal, { color: theme.accent }]}>
          {formatCents(decimalToCents(inv.total_amount), inv.currency)}
        </ThemedText>
      </View>

      {/* Actions */}
      <View style={[styles.cardActionsRow, { borderTopColor: theme.border }]}>
        <CardAction
          icon="mail-outline"
          label="Email"
          accessibilityLabel={`Email invoice ${inv.invoice_number}`}
          color={theme.accent}
          background={theme.accent + '15'}
          loading={isSending}
          onPress={() => onSendEmail(inv)}
        />
        <CardAction
          icon="download-outline"
          label="PDF"
          accessibilityLabel={`Download invoice ${inv.invoice_number} as PDF`}
          color={theme.accent}
          background={theme.surfaceMuted}
          onPress={() => onDownload(inv)}
        />
        <CardAction
          icon="trash-outline"
          label="Delete"
          accessibilityLabel={`Delete invoice ${inv.invoice_number}`}
          color={theme.error}
          background={theme.error + '15'}
          onPress={() => onDelete(inv)}
        />
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1 },
  scroll: { padding: Spacing.four, gap: Spacing.three, paddingBottom: ScreenBottomPadding },
  listHeader: { gap: Spacing.three },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.one },
  header: { fontSize: FontSize.title2 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  kpiCard: { flexGrow: 1, flexBasis: 96, alignItems: 'flex-start', gap: Spacing.one, padding: Spacing.three },
  kpiValue: { fontSize: FontSize.headline, fontWeight: FontWeight.bold },
  kpiLabel: { fontSize: FontSize.caption, fontWeight: FontWeight.medium },
  invoiceCard: { gap: Spacing.two },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.two },
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  invoiceNumber: { fontWeight: FontWeight.bold, fontSize: FontSize.bodyLarge, flexShrink: 1 },
  invoiceMeta: { fontSize: FontSize.small, marginTop: Spacing.one },
  invoiceDates: { fontSize: FontSize.caption, marginTop: Spacing.half },
  invoiceTotal: { fontSize: FontSize.headline, fontWeight: FontWeight.bold },
  cardActionsRow: { flexDirection: 'row', gap: Spacing.two, paddingTop: Spacing.two, borderTopWidth: 1 },
  cardAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: MinTouchTarget,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.two,
  },
  cardActionLabel: { fontSize: FontSize.small, fontWeight: FontWeight.semibold },
  statusOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: Spacing.three,
    borderWidth: 1,
    borderRadius: Radius.lg,
  },
  fieldLabel: { fontSize: FontSize.footnote, fontWeight: FontWeight.semibold, marginTop: Spacing.one },
  errorText: { fontSize: FontSize.caption, marginTop: Spacing.one },
  formError: { fontSize: FontSize.small },
  input: { minHeight: MinTouchTarget, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.three, fontSize: FontSize.body },
  chipRow: { gap: 6, paddingVertical: Spacing.one },
});
