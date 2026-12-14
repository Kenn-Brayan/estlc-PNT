// web-react/src/components/common.jsx
// Petits composants UI réutilisés : Avatar, BroadcastIcon, HeaderIcon, EmptyState, ToastStack.
// Utilisés par Login, Sidebar, ChatList, ChatWindow, NewGroupModal, NewChatModal et DebugPanel.
export function Avatar({ name = '?', group = false, small = false }) {
  return <span className={`avatar ${group ? 'avatar-group' : ''} ${small ? 'avatar-small' : ''}`} aria-hidden="true">{group ? '⌂' : name.slice(0, 1).toUpperCase()}</span>;
}

export function BroadcastIcon({ size = 49 }) {
  return (
    <span className="broadcast-icon" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none">
        <path d="M4.5 10.5v3h3l6 3.5V7l-6 3.5h-3Z" stroke="white" strokeWidth="2" strokeLinejoin="round" />
        <path d="M7.5 13.5v4.2h2.8l-1-4.2" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M16 9.1c1.2 1.5 1.2 4.3 0 5.8M18.4 7.2c2.1 2.7 2.1 6.9 0 9.6" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function HeaderIcon({ type }) {
  if (type === 'new-chat') {
    return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M5 18.5l.7-3.2A7 7 0 1 1 8.5 18l-3.5.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M12 8.5v5M9.5 11h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
  }
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M8.5 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.8 20v-1.2A4.8 4.8 0 0 1 7.6 14h1.8a4.8 4.8 0 0 1 4.8 4.8V20M16 7v7M12.5 10.5h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
}

export function EmptyState({ title, detail }) {
  return <div className="empty-state"><span className="empty-icon">✳</span><strong>{title}</strong><p>{detail}</p></div>;
}

export function ToastStack({ toasts }) {
  return <div className="toast-stack" aria-live="polite">{toasts.map((toast) => <div key={toast.id} className={`toast toast-${toast.kind}`}><i />{toast.text}</div>)}</div>;
}
