import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction } from '@/utils/confirm';

import { useAuth } from '@/context/auth-context';
import {
  getProjects,
  createProject,
  updateProject,
  deleteProject,
  getClients,
  createClient,
  updateClient,
  deleteClient,
  type Project,
  type Client,
} from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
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

// Inline "Edit" / "Delete" text links are ~20pt tall; grow them to 44pt.
const LINK_HIT_SLOP = touchHitSlop(20, 40);

export default function ProjectsScreen() {
  const theme = useTheme();
  const toast = useToast();
  const { activeWorkspace } = useAuth();
  const groupId = activeWorkspace?.id;

  const [activeTab, setActiveTab] = useState<'projects' | 'clients'>('projects');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);

  // Project Modal
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projName, setProjName] = useState('');
  const [projRate, setProjRate] = useState('');
  const [projCurrency, setProjCurrency] = useState<'USD' | 'EUR'>('USD');
  const [projBillable, setProjBillable] = useState(true);
  const [projClientId, setProjClientId] = useState<string | null>(null);
  const [projectError, setProjectError] = useState<string | null>(null);

  // Client Modal
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientTaxId, setClientTaxId] = useState('');
  const [clientCurrency, setClientCurrency] = useState<'USD' | 'EUR'>('USD');
  const [clientError, setClientError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!groupId) return;
    try {
      const [p, c] = await Promise.all([getProjects(groupId), getClients(groupId)]);
      setProjects(p);
      setClients(c);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  // Handle Project Save
  const openNewProject = () => {
    setEditingProject(null);
    setProjName('');
    setProjRate('0');
    setProjCurrency('USD');
    setProjBillable(true);
    setProjClientId(null);
    setProjectError(null);
    setShowProjectModal(true);
  };

  const openEditProject = (p: Project) => {
    setEditingProject(p);
    setProjName(p.name);
    setProjRate(String(p.hourly_rate));
    setProjCurrency((p.currency === 'EUR' ? 'EUR' : 'USD'));
    setProjBillable(Boolean(p.is_billable));
    setProjClientId(p.client_id ?? null);
    setProjectError(null);
    setShowProjectModal(true);
  };

  const handleSaveProject = async () => {
    if (!groupId) return;
    if (!projName.trim()) {
      setProjectError('Enter a project name.');
      return;
    }
    setProjectError(null);
    setSubmitting(true);
    try {
      if (editingProject) {
        await updateProject(editingProject.id, {
          groupId,
          name: projName.trim(),
          hourlyRate: parseFloat(projRate) || 0,
          currency: projCurrency,
          isBillable: projBillable,
          clientId: projClientId,
        });
      } else {
        await createProject({
          groupId,
          name: projName.trim(),
          hourlyRate: parseFloat(projRate) || 0,
          currency: projCurrency,
          isBillable: projBillable,
          clientId: projClientId,
        });
      }

      setShowProjectModal(false);
      await loadData();
    } catch (e: any) {
      setProjectError(e.message || 'Error saving project.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProject = (id: string) => {
    if (!groupId) return;
    confirmAction({
      title: 'Delete Project',
      message: 'Are you sure you want to delete this project?',
      confirmText: 'Delete',
      onConfirm: async () => {
        try {
          await deleteProject(id, groupId);
          await loadData();
        } catch (e: any) {
          toast.show(e.message || 'Error deleting project.', { variant: 'error' });
        }
      },
    });
  };

  // Handle Client Save
  const openNewClient = () => {
    setEditingClient(null);
    setClientName('');
    setClientEmail('');
    setClientAddress('');
    setClientTaxId('');
    setClientCurrency('USD');
    setClientError(null);
    setShowClientModal(true);
  };

  const openEditClient = (c: Client) => {
    setEditingClient(c);
    setClientName(c.name);
    setClientEmail(c.email || '');
    setClientAddress(c.address || '');
    setClientTaxId(c.tax_id || '');
    setClientCurrency((c.currency === 'EUR' ? 'EUR' : 'USD'));
    setClientError(null);
    setShowClientModal(true);
  };

  const handleSaveClient = async () => {
    if (!groupId) return;
    if (!clientName.trim()) {
      setClientError('Enter a client name.');
      return;
    }
    setClientError(null);
    setSubmitting(true);
    try {
      if (editingClient) {
        await updateClient(editingClient.id, {
          groupId,
          name: clientName.trim(),
          email: clientEmail.trim() || null,
          address: clientAddress.trim() || null,
          taxId: clientTaxId.trim() || null,
          currency: clientCurrency,
        });
      } else {
        await createClient({
          groupId,
          name: clientName.trim(),
          email: clientEmail.trim() || null,
          address: clientAddress.trim() || null,
          taxId: clientTaxId.trim() || null,
          currency: clientCurrency,
        });
      }
      setShowClientModal(false);
      await loadData();

    } catch (e: any) {
      setClientError(e.message || 'Error saving client.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteClient = (id: string) => {
    if (!groupId) return;
    confirmAction({
      title: 'Delete Client',
      message: 'Are you sure you want to delete this client?',
      confirmText: 'Delete',
      onConfirm: async () => {
        try {
          await deleteClient(id, groupId);
          await loadData();
        } catch (e: any) {
          toast.show(e.message || 'Error deleting client.', { variant: 'error' });
        }
      },
    });
  };

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={handleRefresh}
      tintColor={theme.accent}
      colors={[theme.accent]}
    />
  );

  const renderRowActions = (name: string, onEdit: () => void, onDelete: () => void) => (
    <View style={{ flexDirection: 'row', gap: Spacing.four }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Edit ${name}`}
        hitSlop={LINK_HIT_SLOP}
        onPress={onEdit}
      >
        <ThemedText style={{ color: theme.accent, fontSize: FontSize.small }}>Edit</ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${name}`}
        hitSlop={LINK_HIT_SLOP}
        onPress={onDelete}
      >
        <ThemedText style={{ color: theme.error, fontSize: FontSize.small }}>Delete</ThemedText>
      </Pressable>
    </View>
  );

  const renderInlineError = (message: string | null) =>
    message ? (
      <ThemedText
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{ color: theme.error, fontSize: FontSize.small }}
      >
        {message}
      </ThemedText>
    ) : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <View style={styles.headerRow}>
          <ThemedText type="subtitle" style={styles.header} accessibilityRole="header">
            Projects & Clients
          </ThemedText>
          <Button
            label={activeTab === 'projects' ? '+ Project' : '+ Client'}
            accessibilityLabel={activeTab === 'projects' ? 'New project' : 'New client'}
            size="sm"
            onPress={activeTab === 'projects' ? openNewProject : openNewClient}
          />
        </View>

        {/* Tab switch */}
        <View style={styles.tabContainer} accessibilityRole="tablist">
          {(
            [
              { id: 'projects', label: `Projects (${projects.length})` },
              { id: 'clients', label: `Clients (${clients.length})` },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected }}
                style={[styles.tabBtn, selected && { backgroundColor: theme.accent }]}
                onPress={() => setActiveTab(tab.id)}
              >
                <ThemedText style={{ color: selected ? theme.onAccent : theme.text, fontWeight: FontWeight.semibold }}>
                  {tab.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ marginTop: Spacing.four }} />
        ) : activeTab === 'projects' ? (
          <FlatList
            data={projects}
            keyExtractor={(p) => p.id}
            contentContainerStyle={styles.list}
            refreshControl={refreshControl}
            ListEmptyComponent={
              <EmptyState iconName="folder-open-outline" title="No projects yet" description="Tap + Project to add one." />
            }
            renderItem={({ item }) => (
              <Card style={styles.itemCard}>
                <View style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <ThemedText style={styles.itemTitle}>{item.name}</ThemedText>
                    <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.small }}>
                      {item.client_name ? `Client: ${item.client_name}` : 'No client'}
                    </ThemedText>
                  </View>
                  <View style={styles.itemSide}>
                    <ThemedText style={{ fontWeight: FontWeight.semibold, color: item.is_billable ? theme.success : theme.mutedForeground }}>
                      {item.is_billable ? `${item.currency === 'EUR' ? '€' : '$'}${Number(item.hourly_rate).toFixed(2)}/h` : 'Non-billable'}
                    </ThemedText>
                    {renderRowActions(
                      item.name,
                      () => openEditProject(item),
                      () => handleDeleteProject(item.id)
                    )}
                  </View>
                </View>
              </Card>
            )}
          />
        ) : (
          <FlatList
            data={clients}
            keyExtractor={(c) => c.id}
            contentContainerStyle={styles.list}
            refreshControl={refreshControl}
            ListEmptyComponent={
              <EmptyState iconName="people-outline" title="No clients yet" description="Tap + Client to add one." />
            }
            renderItem={({ item }) => (
              <Card style={styles.itemCard}>
                <View style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <ThemedText style={styles.itemTitle}>{item.name}</ThemedText>
                    {item.email && (
                      <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.small }}>
                        {item.email}
                      </ThemedText>
                    )}
                    {item.tax_id && (
                      <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.footnote }}>
                        Tax ID: {item.tax_id}
                      </ThemedText>
                    )}
                  </View>
                  <View style={styles.itemSide}>
                    <ThemedText style={{ fontWeight: FontWeight.semibold, color: theme.text }}>
                      {item.currency}
                    </ThemedText>
                    {renderRowActions(
                      item.name,
                      () => openEditClient(item),
                      () => handleDeleteClient(item.id)
                    )}
                  </View>
                </View>
              </Card>
            )}
          />
        )}
      </SafeAreaView>

      {/* Project Modal */}
      <Sheet
        visible={showProjectModal}
        onClose={() => setShowProjectModal(false)}
        title={editingProject ? 'Edit Project' : 'New Project'}
      >
        <ThemedText style={styles.label}>Project Name *</ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="e.g. Website Redesign"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Project name, required"
          value={projName}
          onChangeText={setProjName}
          autoCapitalize="words"
          returnKeyType="done"
        />

        <ThemedText style={styles.label}>Hourly Rate</ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="0.00"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Hourly rate"
          keyboardType="numeric"
          value={projRate}
          onChangeText={setProjRate}
          returnKeyType="done"
        />

        <ThemedText style={styles.label}>Currency & Billable</ThemedText>
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          {(['USD', 'EUR'] as const).map((curr) => (
            <Chip
              key={curr}
              label={curr}
              size="md"
              role="radio"
              selected={projCurrency === curr}
              onPress={() => setProjCurrency(curr)}
            />
          ))}

          <Chip
            label={projBillable ? 'Billable' : 'Non-Billable'}
            accessibilityLabel="Billable"
            size="md"
            role="switch"
            selected={projBillable}
            selectedColor={theme.success}
            onPress={() => setProjBillable((v) => !v)}
          />
        </View>

        <ThemedText style={styles.label}>Client</ThemedText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chipRow}
          accessibilityRole="radiogroup"
        >
          <Chip
            label="No client"
            size="md"
            role="radio"
            outline
            selected={projClientId === null}
            onPress={() => setProjClientId(null)}
          />
          {clients.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              size="md"
              role="radio"
              outline
              selected={projClientId === c.id}
              onPress={() => setProjClientId(c.id)}
            />
          ))}
        </ScrollView>

        {renderInlineError(projectError)}

        <Button
          label={editingProject ? 'Update Project' : 'Create Project'}
          onPress={handleSaveProject}
          loading={submitting}
          fullWidth
          size="md"
        />
      </Sheet>

      {/* Client Modal */}
      <Sheet
        visible={showClientModal}
        onClose={() => setShowClientModal(false)}
        title={editingClient ? 'Edit Client' : 'New Client'}
      >
        <ThemedText style={styles.label}>Client Name *</ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="e.g. Acme Corp"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Client name, required"
          value={clientName}
          onChangeText={setClientName}
          autoCapitalize="words"
          textContentType="organizationName"
          returnKeyType="next"
        />

        <ThemedText style={styles.label}>Email</ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="billing@acme.com"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Client email"
          value={clientEmail}
          onChangeText={setClientEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />

        <ThemedText style={styles.label}>Tax ID / RNC</ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="Tax ID"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Tax ID or RNC"
          value={clientTaxId}
          onChangeText={setClientTaxId}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
        />

        <ThemedText style={styles.label}>Currency</ThemedText>
        <View style={{ flexDirection: 'row', gap: Spacing.two }} accessibilityRole="radiogroup">
          {(['USD', 'EUR'] as const).map((curr) => (
            <Chip
              key={curr}
              label={curr}
              size="md"
              role="radio"
              selected={clientCurrency === curr}
              onPress={() => setClientCurrency(curr)}
            />
          ))}
        </View>

        {renderInlineError(clientError)}

        <Button
          label={editingClient ? 'Update Client' : 'Create Client'}
          onPress={handleSaveClient}
          loading={submitting}
          fullWidth
          size="md"
        />
      </Sheet>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.four, paddingTop: Spacing.four },
  header: { fontSize: FontSize.title1, flexShrink: 1 },
  tabContainer: { flexDirection: 'row', paddingHorizontal: Spacing.four, marginTop: Spacing.two, gap: Spacing.two },
  tabBtn: { flex: 1, minHeight: MinTouchTarget, justifyContent: 'center', paddingVertical: Spacing.two, borderRadius: Radius.md, alignItems: 'center' },
  list: { padding: Spacing.four, gap: Spacing.two, paddingBottom: ScreenBottomPadding },
  itemCard: { gap: Spacing.one },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemTitle: { fontWeight: FontWeight.semibold, fontSize: FontSize.bodyLarge },
  itemSide: { alignItems: 'flex-end', gap: Spacing.two },
  label: { fontSize: FontSize.small, fontWeight: FontWeight.medium, marginTop: Spacing.one },
  input: { minHeight: MinTouchTarget, borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: FontSize.body },
  chipRow: { gap: Spacing.one, paddingVertical: Spacing.one },
});
