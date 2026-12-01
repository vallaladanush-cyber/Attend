import { Link } from 'react-router-dom';
import { useColleges } from '../lib/queries';
import { ActionBtn, ActionRow } from '../components/TableActions';

export default function Colleges() {
  const { data: colleges = [], isLoading, isError, error } = useColleges();

  if (isLoading) return <div>Loading...</div>;
  if (isError) {
    const isNetworkError = error?.code === 'ECONNABORTED' || error?.code === 'ERR_NETWORK';
    const msg = isNetworkError
      ? 'Could not connect to server. Is the backend running?'
      : error?.response?.data?.detail ?? 'Please try again.';
    return <div style={{ color: '#e74c3c' }}>Failed to load colleges. {msg}</div>;
  }

  return (
    <>
      <div style={styles.header}>
        <h1>Colleges</h1>
        <Link to="/colleges/new" style={styles.addButton}>+ Create College</Link>
      </div>
      <div style={styles.tableWrap}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {colleges.map((c) => (
              <tr key={c.id}>
                <td style={styles.td}>{c.name}</td>
                <td style={styles.td}>
                  <ActionRow>
                    <ActionBtn to={`/colleges/${c.id}/edit`}>Edit</ActionBtn>
                    <ActionBtn variant="primary" to={`/colleges/${c.id}/departments`}>Departments</ActionBtn>
                    <ActionBtn variant="primary" to={`/colleges/${c.id}/super-admin`}>Super Admin</ActionBtn>
                    <ActionBtn variant="primary" to={`/colleges/${c.id}/users`}>Users</ActionBtn>
                    <ActionBtn variant="primary" to={`/colleges/${c.id}/students`}>Students</ActionBtn>
                  </ActionRow>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  addButton: {
    padding: '10 20',
    background: '#007AFF',
    color: '#fff',
    borderRadius: 8,
    textDecoration: 'none',
    fontWeight: 600,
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
};
