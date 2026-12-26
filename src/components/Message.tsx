import type { ReactNode } from 'react';

export default function Message({ type = 'info', children }: { type?: 'info' | 'erreur' | 'succes'; children: ReactNode }) {
  return <p className={`message message-${type}`} role={type === 'erreur' ? 'alert' : 'status'}>{children}</p>;
}
