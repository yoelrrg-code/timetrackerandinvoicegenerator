import { memo, useEffect, useRef, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ListRenderItem,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '@/utils/confirm';

import { useAuth } from '@/context/auth-context';
import {
  getProjects,
  getTimeEntries,
  createTimeEntry,
  updateTimeEntry,
  deleteTimeEntry,
  getTags,
  type Project,
  type TimeEntry,
  type Tag,
} from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { DatePicker } from '@/components/ui/date-picker';
import { TimePicker } from '@/components/ui/time-picker';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { ElapsedClock } from '@/components/elapsed-clock';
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
import { buildManualRange, formatDuration, isoToLocalDateKey, toLocalDateKey } from '@/utils/date';

function formatTime(iso: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Duration of a finished entry. Running entries are rendered with <ElapsedClock />. */
function entryDuration(entry: TimeEntry): string {
  const start = new Date(entry.start_time).getTime();
  const end = entry.end_time ? new Date(entry.end_time).getTime() : start;
  return formatDuration(Math.floor((end - start) / 1000));
}


export default function TimerScreen() {
  const theme = useTheme();
  const toast = useToast();
  const { activeWorkspace } = useAuth();
  const groupId = activeWorkspace?.id;

  const [mode, setMode] = useState<'timer' | 'manual'>('timer');

  // Timer state. The elapsed time is rendered by <ElapsedClock />, which owns
  // its own interval, so this screen does not re-render every second.
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [startTimeIso, setStartTimeIso] = useState<string | null>(null);
  const running = activeEntryId !== null;
  // Mirrors activeEntryId so load() can compare against the latest value
  // without depending on it (avoids stale closures).
  const activeEntryIdRef = useRef<string | null>(null);
  // Incremented on every load and timer mutation; stale load responses are dropped.
  const loadSeqRef = useRef(0);

  // Timer Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [isBillable, setIsBillable] = useState(true);

  // Manual Form state
  const [manualTitle, setManualTitle] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualDate, setManualDate] = useState(() => toLocalDateKey(new Date()));
  const [manualStartTime, setManualStartTime] = useState('09:00');
  const [manualEndTime, setManualEndTime] = useState('17:00');
  const [manualProject, setManualProject] = useState<Project | null>(null);
  const [manualTagIds, setManualTagIds] = useState<string[]>([]);
  const [manualBillable, setManualBillable] = useState(true);
  const [manualError, setManualError] = useState<string | null>(null);

  // Data & Modals
  const [projects, setProjects] = useState<Project[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [showProjectPicker, setShowProjectPicker] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);

  // Edit entry modal state
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editProjectId, setEditProjectId] = useState<string | null>(null);
  const [editBillable, setEditBillable] = useState(true);
  const [editTagIds, setEditTagIds] = useState<string[]>([]);
  const [editError, setEditError] = useState<string | null>(null);

  const setActiveTimer = useCallback((entryId: string | null, startIso: string | null) => {
    activeEntryIdRef.current = entryId;
    setActiveEntryId(entryId);
    setStartTimeIso(entryId ? startIso : null);
  }, []);

  const resetTimerForm = useCallback(() => {
    setTitle('');
    setDescription('');
    setSelectedTagIds([]);
  }, []);

  const load = useCallback(async () => {
    if (!groupId) return;
    const seq = ++loadSeqRef.current;
    try {
      const [p, t, e] = await Promise.all([
        getProjects(groupId),
        getTags(groupId),
        getTimeEntries(groupId, 50),
      ]);
      // A newer load or a timer start/stop happened meanwhile: this response is stale.
      if (seq !== loadSeqRef.current) return;

      setProjects(p);
      setTags(t);
      setEntries(e);

      // The running timer always comes from the server response.
      const active = e.find((entry) => !entry.end_time) ?? null;
      if (active) {
        if (active.id !== activeEntryIdRef.current) {
          // Hydrate the form only for a newly discovered running entry so
          // in-progress edits to the current one are not overwritten.
          setTitle(active.title);
          setDescription(active.description || '');
          setIsBillable(active.is_billable);
          setSelectedProject(
            active.project_id ? p.find((pr) => pr.id === active.project_id) ?? null : null
          );
          setSelectedTagIds(active.tags?.map((tg) => tg.id) ?? []);
        }
        setActiveTimer(active.id, active.start_time);
      } else if (activeEntryIdRef.current) {
        // The timer was stopped elsewhere (another device or the web app).
        setActiveTimer(null, null);
        resetTimerForm();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [groupId, setActiveTimer, resetTimerForm]);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh the running-timer state from the server when the app returns to
  // the foreground. The clock itself resyncs inside <ElapsedClock />.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => subscription.remove();
  }, [load]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const handleStartTimer = async () => {
    if (!groupId) return;
    setSubmitting(true);
    try {
      const now = new Date();
      const nowIso = now.toISOString();
      const entry = await createTimeEntry({
        groupId,
        title: title.trim() || 'Untitled Task',
        description: description.trim() || null,
        projectId: selectedProject?.id ?? null,
        entryDate: toLocalDateKey(now),
        startTime: nowIso,
        isBillable,
      });
      // Invalidate any in-flight load that could still report the old state.
      loadSeqRef.current++;
      setActiveTimer(entry.id, entry.start_time || nowIso);
    } catch (e: any) {
      toast.show(e.message || 'Error starting timer.', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStopTimer = async () => {
    if (!groupId || !activeEntryId) return;
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      // Single PATCH: end time and tags are saved atomically.
      await updateTimeEntry(activeEntryId, {
        groupId,
        title: title.trim() || 'Untitled Task',
        description: description.trim() || null,
        projectId: selectedProject?.id ?? null,
        isBillable,
        endTime: nowIso,
        ...(startTimeIso
          ? { startTime: startTimeIso, entryDate: isoToLocalDateKey(startTimeIso) }
          : {}),
        tagIds: selectedTagIds,
      });
      setActiveTimer(null, null);
      resetTimerForm();
      // load() also invalidates any in-flight load that still saw this entry running.
      await load();
    } catch (e: any) {
      toast.show(e.message || 'Error stopping timer.', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateManual = async () => {
    if (!groupId) return;
    if (!manualTitle.trim()) {
      setManualError('Enter a task title.');
      return;
    }
    const range = buildManualRange(manualDate, manualStartTime, manualEndTime);
    if (!range.ok) {
      setManualError(range.error);
      return;
    }
    setManualError(null);
    setSubmitting(true);
    try {
      // createTimeEntry does not accept tags, so they are attached with a
      // second call. A failure there is reported explicitly (see below).
      const entry = await createTimeEntry({
        groupId,
        title: manualTitle.trim(),
        description: manualDesc.trim() || null,
        projectId: manualProject?.id ?? null,
        entryDate: manualDate,
        startTime: range.startIso,
        endTime: range.endIso,
        isBillable: manualBillable,
      });

      let tagsSaved = true;
      if (manualTagIds.length > 0) {
        try {
          await updateTimeEntry(entry.id, {
            groupId,
            tagIds: manualTagIds,
          });
        } catch (tagError) {
          console.error(tagError);
          tagsSaved = false;
        }
      }

      setManualTitle('');
      setManualDesc('');
      setManualTagIds([]);
      await load();
      if (tagsSaved) {
        toast.show('Time entry saved.', { variant: 'success' });
      } else {
        toast.show(
          'Time entry saved, but its tags could not be saved. Open the entry to add them again.',
          { variant: 'error' }
        );
      }
    } catch (e: any) {
      setManualError(e.message || 'Error creating manual entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = useCallback((entry: TimeEntry) => {
    setEditingEntry(entry);
    setEditTitle(entry.title);
    setEditDesc(entry.description || '');
    setEditProjectId(entry.project_id);
    setEditBillable(entry.is_billable);
    setEditTagIds(entry.tags?.map((t) => t.id) || []);
    setEditError(null);
  }, []);

  const handleUpdateEntry = async () => {
    if (!groupId || !editingEntry) return;
    setSubmitting(true);
    setEditError(null);
    try {
      const savedTitle = editTitle.trim();
      const savedDesc = editDesc.trim() || null;
      await updateTimeEntry(editingEntry.id, {
        groupId,
        title: savedTitle,
        description: savedDesc,
        projectId: editProjectId,
        isBillable: editBillable,
        tagIds: editTagIds,
      });
      // Editing the running entry: sync the timer form so stopping it does
      // not PATCH the pre-edit values back.
      if (editingEntry.id === activeEntryIdRef.current) {
        setTitle(savedTitle);
        setDescription(savedDesc ?? '');
        setSelectedProject(
          editProjectId ? projects.find((pr) => pr.id === editProjectId) ?? null : null
        );
        setSelectedTagIds(editTagIds);
        setIsBillable(editBillable);
      }
      setEditingEntry(null);
      await load();
    } catch (e: any) {
      // The edit sheet is still open, so the error is shown inline.
      setEditError(e.message || 'Error updating entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEntry = (id: string) => {
    if (!groupId) return;
    confirmAction({
      title: 'Delete Time Entry',
      message: 'Are you sure you want to delete this time entry?',
      confirmText: 'Delete',
      onConfirm: async () => {
        try {
          await deleteTimeEntry(id, groupId);
          setEditingEntry(null);
          await load();
        } catch (e: any) {
          setEditError(e.message || 'Error deleting entry.');
        }
      },
    });
  };

  const toggleTagSelection = (tagId: string, currentList: string[], setList: (val: string[]) => void) => {
    if (currentList.includes(tagId)) {
      setList(currentList.filter((id) => id !== tagId));
    } else {
      setList([...currentList, tagId]);
    }
  };

  const renderEntry: ListRenderItem<TimeEntry> = useCallback(
    ({ item }) => <EntryRow entry={item} onPress={openEditModal} />,
    [openEditModal]
  );

  const renderTagPicker = (selectedIds: string[], setIds: (val: string[]) => void) =>
    tags.length > 0 && (
      <View style={{ gap: Spacing.one }}>
        <ThemedText style={[styles.fieldLabel, { color: theme.mutedForeground }]}>Tags:</ThemedText>
        <View style={styles.tagWrap}>
          {tags.map((t) => (
            <Chip
              key={t.id}
              label={t.name}
              role="checkbox"
              tint={t.color}
              selected={selectedIds.includes(t.id)}
              onPress={() => toggleTagSelection(t.id, selectedIds, setIds)}
            />
          ))}
        </View>
      </View>
    );

  const renderProjectButton = (project: Project | null, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={project ? `Project: ${project.name}` : 'Select project'}
      accessibilityHint="Opens the project list"
      accessibilityState={{ disabled }}
      style={[styles.input, styles.pickerButton, { borderColor: theme.border }]}
      onPress={() => setShowProjectPicker(true)}
      disabled={disabled}
    >
      <ThemedText style={{ color: project ? theme.text : theme.mutedForeground, fontSize: FontSize.body }}>
        {project ? `Project: ${project.name}` : 'Select Project'}
      </ThemedText>
    </Pressable>
  );

  const listHeader = (
    <View style={styles.listHeader}>
      {/* Header */}
      <ThemedText type="subtitle" style={styles.header} accessibilityRole="header">
        Time Tracker
      </ThemedText>

      {/* Mode Switcher */}
      <View style={styles.modeContainer} accessibilityRole="tablist">
        {(
          [
            { id: 'timer', label: 'Timer', icon: 'timer-outline' },
            { id: 'manual', label: 'Manual Entry', icon: 'create-outline' },
          ] as const
        ).map((m) => {
          const selected = mode === m.id;
          const color = selected ? theme.onAccent : theme.text;
          return (
            <Pressable
              key={m.id}
              accessibilityRole="tab"
              accessibilityLabel={m.label}
              accessibilityState={{ selected }}
              style={[styles.modeBtn, selected && { backgroundColor: theme.accent }]}
              onPress={() => setMode(m.id)}
            >
              <Ionicons name={m.icon} size={16} color={color} />
              <ThemedText style={{ color, fontWeight: FontWeight.semibold }}>{m.label}</ThemedText>
            </Pressable>
          );
        })}
      </View>

      {mode === 'timer' ? (
        /* Timer Card */
        <Card style={styles.clockCard}>
          <ElapsedClock
            startIso={running ? startTimeIso : null}
            style={[styles.clock, { color: running ? theme.accent : theme.text }]}
            accessibilityLabelPrefix={running ? 'Timer running' : 'Timer stopped'}
          />

          <TextInput
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            placeholder="What are you working on?"
            placeholderTextColor={theme.mutedForeground}
            accessibilityLabel="Task title"
            value={title}
            onChangeText={setTitle}
            editable={!running}
            autoCapitalize="sentences"
            returnKeyType="done"
          />

          <TextInput
            style={[styles.input, styles.multiline, { color: theme.text, borderColor: theme.border }]}
            placeholder="Description (optional)"
            placeholderTextColor={theme.mutedForeground}
            accessibilityLabel="Description, optional"
            value={description}
            onChangeText={setDescription}
            multiline
            autoCapitalize="sentences"
          />

          {renderProjectButton(selectedProject, running)}
          {renderTagPicker(selectedTagIds, setSelectedTagIds)}

          <BillableToggle
            checked={isBillable}
            disabled={running}
            onToggle={() => setIsBillable((v) => !v)}
          />

          <Button
            label={running ? 'Stop Timer' : 'Start Timer'}
            variant={running ? 'destructive' : 'primary'}
            onPress={running ? handleStopTimer : handleStartTimer}
            loading={submitting}
            fullWidth
            size="lg"
          />
        </Card>
      ) : (
        /* Manual Entry Card */
        <Card style={styles.clockCard}>
          <ThemedText type="smallBold" style={[styles.sectionTitle, { color: theme.mutedForeground }]}>
            Create Manual Entry
          </ThemedText>

          <TextInput
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            placeholder="Task title *"
            placeholderTextColor={theme.mutedForeground}
            accessibilityLabel="Task title, required"
            value={manualTitle}
            onChangeText={setManualTitle}
            autoCapitalize="sentences"
            returnKeyType="done"
          />

          <TextInput
            style={[styles.input, styles.multiline, { color: theme.text, borderColor: theme.border }]}
            placeholder="Description (optional)"
            placeholderTextColor={theme.mutedForeground}
            accessibilityLabel="Description, optional"
            value={manualDesc}
            onChangeText={setManualDesc}
            multiline
            autoCapitalize="sentences"
          />

          {/* Date row */}
          <DatePicker
            label="Date"
            value={manualDate}
            onChange={setManualDate}
          />

          {/* Start & End Time row */}
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <TimePicker
              label="Start Time"
              value={manualStartTime}
              onChange={setManualStartTime}
            />
            <TimePicker
              label="End Time"
              value={manualEndTime}
              onChange={setManualEndTime}
            />
          </View>

          {renderProjectButton(manualProject)}
          {renderTagPicker(manualTagIds, setManualTagIds)}

          <BillableToggle checked={manualBillable} onToggle={() => setManualBillable((v) => !v)} />

          {manualError && (
            <ThemedText
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={{ color: theme.error, fontSize: FontSize.small }}
            >
              {manualError}
            </ThemedText>
          )}

          <Button
            label="Save Time Entry"
            onPress={handleCreateManual}
            loading={submitting}
            fullWidth
            size="lg"
          />
        </Card>
      )}

      {/* Recent Entries */}
      <ThemedText
        type="smallBold"
        accessibilityRole="header"
        style={[styles.sectionTitle, { color: theme.mutedForeground }]}
      >
        Recent Time Entries ({entries.length})
      </ThemedText>
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {/* Expo apps are edge-to-edge on Android, so the window does not resize for
            the keyboard; 'padding' is the documented behavior on both platforms. */}
        <KeyboardAvoidingView behavior="padding" style={styles.safe}>
          <FlatList
            data={loading ? [] : entries}
            keyExtractor={(entry) => entry.id}
            renderItem={renderEntry}
            ListHeaderComponent={listHeader}
            ListEmptyComponent={
              loading ? (
                <ActivityIndicator color={theme.accent} style={{ marginTop: Spacing.four }} />
              ) : (
                <EmptyState
                  iconName="time-outline"
                  title="No entries recorded"
                  description="Start the timer or add a manual entry."
                />
              )
            }
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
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
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Project Picker Modal */}
      <Sheet
        visible={showProjectPicker}
        onClose={() => setShowProjectPicker(false)}
        title="Select Project"
        scroll={false}
        maxHeight="80%"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="No project"
          style={styles.modalItem}
          onPress={() => {
            if (mode === 'timer') setSelectedProject(null);
            else setManualProject(null);
            setShowProjectPicker(false);
          }}
        >
          <ThemedText style={{ color: theme.mutedForeground }}>No project</ThemedText>
        </Pressable>
        <FlatList
          data={projects}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const meta = `${item.client_name ? `Client: ${item.client_name} · ` : ''}${item.currency} ${Number(item.hourly_rate).toFixed(2)}/h`;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${meta}`}
                style={styles.modalItem}
                onPress={() => {
                  if (mode === 'timer') setSelectedProject(item);
                  else setManualProject(item);
                  setShowProjectPicker(false);
                }}
              >
                <ThemedText style={{ fontWeight: FontWeight.medium }}>{item.name}</ThemedText>
                <ThemedText style={{ color: theme.mutedForeground, fontSize: FontSize.footnote }}>
                  {meta}
                </ThemedText>
              </Pressable>
            );
          }}
        />
      </Sheet>

      {/* Edit Entry Modal */}
      <Sheet
        visible={!!editingEntry}
        onClose={() => setEditingEntry(null)}
        title="Edit Time Entry"
        maxHeight="80%"
      >
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholder="Task title *"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Task title, required"
          value={editTitle}
          onChangeText={setEditTitle}
          autoCapitalize="sentences"
          returnKeyType="done"
        />

        <TextInput
          style={[styles.input, styles.multiline, { color: theme.text, borderColor: theme.border }]}
          placeholder="Description (optional)"
          placeholderTextColor={theme.mutedForeground}
          accessibilityLabel="Description, optional"
          value={editDesc}
          onChangeText={setEditDesc}
          multiline
          autoCapitalize="sentences"
        />

        {/* Project picker */}
        <ThemedText style={[styles.fieldLabel, { color: theme.mutedForeground }]}>Project:</ThemedText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chipRow}
          accessibilityRole="radiogroup"
        >
          <Chip
            label="No project"
            role="radio"
            outline
            selected={editProjectId === null}
            onPress={() => setEditProjectId(null)}
          />
          {projects.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              role="radio"
              outline
              selected={editProjectId === p.id}
              onPress={() => setEditProjectId(p.id)}
            />
          ))}
        </ScrollView>

        {/* Tags picker */}
        {tags.length > 0 && (
          <View style={{ gap: Spacing.one }}>
            <ThemedText style={[styles.fieldLabel, { color: theme.mutedForeground }]}>Tags:</ThemedText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.chipRow}
            >
              {tags.map((t) => (
                <Chip
                  key={t.id}
                  label={t.name}
                  role="checkbox"
                  tint={t.color}
                  selected={editTagIds.includes(t.id)}
                  onPress={() => toggleTagSelection(t.id, editTagIds, setEditTagIds)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        <BillableToggle checked={editBillable} onToggle={() => setEditBillable((v) => !v)} />

        {editError && (
          <ThemedText
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{ color: theme.error, fontSize: FontSize.small }}
          >
            {editError}
          </ThemedText>
        )}

        <View style={{ flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one }}>
          <View style={{ flex: 1 }}>
            <Button
              label="Delete"
              accessibilityLabel="Delete time entry"
              variant="destructive"
              onPress={() => editingEntry && handleDeleteEntry(editingEntry.id)}
            />
          </View>
          <View style={{ flex: 2 }}>
            <Button
              label="Save Changes"
              onPress={handleUpdateEntry}
              loading={submitting}
            />
          </View>
        </View>
      </Sheet>
    </ThemedView>
  );
}

interface BillableToggleProps {
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

/** "Billable Entry" checkbox. The whole row is the 44pt touch target. */
function BillableToggle({ checked, onToggle, disabled = false }: BillableToggleProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel="Billable entry"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      style={styles.billableRow}
      onPress={onToggle}
    >
      <View
        style={[
          styles.checkbox,
          { borderColor: theme.accent, backgroundColor: checked ? theme.accent : 'transparent' },
        ]}
      >
        {checked && <Ionicons name="checkmark" size={12} color={theme.onAccent} />}
      </View>
      <ThemedText style={{ color: theme.text, fontSize: FontSize.body }}>Billable Entry</ThemedText>
    </Pressable>
  );
}

interface EntryRowProps {
  entry: TimeEntry;
  onPress: (entry: TimeEntry) => void;
}

const EntryRow = memo(function EntryRow({ entry, onPress }: EntryRowProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens the entry editor"
      onPress={() => onPress(entry)}
    >
      <Card style={styles.entryCard}>
        <View style={styles.entryRow}>
          <View style={{ flex: 1, marginRight: Spacing.two }}>
            <ThemedText style={styles.entryTitle} numberOfLines={1}>
              {entry.title}
            </ThemedText>
            {entry.description && (
              <ThemedText style={[styles.entryDesc, { color: theme.mutedForeground }]} numberOfLines={2}>
                {entry.description}
              </ThemedText>
            )}
          </View>

          <View style={{ alignItems: 'flex-end', gap: Spacing.half }}>
            {entry.end_time ? (
              <ThemedText style={[styles.entryDuration, { color: theme.accent }]}>
                {entryDuration(entry)}
              </ThemedText>
            ) : (
              <ElapsedClock
                startIso={entry.start_time}
                style={[styles.entryDuration, { color: theme.accent }]}
                accessibilityLabelPrefix={`${entry.title} running`}
              />
            )}
            <ThemedText
              style={{
                fontSize: FontSize.caption,
                color: entry.is_billable ? theme.success : theme.mutedForeground,
              }}
            >
              {entry.is_billable ? 'Billable' : 'Non-billable'}
            </ThemedText>
          </View>
        </View>

        <View style={styles.entryFooter}>
          <ThemedText style={[styles.entryMeta, { color: theme.mutedForeground }]}>
            {entry.project?.name ?? 'No project'} · {entry.entry_date} ({formatTime(entry.start_time)}
            {entry.end_time ? ` - ${formatTime(entry.end_time)}` : ' · running'})
          </ThemedText>

          {/* Tags Chips */}
          {entry.tags && entry.tags.length > 0 && (
            <View style={styles.entryTags}>
              {entry.tags.map((t) => (
                <View key={t.id} style={[styles.tagBadge, { backgroundColor: t.color + '22', borderColor: t.color }]}>
                  <ThemedText style={[styles.tagBadgeLabel, { color: t.color }]}>{t.name}</ThemedText>
                </View>
              ))}
            </View>
          )}
        </View>
      </Card>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1 },
  scroll: { padding: Spacing.four, gap: Spacing.three, paddingBottom: ScreenBottomPadding },
  listHeader: { gap: Spacing.three },
  header: { fontSize: FontSize.title1, marginBottom: Spacing.one },
  modeContainer: { flexDirection: 'row', gap: Spacing.two, marginBottom: Spacing.one },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.one + Spacing.half,
    minHeight: MinTouchTarget,
    paddingVertical: Spacing.two,
    borderRadius: Radius.md,
    alignItems: 'center',
  },
  clockCard: { alignItems: 'stretch', gap: Spacing.two },
  // Hairline weights (<= 300) lose the top and bottom strokes of digits on Android at this size.
  clock: { fontSize: 48, lineHeight: 56, fontWeight: FontWeight.medium, fontVariant: ['tabular-nums'], letterSpacing: 1, textAlign: 'center', marginVertical: Spacing.three },
  input: {
    minHeight: MinTouchTarget,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: FontSize.body,
    marginBottom: Spacing.two,
  },
  multiline: { height: 60, textAlignVertical: 'top' },
  pickerButton: { justifyContent: 'center' },
  fieldLabel: { fontSize: FontSize.footnote },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: Spacing.two },
  chipRow: { gap: 6, paddingVertical: Spacing.one },
  // The row is the touch target: 44pt tall, with the 18pt box inside.
  billableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    alignSelf: 'flex-start',
    minHeight: MinTouchTarget,
    paddingRight: Spacing.two,
    marginBottom: Spacing.two + Spacing.half,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: Radius.xs,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { textTransform: 'uppercase', fontSize: FontSize.caption, letterSpacing: 0.5, marginTop: Spacing.two },
  entryCard: { gap: Spacing.one, marginBottom: Spacing.half },
  entryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  entryTitle: { fontWeight: FontWeight.semibold, fontSize: FontSize.callout },
  entryDesc: { fontSize: FontSize.small, marginTop: Spacing.half },
  entryDuration: { fontWeight: FontWeight.bold, fontVariant: ['tabular-nums'], fontSize: FontSize.bodyLarge },
  entryFooter: { marginTop: Spacing.one },
  entryMeta: { fontSize: FontSize.footnote },
  entryTags: { flexDirection: 'row', gap: Spacing.one, flexWrap: 'wrap', marginTop: Spacing.one },
  tagBadge: { paddingVertical: Spacing.half, paddingHorizontal: 6, borderRadius: Radius.xs, borderWidth: 1 },
  tagBadgeLabel: { fontSize: FontSize.micro, fontWeight: FontWeight.semibold },
  modalItem: {
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.md,
    gap: Spacing.half,
  },
});
