'use client';
import { useEffect, useState } from 'react';
import { onToast } from './toast';

export default function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => onToast((t) => {
    setItems((xs) => [...xs, t]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), 5000);
  }), []);
  return (
    <div aria-live="polite" style={{ position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, display: 'flex', flexDirection: 'column', gap: 8, width: 'min(420px, calc(100vw - 32px))', pointerEvents: 'none' }}>
      {items.map((t) => (
        <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'} style={{
          padding: '12px 16px', borderRadius: 12, fontFamily: 'var(--font-sans)', fontSize: 14, lineHeight: '20px', fontWeight: 500,
          boxShadow: 'var(--shadow-lg)', pointerEvents: 'auto',
          background: t.tone === 'error' ? 'hsl(var(--destructive-soft))' : 'hsl(var(--surface))',
          color: t.tone === 'error' ? 'hsl(0 65% 40%)' : 'hsl(var(--foreground))',
          border: `1px solid ${t.tone === 'error' ? 'hsl(0 65% 52% / 0.3)' : 'hsl(var(--border))'}`,
        }}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
