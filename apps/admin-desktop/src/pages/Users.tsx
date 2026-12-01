import { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useUsers, useDeleteUser, useApproveUser, useDepartments } from '../lib/queries';
import { useAuthStore } from '../store/auth';
import { api } from '../lib/api';
import { ENDPOINTS } from '@attend/shared';
import { ActionBtn, ActionRow } from '../components/TableActions';

type StaffUser = {
  id: string;
  email: string;
  role: string;
  name?: string;
  contact_number?: string;
  email_verified?: boolean;
  department_id?: string | null;
  department_name?: string | null;
};

const ROLE_TABS: { role: string; title: string; showDepartment: boolean }[] = [
  { role: 'SUPER_ADMIN', title: 'Super Admins', showDepartment: false },
  { role: 'DEPARTMENT_ADMIN', title: 'Department Admins', showDepartment: true },
  { role: 'TEACHER', title: 'Teachers', showDepartment: false },
];

function formatRole(role: string) {
  return role.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function TabBar({
  items,
  value,
  onChange,
  nested = false,
}: {
  items: { id: string; label: string; count: number }[];
  value: string;
  onChange: (id: string) => void;
  nested?: boolean;
}) {
  return (
    <div role="tablist" style={nested ? styles.subNav : styles.nav}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            style={{
              ...(nested ? styles.subTab : styles.tab),
              ...(active ? (nested ? styles.subTabActive : styles.tabActive) : {}),
            }}
          >
            {item.label}
            <span style={active ? styles.tabCountActive : styles.tabCount}>{item.count}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Users() {
  const { collegeId } = useParams();
  const { user } = useAuthStore();
  const { data: users = [], isLoading } = useUsers(collegeId ?? null);
  const { data: departments = [] } = useDepartments(collegeId ?? null);

  const departmentLabel = (u: StaffUser) =>
    u.department_name
    || departments.find((d: { id: string; name: string }) => d.id === u.department_id)?.name
    || 'Unassigned';
  const deleteUser = useDeleteUser(collegeId ?? null);
  const approveUser = useApproveUser(collegeId ?? null);
  const canCreateUser = user?.role === 'SUPER_ADMIN' || user?.role === 'DEPARTMENT_ADMIN';
  const groupByRole = user?.role === 'SUPER_ADMIN';
  const canApproveRole = (targetRole: string) => {
    if (user?.role === 'PLATFORM_ADMIN') return targetRole === 'SUPER_ADMIN';
    if (user?.role === 'SUPER_ADMIN') return targetRole === 'DEPARTMENT_ADMIN';
    return false;
  };

  const [roleTab, setRoleTab] = useState('DEPARTMENT_ADMIN');
  const [deptTab, setDeptTab] = useState<string>('');
  const [confirmUser, setConfirmUser] = useState<{ email: string } | null>(null);
  const [approveUserState, setApproveUserState] = useState<{ id: string; email: string; role: string } | null>(null);
  const [deleteUserState, setDeleteUserState] = useState<{ id: string; email: string; role: string } | null>(null);
  const [sending, setSending] = useState(false);

  const canDelete = (targetRole: string) => {
    if (user?.role === 'PLATFORM_ADMIN') return targetRole === 'SUPER_ADMIN';
    if (user?.role === 'SUPER_ADMIN') return targetRole === 'DEPARTMENT_ADMIN';
    if (user?.role === 'DEPARTMENT_ADMIN') return targetRole === 'TEACHER';
    return false;
  };

  const handleResendClick = (u: { email: string }) => setConfirmUser({ email: u.email });
  const handleConfirmCancel = () => setConfirmUser(null);

  const handleConfirmSend = async () => {
    if (!confirmUser) return;
    setSending(true);
    try {
      const { data } = await api.post(ENDPOINTS.RESEND_VERIFICATION, { email: confirmUser.email });
      alert(data?.message ?? 'Verification email sent.');
      setConfirmUser(null);
    } catch (e: any) {
      alert(e?.response?.data?.detail ?? 'Failed to send verification email.');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteClick = (u: { id: string; email: string; role: string }) => setDeleteUserState(u);
  const handleDeleteCancel = () => setDeleteUserState(null);

  const handleDeleteConfirm = async () => {
    if (!deleteUserState) return;
    try {
      await deleteUser.mutateAsync(deleteUserState.id);
      alert('User deleted.');
      setDeleteUserState(null);
    } catch (e: any) {
      alert(e?.response?.data?.detail ?? 'Failed to delete user.');
    }
  };

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const group of ROLE_TABS) {
      counts[group.role] = users.filter((u: StaffUser) => u.role === group.role).length;
    }
    return counts;
  }, [users]);

  const teachers = useMemo(
    () => users.filter((u: StaffUser) => u.role === 'TEACHER'),
    [users]
  );

  const deptTabs = useMemo(() => {
    const tabs = [...departments]
      .map((d: { id: string; name: string }) => ({
        id: d.id,
        label: d.name,
        count: teachers.filter((t) => t.department_id === d.id).length,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const unassigned = teachers.filter((t) => !t.department_id).length;
    if (unassigned > 0) {
      tabs.push({ id: 'unassigned', label: 'Unassigned', count: unassigned });
    }
    return tabs;
  }, [departments, teachers]);

  const activeDept = deptTabs.some((t) => t.id === deptTab) ? deptTab : (deptTabs[0]?.id ?? '');

  const visibleRows: StaffUser[] = groupByRole
    ? roleTab === 'TEACHER'
      ? teachers.filter((t) =>
          activeDept === 'unassigned' ? !t.department_id : t.department_id === activeDept
        )
      : users.filter((u: StaffUser) => u.role === roleTab)
    : users;

  const activeRole = ROLE_TABS.find((g) => g.role === roleTab) ?? ROLE_TABS[1];

  const renderRows = (rows: StaffUser[], opts: { showRole: boolean; showDepartment: boolean }) =>
    rows.map((u) => (
      <tr key={u.id}>
        <td style={styles.td}>{u.name || '—'}</td>
        <td style={styles.td}>{u.contact_number || '—'}</td>
        <td style={styles.td}>{u.email}</td>
        {opts.showRole && <td style={styles.td}>{formatRole(u.role)}</td>}
        {opts.showDepartment && <td style={styles.td}>{departmentLabel(u)}</td>}
        <td style={styles.td}>{u.email_verified ? 'Approved' : 'Pending'}</td>
        <td style={styles.td}>
          <ActionRow>
            {!u.email_verified && canApproveRole(u.role) && (
              <ActionBtn variant="success" onClick={() => setApproveUserState({ id: u.id, email: u.email, role: u.role })}>
                Approve
              </ActionBtn>
            )}
            <ActionBtn variant="primary" onClick={() => handleResendClick(u)}>
              Resend
            </ActionBtn>
            {canDelete(u.role) && (
              <ActionBtn variant="danger" onClick={() => handleDeleteClick(u)}>
                Delete
              </ActionBtn>
            )}
          </ActionRow>
        </td>
      </tr>
    ));

  const renderTable = (
    rows: StaffUser[],
    opts: { showRole: boolean; showDepartment: boolean; empty: string }
  ) => {
    const colSpan = 5 + (opts.showRole ? 1 : 0) + (opts.showDepartment ? 1 : 0);
    return (
      <div style={styles.tableWrap}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Contact</th>
              <th style={styles.th}>Email</th>
              {opts.showRole && <th style={styles.th}>Role</th>}
              {opts.showDepartment && <th style={styles.th}>Department</th>}
              <th style={styles.th}>Status</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td style={styles.td} colSpan={colSpan}>{opts.empty}</td>
              </tr>
            ) : (
              renderRows(rows, opts)
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const emptyCopy = groupByRole
    ? roleTab === 'TEACHER'
      ? activeDept === 'unassigned'
        ? 'No unassigned teachers.'
        : 'No teachers in this department. Department admins create teachers here.'
      : `No ${activeRole.title.toLowerCase()} yet.`
    : 'No users yet.';

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1 style={styles.title}>Users</h1>
        {canCreateUser && (
          <Link to={`/colleges/${collegeId}/users/new`} style={styles.addButton}>
            + Create User
          </Link>
        )}
      </div>

      {isLoading ? (
        <p style={styles.loading}>Loading...</p>
      ) : groupByRole ? (
        <>
          <TabBar
            items={ROLE_TABS.map((g) => ({
              id: g.role,
              label: g.title,
              count: roleCounts[g.role] ?? 0,
            }))}
            value={roleTab}
            onChange={(id) => {
              setRoleTab(id);
              if (id === 'TEACHER' && !activeDept && deptTabs[0]) setDeptTab(deptTabs[0].id);
            }}
          />
          {roleTab === 'TEACHER' && deptTabs.length > 0 && (
            <TabBar nested items={deptTabs} value={activeDept} onChange={setDeptTab} />
          )}
          {renderTable(visibleRows, {
            showRole: false,
            showDepartment: activeRole.showDepartment,
            empty: emptyCopy,
          })}
        </>
      ) : (
        renderTable(visibleRows, {
          showRole: true,
          showDepartment: true,
          empty: emptyCopy,
        })
      )}

      {confirmUser && (
        <div style={styles.overlay}>
          <div style={styles.confirmCard}>
            <h3 style={styles.confirmTitle}>Send verification email again?</h3>
            <p style={styles.confirmText}>
              Are you sure you want to send the verification email to <strong>{confirmUser.email}</strong>?
            </p>
            <div style={styles.confirmActions}>
              <button type="button" style={styles.cancelBtn} onClick={handleConfirmCancel} disabled={sending}>
                Cancel
              </button>
              <button type="button" style={styles.sendBtn} onClick={handleConfirmSend} disabled={sending}>
                {sending ? 'Sending...' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}

      {approveUserState && (
        <div style={styles.overlay}>
          <div style={styles.confirmCard}>
            <h3 style={styles.confirmTitle}>Approve this account?</h3>
            <p style={styles.confirmText}>
              <strong>{approveUserState.email}</strong> will be able to sign in immediately (no email link required).
            </p>
            <div style={styles.confirmActions}>
              <button
                type="button"
                style={styles.cancelBtn}
                onClick={() => setApproveUserState(null)}
                disabled={approveUser.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                style={styles.approveConfirmBtn}
                onClick={async () => {
                  try {
                    await approveUser.mutateAsync(approveUserState.id);
                    setApproveUserState(null);
                  } catch (e: any) {
                    alert(e?.response?.data?.detail ?? 'Failed to approve user.');
                  }
                }}
                disabled={approveUser.isPending}
              >
                {approveUser.isPending ? 'Approving...' : 'Approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteUserState && (
        <div style={styles.overlay}>
          <div style={styles.confirmCard}>
            <h3 style={styles.confirmTitle}>Delete user?</h3>
            <p style={styles.confirmText}>
              Are you sure you want to delete <strong>{deleteUserState.email}</strong> ({formatRole(deleteUserState.role)})? This cannot be undone.
            </p>
            <div style={styles.confirmActions}>
              <button
                type="button"
                style={styles.cancelBtn}
                onClick={handleDeleteCancel}
                disabled={deleteUser.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                style={styles.deleteConfirmBtn}
                onClick={handleDeleteConfirm}
                disabled={deleteUser.isPending}
              >
                {deleteUser.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { display: 'flex', flexDirection: 'column', gap: 16, minHeight: '100%' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  title: { margin: 0, fontSize: 28 },
  nav: {
    display: 'flex',
    gap: 4,
    borderBottom: '1px solid #333',
  },
  subNav: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 4,
    paddingBottom: 4,
  },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 14px',
    marginBottom: -1,
    border: 'none',
    borderBottom: '2px solid transparent',
    background: 'transparent',
    color: '#8a8a8a',
    cursor: 'pointer',
    fontSize: 14,
    fontWeight: 500,
  },
  tabActive: {
    color: '#f2f2f2',
    borderBottom: '2px solid #007AFF',
    fontWeight: 650,
  },
  subTab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '6px 12px',
    border: '1px solid #333',
    borderRadius: 999,
    background: 'transparent',
    color: '#9a9a9a',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 500,
  },
  subTabActive: {
    color: '#f2f2f2',
    border: '1px solid #3d7ecc',
    background: '#152033',
  },
  tabCount: { fontSize: 11, color: '#6a6a6a', fontVariantNumeric: 'tabular-nums' },
  tabCountActive: { fontSize: 11, color: '#8ab4ff', fontVariantNumeric: 'tabular-nums' },
  addButton: {
    padding: '8px 14px',
    background: '#007AFF',
    color: '#fff',
    borderRadius: 8,
    textDecoration: 'none',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  tableWrap: { overflowX: 'auto', border: '1px solid #4a4a4a', borderRadius: 8 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12.5, lineHeight: 1.35 },
  th: {
    border: '1px solid #4a4a4a',
    padding: '8px 10px',
    textAlign: 'left',
    background: '#161616',
    color: '#f0f0f0',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  td: {
    border: '1px solid #3a3a3a',
    padding: '7px 10px',
    color: '#d8d8d8',
    verticalAlign: 'middle',
  },
  loading: { padding: 12, margin: 0 },
  approveConfirmBtn: {
    padding: '10px 20px',
    background: '#00C853',
    border: 'none',
    color: '#000',
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 600,
  },
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  confirmCard: {
    background: '#1a1a1a',
    border: '1px solid #333',
    borderRadius: 12,
    padding: 24,
    maxWidth: 400,
    width: '90%',
  },
  confirmTitle: { margin: '0 0 12px', fontSize: 18 },
  confirmText: { margin: '0 0 20px', color: '#aaa', fontSize: 14, lineHeight: 1.5 },
  confirmActions: { display: 'flex', gap: 12, justifyContent: 'flex-end' },
  cancelBtn: {
    padding: '10px 20px',
    background: 'transparent',
    border: '1px solid #555',
    color: '#e0e0e0',
    borderRadius: 8,
    cursor: 'pointer',
  },
  sendBtn: {
    padding: '10px 20px',
    background: '#007AFF',
    border: 'none',
    color: '#fff',
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 600,
  },
  deleteConfirmBtn: {
    padding: '10px 20px',
    background: '#ff3b30',
    border: 'none',
    color: '#fff',
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 600,
  },
};
