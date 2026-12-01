import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/auth';
import {
  useStats,
  useUsers,
  useDepartments,
  useStudents,
  usePendingUsers,
  usePendingStudentApprovals,
} from '../lib/queries';

function formatRole(role?: string) {
  if (!role) return '—';
  return role.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function greetingName(user: { name?: string | null; email?: string } | null) {
  const name = user?.name?.trim();
  if (name) return name.split(' ')[0];
  const email = user?.email ?? '';
  return email.split('@')[0] || 'there';
}

export default function Dashboard() {
  const { user } = useAuthStore();
  const role = user?.role;
  const collegeId = user?.college_id ?? null;
  const isPlatform = role === 'PLATFORM_ADMIN';
  const isSuper = role === 'SUPER_ADMIN';
  const isDept = role === 'DEPARTMENT_ADMIN';
  const isTeacher = role === 'TEACHER';

  const { data: stats, isLoading: statsLoading } = useStats(null, isPlatform);
  const { data: users = [] } = useUsers(isSuper || isDept ? collegeId : null);
  const { data: departments = [] } = useDepartments(isSuper ? collegeId : null);
  const { data: students = [] } = useStudents(isSuper ? collegeId : null, null, isSuper, false);
  const { data: pendingUsers = [] } = usePendingUsers(isPlatform || isSuper);
  const { data: pendingStudents = [] } = usePendingStudentApprovals(isSuper);

  const pending = pendingUsers.length + pendingStudents.length;

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div>
          <p style={styles.kicker}>Overview</p>
          <h1 style={styles.title}>Hello, {greetingName(user)}</h1>
          <p style={styles.subtitle}>{user?.college_name || 'Attend administration'}</p>
        </div>
        <span style={styles.roleChip}>{formatRole(role)}</span>
      </header>

      {isPlatform && (
        statsLoading ? (
          <p style={styles.muted}>Loading stats…</p>
        ) : (
          <div style={styles.statsGrid}>
            <Stat to="/colleges" label="Colleges" value={stats?.colleges ?? 0} />
            <Stat to="/approvals" label="Pending approvals" value={pendingUsers.length} />
            <Stat label="Users" value={stats?.users ?? 0} />
            <Stat label="Students" value={stats?.students ?? 0} />
            <Stat label="Attendance records" value={stats?.attendance_records ?? 0} />
          </div>
        )
      )}

      {isSuper && collegeId && (
        <div style={styles.statsGrid}>
          <Stat to="/approvals" label="Pending approvals" value={pending} />
          <Stat to={`/colleges/${collegeId}/users`} label="Users" value={users.length} />
          <Stat to={`/colleges/${collegeId}/departments`} label="Departments" value={departments.length} />
          <Stat to={`/colleges/${collegeId}/students`} label="Students" value={students.length} />
        </div>
      )}

      {isDept && collegeId && (
        <div style={styles.statsGrid}>
          <Stat to={`/colleges/${collegeId}/users`} label="Teachers" value={users.length} />
        </div>
      )}

      {isTeacher && (
        <p style={styles.teacherNote}>
          Teachers take attendance and view reports in the mobile app. This desktop console is for college administration.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, to }: { label: string; value: number; to?: string }) {
  const inner = (
    <>
      <span style={styles.statValue}>{value}</span>
      <span style={styles.statLabel}>{label}</span>
    </>
  );
  if (to) {
    return (
      <Link to={to} className="dash-card" style={{ ...styles.statCard, ...styles.statLink }}>
        {inner}
      </Link>
    );
  }
  return <div style={styles.statCard}>{inner}</div>;
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: 28,
    width: '100%',
    minHeight: '100%',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
  },
  kicker: {
    margin: 0,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: '#8a8a8a',
    fontWeight: 600,
  },
  title: {
    margin: '6px 0 4px',
    fontSize: 32,
    fontWeight: 650,
    letterSpacing: -0.5,
  },
  subtitle: {
    margin: 0,
    fontSize: 14,
    color: '#9a9a9a',
  },
  roleChip: {
    flexShrink: 0,
    padding: '6px 10px',
    borderRadius: 999,
    border: '1px solid #3a3a3a',
    background: '#161616',
    fontSize: 12,
    color: '#c8c8c8',
    fontWeight: 600,
  },
  muted: { margin: 0, color: '#888' },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: 16,
    flex: 1,
    alignContent: 'start',
  },
  statCard: {
    background: '#161616',
    border: '1px solid #333',
    borderRadius: 12,
    padding: '28px 24px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 140,
  },
  statLink: {
    textDecoration: 'none',
    color: 'inherit',
  },
  statValue: { fontSize: 40, fontWeight: 650, color: '#fff', letterSpacing: -1 },
  statLabel: { fontSize: 14, color: '#8a8a8a' },
  teacherNote: { margin: 0, color: '#9a9a9a', maxWidth: 520, lineHeight: 1.5 },
};
