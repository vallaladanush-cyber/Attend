import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useDepartments, useCreateDepartment, useUpdateDepartment, useDeleteDepartment } from '../lib/queries';
import { createDepartmentSchema } from '@attend/shared';
import { ActionBtn, ActionRow } from '../components/TableActions';

export default function Departments() {
  const { collegeId } = useParams();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const { data: departments = [], isLoading } = useDepartments(collegeId ?? null);
  const createDept = useCreateDepartment(collegeId ?? '');
  const updateDept = useUpdateDepartment(collegeId ?? null);
  const deleteDept = useDeleteDepartment(collegeId ?? null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parseResult = createDepartmentSchema.safeParse({
      college_id: collegeId ?? '',
      name,
    });
    if (!parseResult.success) {
      setError(parseResult.error.errors[0]?.message ?? 'Invalid input');
      return;
    }
    try {
      await createDept.mutateAsync(name);
      setName('');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to create department');
    }
  };

  const startEdit = (d: { id: string; name: string }) => {
    setEditingId(d.id);
    setEditName(d.name);
  };
  const cancelEdit = () => {
    setEditingId(null);
    setEditName('');
  };
  const saveEdit = async () => {
    if (!editingId || !editName.trim()) return;
    try {
      await updateDept.mutateAsync({ departmentId: editingId, name: editName.trim() });
      cancelEdit();
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to update department');
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      await deleteDept.mutateAsync(deleteConfirm.id);
      setDeleteConfirm(null);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to delete department');
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1 style={styles.title}>Departments</h1>
      </div>
      <form onSubmit={handleCreate} style={styles.form}>
        <input
          type="text"
          placeholder="Department name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={styles.input}
        />
        <button type="submit" style={styles.addBtn} disabled={createDept.isPending}>
          {createDept.isPending ? 'Adding…' : 'Add department'}
        </button>
        {error && <p style={styles.error}>{error}</p>}
      </form>
      <div style={styles.tableWrap}>
        {isLoading && <p style={styles.loading}>Loading...</p>}
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {!isLoading && departments.length === 0 && (
              <tr>
                <td style={styles.td} colSpan={2}>No departments yet.</td>
              </tr>
            )}
            {departments.map((d: { id: string; name: string }) => (
              <tr key={d.id}>
                <td style={styles.td}>
                  {editingId === d.id ? (
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      style={styles.editInput}
                      autoFocus
                    />
                  ) : (
                    d.name
                  )}
                </td>
                <td style={styles.td}>
                  <ActionRow>
                    {editingId === d.id ? (
                      <>
                        <ActionBtn variant="primary" onClick={saveEdit} disabled={updateDept.isPending}>
                          {updateDept.isPending ? 'Saving…' : 'Save'}
                        </ActionBtn>
                        <ActionBtn onClick={cancelEdit}>Cancel</ActionBtn>
                      </>
                    ) : (
                      <>
                        <ActionBtn variant="primary" to={`/colleges/${collegeId}/departments/${d.id}/subjects`}>
                          Subjects
                        </ActionBtn>
                        <ActionBtn onClick={() => startEdit(d)}>Edit</ActionBtn>
                        <ActionBtn variant="danger" onClick={() => setDeleteConfirm({ id: d.id, name: d.name })}>
                          Delete
                        </ActionBtn>
                      </>
                    )}
                  </ActionRow>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {deleteConfirm && (
        <div style={styles.overlay}>
          <div style={styles.confirmCard}>
            <h3 style={styles.confirmTitle}>Delete department?</h3>
            <p style={styles.confirmText}>
              Are you sure you want to delete &quot;{deleteConfirm.name}&quot;? It must have no students or subjects.
            </p>
            <div style={styles.confirmActions}>
              <button type="button" style={styles.cancelBtn} onClick={() => setDeleteConfirm(null)}>Cancel</button>
              <button type="button" style={styles.deleteConfirmBtn} onClick={confirmDelete} disabled={deleteDept.isPending}>
                {deleteDept.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { display: 'flex', flexDirection: 'column', gap: 20, minHeight: '100%' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  title: { margin: 0, fontSize: 28 },
  form: { display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  input: {
    flex: '1 1 220px',
    minWidth: 180,
    maxWidth: 360,
    padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid #444',
    background: '#0f0f0f',
    color: '#e0e0e0',
    boxSizing: 'border-box',
    fontSize: 14,
  },
  addBtn: {
    flex: '0 0 auto',
    padding: '10px 16px',
    background: '#007AFF',
    border: 'none',
    color: '#fff',
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  error: { color: '#ff6b6b', margin: 0, width: '100%' },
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
  editInput: {
    width: '100%',
    maxWidth: 280,
    padding: '6px 8px',
    borderRadius: 4,
    border: '1px solid #444',
    background: '#0f0f0f',
    color: '#e0e0e0',
    boxSizing: 'border-box',
    fontSize: 12.5,
  },
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  confirmCard: { background: '#1a1a1a', border: '1px solid #333', borderRadius: 12, padding: 24, maxWidth: 400, width: '90%' },
  confirmTitle: { margin: '0 0 12px', fontSize: 18 },
  confirmText: { margin: '0 0 20px', color: '#aaa', fontSize: 14, lineHeight: 1.5 },
  confirmActions: { display: 'flex', gap: 12, justifyContent: 'flex-end' },
  cancelBtn: { padding: '10px 20px', background: 'transparent', border: '1px solid #555', color: '#e0e0e0', borderRadius: 8, cursor: 'pointer' },
  deleteConfirmBtn: { padding: '10px 20px', background: '#ff3b30', border: 'none', color: '#fff', borderRadius: 8, cursor: 'pointer', fontWeight: 600 },
};
