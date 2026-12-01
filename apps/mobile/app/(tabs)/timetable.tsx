import { StyleSheet, ScrollView, View, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@/store/auth';
import { useSubjects } from '@/lib/queries';
import { GlassCard, IconBadge } from '@/components/ui';
import { useThemeColors, spacing, typography } from '@/theme';

export default function TimetableSubjectsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const { user } = useAuthStore();

  const isDeptAdmin = user?.role === 'DEPARTMENT_ADMIN';
  const departmentId = user?.department_id ?? null;
  const { data: subjects = [] } = useSubjects(departmentId, false);

  if (!isDeptAdmin) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <GlassCard>
          <Text style={[styles.restrictedText, { color: colors.textSecondary }]}>
            Only department admins can finalize a timetable.
          </Text>
        </GlassCard>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.title, { color: colors.textPrimary }]}>Timetable</Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        Set weekly class times, then finalize so assigned teachers can take attendance
      </Text>

      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>SELECT SUBJECT</Text>
      <GlassCard style={styles.listCard} variant="solid">
        {(subjects as { id: string; name: string; timetable_published_at?: string | null }[]).map(
          (subject, index, arr) => (
            <TouchableOpacity
              key={subject.id}
              style={[
                styles.listItem,
                { borderBottomColor: colors.border },
                index === arr.length - 1 && styles.lastItem,
              ]}
              onPress={() =>
                router.push({
                  pathname: '/(tabs)/timetable-detail',
                  params: { subjectId: subject.id, subjectName: subject.name },
                })
              }
              activeOpacity={0.7}
            >
              <IconBadge variant="secondary" size="md">
                <Ionicons name="calendar-outline" size={20} color={colors.textMuted} />
              </IconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.listItemText, { color: colors.textPrimary }]}>{subject.name}</Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {subject.timetable_published_at ? 'Finalized' : 'Draft'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          )
        )}
        {(subjects as unknown[]).length === 0 && (
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>No subjects found</Text>
        )}
      </GlassCard>

      <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={20} color={colors.primary} />
        <Text style={[styles.backLinkText, { color: colors.primary }]}>Back to Dashboard</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  title: { ...typography.h1, marginBottom: spacing.sm },
  subtitle: { ...typography.body, marginBottom: spacing.xl },
  restrictedText: { ...typography.body, textAlign: 'center' },
  sectionLabel: {
    ...typography.caption,
    letterSpacing: 1,
    marginBottom: spacing.md,
    marginTop: spacing.lg,
  },
  listCard: { padding: 0 },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    borderBottomWidth: 1,
    gap: spacing.md,
  },
  lastItem: { borderBottomWidth: 0 },
  listItemText: { ...typography.body },
  meta: { ...typography.caption, marginTop: 2 },
  emptyText: { ...typography.body, textAlign: 'center', padding: spacing.xl },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xxl,
    gap: spacing.sm,
  },
  backLinkText: { ...typography.body, fontWeight: '500' },
});
