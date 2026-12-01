import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Variant = 'neutral' | 'primary' | 'danger' | 'success';

const palette: Record<Variant, { color: string; border: string }> = {
  neutral: { color: '#d8d8d8', border: '#5a5a5a' },
  primary: { color: '#6cb0ff', border: '#3d7ecc' },
  danger: { color: '#ff7a73', border: '#c44c44' },
  success: { color: '#3ddc84', border: '#2a9d5c' },
};

const btn: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '4px 8px',
  minHeight: 24,
  borderRadius: 4,
  background: 'transparent',
  fontSize: 11,
  fontWeight: 600,
  lineHeight: 1,
  cursor: 'pointer',
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  boxSizing: 'border-box',
};

export function ActionRow({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {children}
    </div>
  );
}

type ActionBtnProps = {
  variant?: Variant;
  children: ReactNode;
  onClick?: () => void;
  to?: string;
  disabled?: boolean;
  type?: 'button' | 'submit';
};

export function ActionBtn({
  variant = 'neutral',
  children,
  onClick,
  to,
  disabled,
  type = 'button',
}: ActionBtnProps) {
  const style: CSSProperties = {
    ...btn,
    ...palette[variant],
    border: `1px solid ${palette[variant].border}`,
    opacity: disabled ? 0.5 : 1,
    pointerEvents: disabled ? 'none' : 'auto',
  };
  if (to) {
    return (
      <Link to={to} style={style} onClick={onClick}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} style={style} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
