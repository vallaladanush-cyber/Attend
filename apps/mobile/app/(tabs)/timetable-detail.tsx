import { useMemo, useState } from 'react';
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  useAddTimetableSlot,
  useDeleteTimetableSlot,
  usePublishTimetable,
  useSubjectTimetable,
} from '@/lib/queries';
import { GlassCard, GlassButton, IconBadge } from '@/components/ui';
import { useThemeColors, spacing, typography } from '@/theme';

const WEEKDAYS = [
  { id: 0, label: 'Monday' },
  { id: 1, label: 'Tuesday' },
  { id: 2, label: 'Wednesday' },
  { id: 3, label: 'Thursday' },
  { id: 4, label: 'Friday' },
  { id: 5, label: 'Saturday' },
  { id: 6, label: 'Sunday' },
];

type SectionRow = { id: string; name: string; teachers: { id: string; name: string }[] };
type SlotRow = {
  id: string;
  section_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
};

export default function TimetableDetailScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const raw = useLocalSearchParams<{ subjectId?: string; subjectName?: string }>();
  const subjectId = Array.isArray(raw.subjectId) ? raw.subjectId[0] : raw.subjectId;
  const subjectName = Array.isArray(raw.subjectName) ? raw.subjectName[0] : raw.subjectName ?? 'Subject';

  const { data, isLoading } = useSubjectTimetable(subjectId ?? null);
  const addSlot = useAddTimetableSlot();
  const deleteSlot = useDeleteTimetableSlot();
  const publish = usePublishTimetable();

  const [modalDay, setModalDay] = useState<number | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');

  const sections = (data?.sections || []) as SectionRow[];
  const slots = (data?.slots || []) as SlotRow[];
  const published = !!data?.published;
  const sectionsById = useMemo(() => {
    const map: Record<string, SectionRow> = {};
    sections.forEach((s) => {
      map[s.id] = s;
    });
    return map;
  }, [sections]);

  const openAdd = (weekday: number) => {
    setModalDay(weekday);
    setSectionId(sections.find((s) => s.teachers.length > 0)?.id ?? sections[0]?.id ?? null);
    setStartTime('09:00');
    setEndTime('10:00');
  };

  const handleAdd = async () => {
    if (!subjectId || modalDay === null || !sectionId) return;
    const section = sectionsById[sectionId];
    if (!section?.teachers?.length) {
      Alert.alert('Assign a teacher', 'Assign a teacher to this section in Manage Sections first.');
      return;
    }
    try {
      await addSlot.mutateAsync({
        subjectId,
        section_id: sectionId,
        weekday: modalDay,
        start_time: startTime,
        end_time: endTime,
      });
      setModalDay(null);
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      Alert.alert('Could not add class', ax?.response?.data?.detail || 'Check the times and try again.');
    }
  };

  const handleDelete = (slot: SlotRow) => {
    if (!subjectId) return;
    Alert.alert('Remove class time', `${slot.start_time}–${slot.end_time} will be removed from the grid.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteSlot.mutateAsync({ subjectId, slotId: slot.id });
          } catch (e: unknown) {
            const ax = e as { response?: { data?: { detail?: string } } };
            Alert.alert('Error', ax?.response?.data?.detail || 'Could not remove slot');
          }
        },
      },
    ]);
  };

  const handlePublish = async () => {
    if (!subjectId) return;
    try {
      await publish.mutateAsync(subjectId);
      Alert.alert('Timetable finalized', 'Assigned teachers can now see these class times.');
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      Alert.alert('Could not finalize', ax?.response?.data?.detail || 'Add at least one class time.');
    }
  };

  if (!subjectId) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Subject not found</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={20} color={colors.primary} />
        <Text style={[styles.backBtnText, { color: colors.primary }]}>Timetable</Text>
      </TouchableOpacity>

      <Text style={[styles.title, { color: colors.textPrimary }]}>{subjectName}</Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        {published
          ? 'Finalized. Teachers see this schedule. You can still edit, then finalize again.'
          : 'Draft. Teachers will not see these times until you finalize.'}
      </Text>

      <View style={styles.statusRow}>
        <Text style={[styles.status, { color: published ? colors.success : colors.textMuted }]}>
          {published ? 'Finalized' : 'Draft'}
        </Text>
        <GlassButton variant="primary" size="md" onPress={handlePublish} loading={publish.isPending}>
          Finalize timetable
        </GlassButton>
      </View>

      {isLoading ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        WEEKDAYS.map((day) => {
          const daySlots = slots
            .filter((s) => s.weekday === day.id)
            .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
          if (day.id === 6 && daySlots.length === 0) {
            return (
              <TouchableOpacity key={day.id} onPress={() => openAdd(day.id)} style={styles.sundayLink}>
                <Text style={[styles.sundayText, { color: colors.primary }]}>Add Sunday class</Text>
              </TouchableOpacity>
            );
          }
          return (
            <View key={day.id} style={styles.dayBlock}>
              <View style={styles.dayHeader}>
                <Text style={[styles.dayLabel, { color: colors.textMuted }]}>{day.label.toUpperCase()}</Text>
                <TouchableOpacity onPress={() => openAdd(day.id)}>
                  <Ionicons name="add-circle" size={26} color={colors.primary} />
                </TouchableOpacity>
              </View>
              <GlassCard style={styles.listCard} variant="solid">
                {daySlots.length === 0 ? (
                  <Text style={[styles.emptyDay, { color: colors.textMuted }]}>No classes</Text>
                ) : (
                  daySlots.map((slot, index) => {
                    const section = sectionsById[slot.section_id];
                    const teachers = (section?.teachers || []).map((t) => t.name).join(', ');
                    return (
                      <View
                        key={slot.id}
                        style={[
                          styles.slotRow,
                          { borderBottomColor: colors.border },
                          index === daySlots.length - 1 && styles.lastItem,
                        ]}
                      >
                        <IconBadge variant="primary" size="md">
                          <Text style={[styles.sectionIcon, { color: colors.primary }]}>
                            {section?.name || '—'}
                          </Text>
                        </IconBadge>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.slotTime, { color: colors.textPrimary }]}>
                            {slot.start_time}–{slot.end_time}
                            {section?.name ? `  Section ${section.name}` : ''}
                          </Text>
                          <Text style={[styles.teachers, { color: colors.textMuted }]} numberOfLines={1}>
                            {teachers || 'No teacher assigned'}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => handleDelete(slot)}>
                          <Ionicons name="trash-outline" size={20} color={colors.error} />
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}
              </GlassCard>
            </View>
          );
        })
      )}

      <Modal visible={modalDay !== null} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              Add {modalDay !== null ? WEEKDAYS[modalDay].label : ''} class
            </Text>
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Section</Text>
            {sections.map((s) => {
              const assigned = s.teachers.length > 0;
              const active = sectionId === s.id;
              return (
                <TouchableOpacity
                  key={s.id}
                  style={[
                    styles.sectionPick,
                    { borderColor: active ? colors.primary : colors.border },
                    !assigned && { opacity: 0.5 },
                  ]}
                  disabled={!assigned}
                  onPress={() => setSectionId(s.id)}
                >
                  <Text style={{ color: colors.textPrimary }}>Section {s.name}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {assigned ? s.teachers.map((t) => t.name).join(', ') : 'Assign a teacher first'}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {sections.length === 0 && (
              <Text style={{ color: colors.textMuted, marginBottom: spacing.md }}>
                Create a section and assign a teacher first.
              </Text>
            )}
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Start (HH:MM)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.background, color: colors.textPrimary, borderColor: colors.border }]}
              value={startTime}
              onChangeText={setStartTime}
              placeholder="09:00"
              placeholderTextColor={colors.textMuted}
              keyboardType="numbers-and-punctuation"
            />
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>End (HH:MM)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.background, color: colors.textPrimary, borderColor: colors.border }]}
              value={endTime}
              onChangeText={setEndTime}
              placeholder="10:00"
              placeholderTextColor={colors.textMuted}
              keyboardType="numbers-and-punctuation"
            />
            <View style={styles.modalActions}>
              <GlassButton variant="ghost" size="sm" onPress={() => setModalDay(null)}>
                Cancel
              </GlassButton>
              <GlassButton
                variant="primary"
                size="sm"
                onPress={handleAdd}
                loading={addSlot.isPending}
                disabled={!sectionId}
              >
                Add
              </GlassButton>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  backBtnText: { ...typography.body, fontWeight: '500' },
  title: { ...typography.h1, marginBottom: spacing.sm },
  subtitle: { ...typography.body, marginBottom: spacing.lg },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
    gap: spacing.md,
  },
  status: { ...typography.caption, letterSpacing: 1, fontWeight: '700' },
  dayBlock: { marginBottom: spacing.lg },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  dayLabel: { ...typography.caption, letterSpacing: 1 },
  listCard: { padding: 0 },
  emptyDay: { ...typography.caption, padding: spacing.lg },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderBottomWidth: 1,
  },
  lastItem: { borderBottomWidth: 0 },
  sectionIcon: { fontWeight: '700', fontSize: 14 },
  slotTime: { ...typography.body, fontWeight: '600' },
  teachers: { ...typography.caption, marginTop: 2 },
  sundayLink: { alignItems: 'center', paddingVertical: spacing.md },
  sundayText: { ...typography.body, fontWeight: '500' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalContent: { borderRadius: 16, padding: spacing.lg },
  modalTitle: { ...typography.h3, marginBottom: spacing.md },
  fieldLabel: { ...typography.caption, marginBottom: spacing.xs, marginTop: spacing.sm },
  input: { borderWidth: 1, borderRadius: 10, padding: spacing.md, ...typography.body },
  sectionPick: { borderWidth: 1, borderRadius: 10, padding: spacing.md, marginBottom: spacing.sm },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.lg },
});
