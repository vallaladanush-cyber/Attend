import { useState } from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  View,
  Text,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@/store/auth';
import { useAttendanceAgenda, useMySections, type AgendaItem } from '@/lib/queries';
import { api } from '@/lib/api';
import { ENDPOINTS } from '@attend/shared';
import { GlassCard, GlassButton, IconBadge } from '@/components/ui';
import { useThemeColors, colors as staticColors, spacing, typography, shadows } from '@/theme';

type MySectionItem = { id: string; name: string };
type MySectionsSubject = { subject_id: string; subject_name: string; sections: MySectionItem[] };

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatDisplayDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function AttendanceScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const { user } = useAuthStore();
  const [classDate, setClassDate] = useState(localToday);
  const [creating, setCreating] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [extraSubject, setExtraSubject] = useState<string | null>(null);
  const [extraSection, setExtraSection] = useState<string | null>(null);
  const [extraStart, setExtraStart] = useState('09:00');
  const [extraEnd, setExtraEnd] = useState('10:00');

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isTeacherOrDeptAdmin = user?.role === 'TEACHER' || user?.role === 'DEPARTMENT_ADMIN';
  const { data: mySectionsData = [], isLoading: mySectionsLoading } = useMySections();
  const mySections = mySectionsData as MySectionsSubject[];
  const { data: agenda, isLoading: agendaLoading, isError: agendaError, refetch } = useAttendanceAgenda(
    user?.role === 'TEACHER' ? classDate : null
  );

  const extraSubjectData = mySections.find((s) => s.subject_id === extraSubject);

  const openSession = (item: AgendaItem, classId: string) => {
    router.push({
      pathname: '/(tabs)/attendance-camera',
      params: {
        class_id: classId,
        class_name: item.name,
        class_date: classDate,
        subject_id: item.subject_id,
        subject_name: item.subject_name ?? '',
        section_id: item.section_id ?? '',
        section_name: item.section_name ?? '',
      },
    });
  };

  const startOrResume = async (item: AgendaItem) => {
    if (item.class_id) {
      openSession(item, item.class_id);
      return;
    }
    setCreating(true);
    try {
      const { data } = await api.post(ENDPOINTS.ATTENDANCE_CLASSES, {
        class_date: classDate,
        subject_id: item.subject_id,
        section_id: item.section_id,
        timetable_slot_id: item.timetable_slot_id,
        start_time: item.start_time,
        end_time: item.end_time,
      });
      await refetch();
      openSession(item, data.id);
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: unknown } }; message?: string };
      const detail = ax?.response?.data?.detail;
      Alert.alert('Could not start class', typeof detail === 'string' ? detail : ax?.message || 'Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleExtraClass = async () => {
    if (!extraSubject || !extraSection) return;
    setCreating(true);
    try {
      const { data } = await api.post(ENDPOINTS.ATTENDANCE_CLASSES, {
        subject_id: extraSubject,
        section_id: extraSection,
        class_date: classDate,
        start_time: extraStart,
        end_time: extraEnd,
      });
      setExtraOpen(false);
      await refetch();
      const subject = mySections.find((s) => s.subject_id === extraSubject);
      const section = extraSubjectData?.sections.find((s) => s.id === extraSection);
      openSession(
        {
          class_id: data.id,
          subject_id: extraSubject,
          subject_name: subject?.subject_name,
          section_id: extraSection,
          section_name: section?.name,
          start_time: extraStart,
          end_time: extraEnd,
          name: data.name || `${extraStart}–${extraEnd}`,
        },
        data.id
      );
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: unknown } }; message?: string };
      const detail = ax?.response?.data?.detail;
      Alert.alert('Could not create class', typeof detail === 'string' ? detail : ax?.message || 'Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleTestRecognition = () => {
    router.push({
      pathname: '/(tabs)/attendance-camera',
      params: { test_mode: 'true' },
    });
  };

  if (
    user?.role !== 'TEACHER' &&
    user?.role !== 'DEPARTMENT_ADMIN' &&
    user?.role !== 'SUPER_ADMIN'
  ) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <GlassCard>
          <Text style={[styles.restrictedText, { color: colors.textSecondary }]}>
            Teachers can take attendance.
          </Text>
        </GlassCard>
      </View>
    );
  }

  if (mySectionsLoading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading...</Text>
      </View>
    );
  }

  if (mySections.length === 0 && isTeacherOrDeptAdmin && user?.role === 'TEACHER') {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Attendance</Text>
          <GlassCard variant="solid">
            <View style={styles.emptyStateContent}>
              <Ionicons name="people-outline" size={48} color={colors.textMuted} />
              <Text style={[styles.emptyStateTitle, { color: colors.textPrimary }]}>No sections assigned</Text>
              <Text style={[styles.emptyStateText, { color: colors.textSecondary }]}>
                You can only take attendance for sections you are assigned to. Contact your department admin.
              </Text>
            </View>
          </GlassCard>
        </ScrollView>
      </View>
    );
  }

  const scheduled = agenda?.scheduled ?? [];
  const extra = agenda?.extra ?? [];

  const renderItem = (item: AgendaItem) => {
    const started = !!item.class_id;
    return (
      <View key={`${item.timetable_slot_id || item.class_id}`} style={styles.agendaRow}>
        <View style={styles.subjectInfo}>
          <IconBadge variant="primary" size="md">
            <Ionicons name="time-outline" size={20} color={colors.primary} />
          </IconBadge>
          <View style={{ flex: 1 }}>
            <Text style={[styles.subjectName, { color: colors.textPrimary }]}>{item.name}</Text>
            <Text style={[styles.classMeta, { color: colors.textMuted }]}>
              {item.subject_name}
              {item.section_name ? `  Section ${item.section_name}` : ''}
              {started ? `  · ${item.present_count ?? 0} present` : ''}
            </Text>
          </View>
        </View>
        <GlassButton
          variant={started ? 'secondary' : 'primary'}
          size="sm"
          onPress={() => startOrResume(item)}
          disabled={creating}
        >
          {started ? 'Resume' : 'Take'}
        </GlassButton>
      </View>
    );
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.title, { color: colors.textPrimary }]}>Attendance</Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        {isSuperAdmin ? 'Test recognition' : 'Your classes for this day'}
      </Text>

      {isSuperAdmin && (
        <TouchableOpacity style={[styles.testCard, shadows.glow]} onPress={handleTestRecognition} activeOpacity={0.8}>
          <IconBadge variant="success" size="lg" style={styles.testIcon}>
            <Ionicons name="scan" size={24} color={colors.success} />
          </IconBadge>
          <View style={styles.testTextContainer}>
            <Text style={[styles.testTitle, { color: colors.success }]}>Test Recognition</Text>
            <Text style={[styles.testHint, { color: colors.textSecondary }]}>
              Capture photo or live stream to test face recognition
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.success} />
        </TouchableOpacity>
      )}

      {user?.role === 'TEACHER' && (
        <>
          <GlassCard variant="solid" style={styles.dateCard}>
            <View style={styles.dateRow}>
              <TouchableOpacity onPress={() => setClassDate((d) => shiftIsoDate(d, -1))} style={styles.dateArrow}>
                <Ionicons name="chevron-back" size={22} color={colors.primary} />
              </TouchableOpacity>
              <View style={styles.dateCenter}>
                <Text style={[styles.dateValue, { color: colors.textPrimary }]}>{formatDisplayDate(classDate)}</Text>
                {classDate !== localToday() && (
                  <TouchableOpacity onPress={() => setClassDate(localToday())}>
                    <Text style={[styles.todayLink, { color: colors.primary }]}>Jump to today</Text>
                  </TouchableOpacity>
                )}
              </View>
              <TouchableOpacity onPress={() => setClassDate((d) => shiftIsoDate(d, 1))} style={styles.dateArrow}>
                <Ionicons name="chevron-forward" size={22} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </GlassCard>

          {agendaLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginBottom: spacing.lg }} />
          ) : agendaError ? (
            <GlassCard variant="solid" style={styles.noSectionsCard}>
              <Text style={[styles.noSectionsText, { color: colors.textSecondary }]}>
                Could not load today&apos;s classes. Pull back and try again.
              </Text>
            </GlassCard>
          ) : (
            <>
              <Text style={[styles.stepLabel, { color: colors.textMuted }]}>SCHEDULED</Text>
              {scheduled.length === 0 ? (
                <GlassCard variant="solid" style={styles.noSectionsCard}>
                  <Text style={[styles.noSectionsText, { color: colors.textSecondary }]}>
                    No classes on this day. If this should be on the timetable, ask your department admin to
                    finalize it.
                  </Text>
                </GlassCard>
              ) : (
                <GlassCard style={styles.subjectsCard} variant="solid">
                  {scheduled.map((item, index) => (
                    <View
                      key={item.timetable_slot_id || item.class_id || index}
                      style={index < scheduled.length - 1 ? styles.subjectItemBorder : undefined}
                    >
                      {renderItem(item)}
                    </View>
                  ))}
                </GlassCard>
              )}

              {extra.length > 0 && (
                <>
                  <Text style={[styles.stepLabel, { color: colors.textMuted }]}>EXTRA CLASSES</Text>
                  <GlassCard style={styles.subjectsCard} variant="solid">
                    {extra.map((item, index) => (
                      <View
                        key={item.class_id || index}
                        style={index < extra.length - 1 ? styles.subjectItemBorder : undefined}
                      >
                        {renderItem(item)}
                      </View>
                    ))}
                  </GlassCard>
                </>
              )}
            </>
          )}

          <GlassButton
            variant="secondary"
            size="lg"
            onPress={() => {
              setExtraSubject(mySections[0]?.subject_id ?? null);
              setExtraSection(mySections[0]?.sections[0]?.id ?? null);
              setExtraOpen(true);
            }}
            style={styles.cameraButton}
            leftIcon={<Ionicons name="add-circle" size={20} color={colors.primary} />}
          >
            Add extra class
          </GlassButton>
        </>
      )}

      <Modal visible={extraOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Extra class</Text>
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Subject</Text>
            {mySections.map((s) => (
              <TouchableOpacity
                key={s.subject_id}
                style={[
                  styles.pick,
                  { borderColor: extraSubject === s.subject_id ? colors.primary : colors.border },
                ]}
                onPress={() => {
                  setExtraSubject(s.subject_id);
                  setExtraSection(s.sections[0]?.id ?? null);
                }}
              >
                <Text style={{ color: colors.textPrimary }}>{s.subject_name}</Text>
              </TouchableOpacity>
            ))}
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Section</Text>
            {(extraSubjectData?.sections || []).map((s) => (
              <TouchableOpacity
                key={s.id}
                style={[styles.pick, { borderColor: extraSection === s.id ? colors.primary : colors.border }]}
                onPress={() => setExtraSection(s.id)}
              >
                <Text style={{ color: colors.textPrimary }}>Section {s.name}</Text>
              </TouchableOpacity>
            ))}
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Start (HH:MM)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.background, color: colors.textPrimary, borderColor: colors.border }]}
              value={extraStart}
              onChangeText={setExtraStart}
              placeholder="09:00"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>End (HH:MM)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.background, color: colors.textPrimary, borderColor: colors.border }]}
              value={extraEnd}
              onChangeText={setExtraEnd}
              placeholder="10:00"
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.modalActions}>
              <GlassButton variant="ghost" size="sm" onPress={() => setExtraOpen(false)}>
                Cancel
              </GlassButton>
              <GlassButton
                variant="primary"
                size="sm"
                onPress={handleExtraClass}
                loading={creating}
                disabled={!extraSubject || !extraSection}
              >
                Start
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
  centered: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  title: { ...typography.h1, marginBottom: spacing.sm },
  subtitle: { ...typography.body, color: staticColors.textMuted, marginBottom: spacing.xl },
  restrictedText: { ...typography.body, textAlign: 'center' },
  emptyStateContent: { alignItems: 'center', padding: spacing.xl },
  emptyStateTitle: { ...typography.h3, marginTop: spacing.md, marginBottom: spacing.sm, textAlign: 'center' },
  emptyStateText: { ...typography.body, textAlign: 'center' },
  testCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(74, 222, 128, 0.1)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.3)',
    padding: spacing.lg,
    marginBottom: spacing.xl,
  },
  testIcon: { marginRight: spacing.md },
  testTextContainer: { flex: 1 },
  testTitle: { ...typography.body, color: staticColors.success, fontWeight: '700' },
  testHint: { ...typography.caption, marginTop: 2 },
  subjectsCard: { padding: 0, marginBottom: spacing.lg },
  subjectItemBorder: { borderBottomWidth: 1, borderBottomColor: staticColors.border },
  subjectInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1, paddingRight: spacing.sm },
  subjectName: { ...typography.body, fontWeight: '600' },
  stepLabel: { ...typography.caption, letterSpacing: 1, marginBottom: spacing.md, marginTop: spacing.sm },
  loadingText: { ...typography.body, textAlign: 'center', padding: spacing.lg },
  noSectionsCard: { marginBottom: spacing.lg },
  noSectionsText: { ...typography.caption, flex: 1 },
  cameraButton: { marginTop: spacing.md },
  dateCard: { marginBottom: spacing.lg },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateArrow: { padding: spacing.sm },
  dateCenter: { alignItems: 'center', flex: 1 },
  dateValue: { ...typography.h3, textAlign: 'center' },
  todayLink: { ...typography.caption, marginTop: spacing.xs },
  classMeta: { ...typography.caption, marginTop: 2 },
  agendaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    gap: spacing.sm,
  },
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
  pick: { borderWidth: 1, borderRadius: 10, padding: spacing.md, marginBottom: spacing.sm },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.lg },
});
