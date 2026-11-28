import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/context/auth-context';
import {
  getSettings,
  updateCompanySettings,
  inviteMember,
  type GroupMember,
} from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Chip } from '@/components/ui/chip';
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
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function SettingsScreen() {
  const theme = useTheme();
  const toast = useToast();
  const { user, signOut, activeWorkspace } = useAuth();

  const groupId = activeWorkspace?.id;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [inviting, setInviting] = useState(false);

  // Settings form
  const [companyName, setCompanyName] = useState('');
  const [address, setAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'EUR'>('USD');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [companyError, setCompanyError] = useState<string | null>(null);

  // Team members
  const [members, setMembers] = useState<GroupMember[]>([]);

  // Invite modal
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member'>('member');
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!groupId) return;
    try {
      const data = await getSettings(groupId);
      if (data.companySettings) {
        setCompanyName(data.companySettings.company_name || '');
        setAddress(data.companySettings.address || '');
        setTaxId(data.companySettings.tax_id || '');
        setCurrency(data.companySettings.default_currency || 'USD');
        setInvoiceNotes(data.companySettings.invoice_notes || '');
      }
      setMembers(data.members || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveCompany = async () => {
    if (!groupId) return;
    if (!companyName.trim()) {
      setCompanyError('Enter a company name.');
      return;
    }
    setCompanyError(null);
    setSaving(true);
    try {
      await updateCompanySettings({
        groupId,
        companyName: companyName.trim(),
        address: address.trim() || null,
        taxId: taxId.trim() || null,
        defaultCurrency: currency,
        invoiceNotes: invoiceNotes.trim() || null,
      });
      toast.show('Company settings saved.', { variant: 'success' });
    } catch (e: any) {
      toast.show(e.message || 'Error saving company settings.', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const openInviteModal = () => {
    setInviteMsg(null);
    setShowInviteModal(true);
  };

  const handleInvite = async () => {
    if (!groupId) return;
    if (!inviteEmail.trim()) {
      setInviteMsg('Enter an email address.');
      return;
    }
    setInviting(true);
    setInviteMsg(null);
    try {
      await inviteMember({
        groupId,
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteEmail('');
      setShowInviteModal(false);
      await loadData();
      toast.show('Invitation sent.', { variant: 'success' });
    } catch (e: any) {
      setInviteMsg(e.message || 'Error sending invitation');
    } finally {
      setInviting(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {/* Expo apps are edge-to-edge on Android, so 'padding' is used on both platforms. */}
        <KeyboardAvoidingView behavior="padding" style={styles.safe}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <ThemedText type="subtitle" style={styles.header} accessibilityRole="header">
              Settings
            </ThemedText>

            {/* Account Profile Card */}
            <Card style={styles.card}>
              <ThemedText type="smallBold" accessibilityRole="header" style={[styles.sectionTitle, { color: theme.mutedForeground }]}>
                My Profile
              </ThemedText>
              <View style={styles.userRow}>
                <View
                  style={[styles.avatar, { backgroundColor: theme.accent }]}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <ThemedText style={{ color: theme.onAccent, fontSize: FontSize.headline, fontWeight: FontWeight.bold }}>
                    {user?.name?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase() || 'U'}
                  </ThemedText>
                </View>
                <View style={{ flex: 1 }}>
                  <ThemedText style={{ fontWeight: FontWeight.semibold, fontSize: FontSize.bodyLarge }}>
                    {user?.name || 'User'}
                  </ThemedText>
                  <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.small }}>
                    {user?.email}
                  </ThemedText>
                </View>
              </View>

              <Button
                label="Sign Out"
                variant="destructive"
                onPress={signOut}
                fullWidth
                size="md"
              />
            </Card>

            {loading ? (
              <ActivityIndicator color={theme.accent} style={{ marginTop: Spacing.four }} />
            ) : (
              <>
                {/* Workspace Company Settings Card */}
                <Card style={styles.card}>
                  <ThemedText type="smallBold" accessibilityRole="header" style={[styles.sectionTitle, { color: theme.mutedForeground }]}>
                    Company / Workspace Settings
                  </ThemedText>

                  <ThemedText style={styles.label}>Company Name *</ThemedText>
                  <TextInput
                    style={[styles.input, { color: theme.text, borderColor: companyError ? theme.error : theme.border }]}
                    placeholder="Company Name"
                    placeholderTextColor={theme.mutedForeground}
                    accessibilityLabel="Company name, required"
                    value={companyName}
                    onChangeText={(text) => {
                      setCompanyName(text);
                      setCompanyError(null);
                    }}
                    autoCapitalize="words"
                    autoComplete="organization"
                    textContentType="organizationName"
                    returnKeyType="next"
                  />
                  {companyError ? (
                    <ThemedText
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      style={{ color: theme.error, fontSize: FontSize.small }}
                    >
                      {companyError}
                    </ThemedText>
                  ) : null}

                  <ThemedText style={styles.label}>Tax ID / RNC</ThemedText>
                  <TextInput
                    style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                    placeholder="e.g. 123-45678-9"
                    placeholderTextColor={theme.mutedForeground}
                    accessibilityLabel="Tax ID or RNC"
                    value={taxId}
                    onChangeText={setTaxId}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    returnKeyType="next"
                  />

                  <ThemedText style={styles.label}>Address</ThemedText>
                  <TextInput
                    style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                    placeholder="Company Address"
                    placeholderTextColor={theme.mutedForeground}
                    accessibilityLabel="Company address"
                    value={address}
                    onChangeText={setAddress}
                    autoCapitalize="words"
                    autoComplete="street-address"
                    textContentType="fullStreetAddress"
                    returnKeyType="done"
                  />

                  <ThemedText style={styles.label}>Default Currency</ThemedText>
                  <View style={{ flexDirection: 'row', gap: Spacing.two }} accessibilityRole="radiogroup">
                    {(['USD', 'EUR'] as const).map((curr) => (
                      <Chip
                        key={curr}
                        label={curr}
                        size="md"
                        role="radio"
                        selected={currency === curr}
                        onPress={() => setCurrency(curr)}
                        style={styles.flex}
                      />
                    ))}
                  </View>

                  <ThemedText style={styles.label}>Default Invoice Notes</ThemedText>
                  <TextInput
                    style={[styles.input, styles.multiline, { color: theme.text, borderColor: theme.border }]}
                    placeholder="Thank you for your business!"
                    placeholderTextColor={theme.mutedForeground}
                    accessibilityLabel="Default invoice notes"
                    value={invoiceNotes}
                    onChangeText={setInvoiceNotes}
                    multiline
                    autoCapitalize="sentences"
                  />

                  <Button
                    label="Save Settings"
                    onPress={handleSaveCompany}
                    loading={saving}
                    fullWidth
                    size="md"
                  />
                </Card>

                {/* Team Members Card */}
                <Card style={styles.card}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <ThemedText type="smallBold" accessibilityRole="header" style={[styles.sectionTitle, { color: theme.mutedForeground }]}>
                      Team Members ({members.length})
                    </ThemedText>
                    <Button
                      label="+ Invite"
                      accessibilityLabel="Invite team member"
                      variant="secondary"
                      size="sm"
                      onPress={openInviteModal}
                    />
                  </View>

                  {members.map((member) => (
                    <View key={member.id} style={[styles.memberRow, { borderBottomColor: theme.border }]}>
                      <View style={{ flex: 1 }}>
                        <ThemedText style={{ fontWeight: FontWeight.medium }}>
                          {member.user?.name || member.email}
                        </ThemedText>

                        <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.footnote }}>
                          {member.email}
                        </ThemedText>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                        <Badge
                          label={member.role}
                          variant={member.role === 'owner' ? 'success' : member.role === 'admin' ? 'default' : 'muted'}
                        />
                        {member.status === 'invited' && <Badge label="invited" variant="warning" />}
                      </View>
                    </View>
                  ))}
                </Card>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Invite Member Modal */}
      <Sheet
        visible={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        title="Invite Team Member"
      >
        {inviteMsg && (
          <ThemedText
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{ color: theme.error, fontSize: FontSize.small, marginBottom: Spacing.two }}
          >
            {inviteMsg}
          </ThemedText>
        )}

        <ThemedText style={styles.label}>Email Address *</ThemedText>
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="member@company.com"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Email address, required"
          value={inviteEmail}
          onChangeText={setInviteEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          returnKeyType="send"
          onSubmitEditing={handleInvite}
        />

        <ThemedText style={styles.label}>Role</ThemedText>
        <View
          style={{ flexDirection: 'row', gap: Spacing.two, marginBottom: Spacing.three }}
          accessibilityRole="radiogroup"
        >
          {(['member', 'admin'] as const).map((r) => (
            <Chip
              key={r}
              label={r.toUpperCase()}
              accessibilityLabel={r === 'admin' ? 'Admin' : 'Member'}
              size="md"
              role="radio"
              selected={inviteRole === r}
              onPress={() => setInviteRole(r)}
              style={styles.flex}
            />
          ))}
        </View>

        <Button
          label="Send Invitation"
          onPress={handleInvite}
          loading={inviting}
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
  flex: { flex: 1 },
  scroll: { padding: Spacing.four, gap: Spacing.three, paddingBottom: ScreenBottomPadding },
  header: { fontSize: FontSize.title1, marginBottom: Spacing.one },
  card: { gap: Spacing.two },
  sectionTitle: { textTransform: 'uppercase', fontSize: FontSize.caption, letterSpacing: 0.5 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginVertical: Spacing.one },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: FontSize.small, fontWeight: FontWeight.medium, marginTop: Spacing.one },
  input: { minHeight: MinTouchTarget, borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: FontSize.body },
  multiline: { height: 70, textAlignVertical: 'top' },
  memberRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.one + 2, borderBottomWidth: StyleSheet.hairlineWidth },
});
