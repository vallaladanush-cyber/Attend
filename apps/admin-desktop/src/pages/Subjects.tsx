import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSubjects, useCreateSubject, useUpdateSubject, useDeleteSubject, useDepartments } from '../lib/queries';
import { ActionBtn, ActionRow } from '../components/TableActions';

export default function Subjects() {
  const { collegeId, departmentId } = useParams();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [editingSubject, setEditingSubject] = useState<{ id: string; name: string } | null>(null);
  const [editName, setEditName] = useState('');
  const { data, isLoading, isError, error: loadError } = useSubjects(departmentId ?? null);
  const subjects = Array.isArray(data) ? data : [];
  const { data: departments = [] } = useDepartments(collegeId ?? null);
  const createSubject = useCreateSubject(departmentId ?? '');
  const updateSubject = useUpdateSubject(departmentId ?? '');
  const deleteSubject = useDeleteSubject(departmentId ?? '');

  const department = departments.find((d: { id: string }) => d.id === departmentId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Subject name is required');
      return;
    }
    try {
      await createSubject.mutateAsync(name.trim());
      setName('');
    } catch (err: unknown) {
      const res = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { detail?: string } } }).response
        : null;
      setError(res?.data?.detail || 'Failed to create subject');
    }
  };

  const handleEditOpen = (s: { id: string; name: string }) => {
    setEditingSubject(s);
    setEditName(s.name);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubject || !editName.trim()) return;
    try {
      await updateSubject.mutateAsync({ subjectId: editingSubject.id, name: editName.trim() });
      setEditingSubject(null);
    } catch (err: unknown) {
      const res = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { detail?: string } } }).response
        : null;
      setError(res?.data?.detail || 'Failed to update subject');
    }
  };

  const handleDelete = async (s: { id: string; name: string }) => {
    if (!window.confirm(`Delete subject "${s.name}"? This cannot be undone.`)) return;
    try {
      await deleteSubject.mutateAsync(s.id);
    } catch (err: unknown) {
      const res = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { detail?: string } } }).response
        : null;
      setError(res?.data?.detail || 'Failed to delete subject');
    }
  };

  return (
    <>
      <h1>Subjects</h1>
      {department && (
        <p style={styles.subtitle}>{department.name}</p>
      )}
      <form onSubmit={handleCreate} style={styles.form}>
        {error && <p style={{ color: '#ff6b6b', marginBottom: 8 }}>{error}</p>}
        <input
          type="text"
          placeholder="Subject name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={styles.input}
        />
        <button type="submit" style={styles.button} disabled={createSubject.isPending}>
          Add Subject
        </button>
      </form>
      {isError ? (
        <p style={{ color: '#ff6b6b' }}>
          {(loadError as { response?: { data?: { detail?: string } } })?.response?.data?.detail
            || (loadError as Error)?.message
            || 'Failed to load subjects'}
        </p>
      ) : (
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
              {!isLoading && subjects.length === 0 && (
                <tr>
                  <td style={styles.td} colSpan={2}>No subjects yet.</td>
                </tr>
              )}
              {subjects.map((s: { id: string; name: string }) => (
                <tr key={s.id}>
                  <td style={styles.td}>{s.name}</td>
                  <td style={styles.td}>
                    <ActionRow>
                      <ActionBtn
                        variant="primary"
                        to={`/colleges/${collegeId}/departments/${departmentId}/subjects/${s.id}`}
                      >
                        Sections
                      </ActionBtn>
                      <ActionBtn onClick={() => handleEditOpen(s)}>Edit</ActionBtn>
                      <ActionBtn variant="danger" onClick={() => handleDelete(s)}>Delete</ActionBtn>
                    </ActionRow>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editingSubject && (
        <div style={styles.modalOverlay} onClick={() => setEditingSubject(null)}>
          <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <h3>Edit Subject</h3>
            <form onSubmit={handleEditSave}>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                style={styles.input}
                autoFocus
              />
              <div style={styles.modalActions}>
                <button type="button" style={styles.secondaryBtn} onClick={() => setEditingSubject(null)}>
                  Cancel
                </button>
                <button type="submit" style={styles.button} disabled={updateSubject.isPending}>
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <Link to={`/colleges/${collegeId}/departments`} style={styles.backLink}>
        ← Back to Departments
      </Link>
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  subtitle: { opacity: 0.7, marginBottom: 24 },
  form: { display: 'flex', gap: 12, marginBottom: 24 },
  input: {
    flex: 1,
    maxWidth: 300,
    padding: 12,
    borderRadius: 8,
    border: '1px solid #444',
    background: '#0f0f0f',
    color: '#e0e0e0',
  },
  button: {
    padding: '12px 24px',
    background: '#007AFF',
    color: '#fff',
    border: 'none',
    borderRadius: 8,
    cursor: 'pointer',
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
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  modal: {
    background: '#1a1a1a',
    padding: 24,
    borderRadius: 12,
    minWidth: 320,
    border: '1px solid #333',
  },
  modalActions: { display: 'flex', gap: 12, marginTop: 16, justifyContent: 'flex-end' },
  secondaryBtn: {
    padding: '10px 20px',
    background: 'transparent',
    color: '#e0e0e0',
    border: '1px solid #444',
    borderRadius: 8,
    cursor: 'pointer',
  },
  backLink: { display: 'inline-block', marginTop: 24, color: '#007AFF', textDecoration: 'none' },
};
