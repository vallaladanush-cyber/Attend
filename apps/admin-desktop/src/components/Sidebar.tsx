import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ENDPOINTS, userSchema } from '@attend/shared';
import { useAuthStore } from '../store/auth';
import { api } from '../lib/api';
import { prefetchAdminShell } from '../lib/queries';
import logoDark from '../assets/logo-dark.png';

function Item({ to, end, children }: { to: string; end?: boolean; children: string }) {
  return (
    <NavLink
      to={to}
      end={end}
      style={({ isActive }) => ({
        ...styles.navLink,
        ...(isActive ? styles.navLinkActive : {}),
      })}
    >
      {children}
    </NavLink>
  );
}

export function Layout() {
  const { user, token, setAuth, logout } = useAuthStore();
  const queryClient = useQueryClient();
  useEffect(() => {
    prefetchAdminShell(queryClient, user);
  }, [queryClient, user]);
  useEffect(() => {
    if (!token) return;
    api
      .get(ENDPOINTS.ME)
      .then(({ data }) => {
        const parsed = userSchema.safeParse(data);
        if (parsed.success) setAuth(token, parsed.data);
      })
      .catch(() => {});
  }, [token, setAuth]);

  const collegeId = user?.college_id;
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => {
    setLogoFailed(false);
  }, [user?.college_logo_url]);
  const collegeLogo = user?.college_logo_url && !logoFailed ? user.college_logo_url : null;

  return (
    <div style={styles.layout}>
      <header style={styles.topbar}>
        <img src={logoDark} alt="Attend" style={styles.logo} />
        <nav style={styles.nav}>
          <Item to="/" end>
            Dashboard
          </Item>
          {(user?.role === 'PLATFORM_ADMIN' || user?.role === 'SUPER_ADMIN') && (
            <Item to="/approvals">Approvals</Item>
          )}
          {user?.role === 'PLATFORM_ADMIN' && <Item to="/colleges">Colleges</Item>}
          {user?.role === 'SUPER_ADMIN' && collegeId && (
            <>
              <Item to={`/colleges/${collegeId}/users`}>Users</Item>
              <Item to={`/colleges/${collegeId}/departments`}>Departments</Item>
              <Item to={`/colleges/${collegeId}/students`}>Students</Item>
            </>
          )}
          {user?.role === 'DEPARTMENT_ADMIN' && collegeId && (
            <Item to={`/colleges/${collegeId}/users`}>Teachers</Item>
          )}
        </nav>
        <div style={styles.right}>
          {collegeLogo ? (
            <img
              src={collegeLogo}
              alt={user?.college_name || 'College'}
              style={styles.collegeLogo}
              onError={() => setLogoFailed(true)}
            />
          ) : (
            user?.college_name && <span style={styles.college}>{user.college_name}</span>
          )}
          <button type="button" onClick={logout} style={styles.logout}>
            Sign Out
          </button>
        </div>
      </header>
      <main style={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
    height: '100%',
  },
  topbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 28,
    height: 56,
    padding: '0 28px',
    background: '#141414',
    borderBottom: '1px solid #2a2a2a',
    position: 'sticky',
    top: 0,
    zIndex: 20,
    flexShrink: 0,
  },
  logo: { width: 108, height: 32, objectFit: 'contain' as const, flexShrink: 0 },
  nav: { display: 'flex', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
  navLink: {
    color: '#9a9a9a',
    padding: '8px 12px',
    textDecoration: 'none',
    borderRadius: 6,
    fontSize: 14,
    fontWeight: 500,
    whiteSpace: 'nowrap',
  },
  navLinkActive: {
    color: '#f2f2f2',
    background: '#222',
  },
  right: { display: 'flex', alignItems: 'center', gap: 12, marginLeft: 'auto', flexShrink: 0 },
  college: { fontSize: 13, color: '#8a8a8a', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  collegeLogo: { height: 36, maxWidth: 140, objectFit: 'contain' as const },
  logout: {
    padding: '6px 12px',
    background: 'transparent',
    border: '1px solid #444',
    color: '#e0e0e0',
    borderRadius: 6,
    cursor: 'pointer',
    fontSize: 13,
  },
  main: {
    flex: 1,
    width: '100%',
    padding: '28px 32px 40px',
    overflow: 'auto',
  },
};
