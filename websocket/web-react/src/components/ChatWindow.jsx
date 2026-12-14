// web-react/src/components/ChatWindow.jsx
// Zone de conversation : en-tête, fil de messages, invitations et zone de saisie.
// Utilise MessageBubble.jsx, InviteCard.jsx, common.jsx (Avatar, BroadcastIcon, EmptyState).
import { useEffect, useRef, useState } from 'react';
import { Avatar, BroadcastIcon, EmptyState } from './common.jsx';
import { MessageBubble } from './MessageBubble.jsx';
import { InviteCard } from './InviteCard.jsx';

export function ChatWindow({ reconnecting, selected, user, connected, currentMessages, onlineSet, onlineUsers, send, showToast, onBack }) {
  const [draft, setDraft] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteTarget, setInviteTarget] = useState('');
  const timelineRef = useRef(null);
  const composerRef = useRef(null);

  useEffect(() => {
    timelineRef.current?.scrollTo({ top: timelineRef.current.scrollHeight, behavior: 'smooth' });
  }, [currentMessages, selected]);

  useEffect(() => {
    if (!selected) return;
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
      timelineRef.current?.scrollTo({ top: timelineRef.current.scrollHeight, behavior: 'smooth' });
    });
  }, [selected]);

  useEffect(() => {
    if (!inviteOpen) return undefined;
    const closeMenus = (event) => {
      if (event.type === 'keydown' && event.key === 'Escape') {
        setInviteOpen(false);
      }
      if (event.type === 'pointerdown') {
        if (!event.target.closest('.invite-popover') && !event.target.closest('.invite-toggle')) setInviteOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeMenus);
    window.addEventListener('keydown', closeMenus);
    return () => {
      document.removeEventListener('pointerdown', closeMenus);
      window.removeEventListener('keydown', closeMenus);
    };
  }, [inviteOpen]);

  const sendMessage = (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !selected) return;
    let payload;
    if (selected.kind === 'broadcast') payload = { sender: user, msg: text, action: 'client-broadcast' };
    else if (selected.kind === 'private') payload = { sender: user, dest: selected.name, msg: text, action: 'client-send' };
    else payload = { sender: user, group: selected.name, msg: text, action: 'gbroadcast' };
    if (send(payload)) setDraft('');
  };

  const acceptInvitation = (item) => send({ sender: user, group: item.group, action: 'join' });
  const declineInvitation = (item) => send({ sender: user, group: item.group, action: 'decline-invite' });
  const inviteToSelectedGroup = (event) => {
    event.preventDefault();
    if (selected?.kind !== 'group' || !inviteTarget) return;
    if (send({ sender: user, group: selected.name, dest: inviteTarget, action: 'invite' })) {
      showToast(`Invitation envoyée à ${inviteTarget}`, 'success');
      setInviteTarget('');
      setInviteOpen(false);
    }
  };

  return (
    <section className="chat-pane">
      {reconnecting && <div className="reconnect-banner">Connexion interrompue · Reconnexion…</div>}
      {selected ? <>
        <header className="chat-header">
          <button className="icon-button back-button" aria-label="Retour aux discussions" onClick={onBack}>‹</button>
          {selected.kind === 'broadcast' ? <BroadcastIcon /> : <Avatar name={selected.name} group={selected.kind === 'group'} />}
          <div className="chat-heading"><strong>{selected.name}</strong><span>{selected.kind === 'broadcast' ? 'Messages visibles par tous' : selected.kind === 'group' ? selected.isPrivate ? 'Groupe privé · membres uniquement' : 'Groupe public · membres uniquement' : onlineSet.has(selected.name) ? 'En ligne' : 'Hors ligne'}</span></div>
          <span className={`thread-status ${selected.kind === 'private' && onlineSet.has(selected.name) ? 'online' : ''}`}>{selected.kind === 'private' && onlineSet.has(selected.name) ? '● En ligne' : ''}</span>
          {selected.kind === 'group' && <button className="button button-light invite-toggle" onClick={() => setInviteOpen((open) => !open)}>Inviter</button>}
        </header>
        {inviteOpen && selected.kind === 'group' && <InviteCard selectedName={selected.name} onlineUsers={onlineUsers} currentUser={user} inviteTarget={inviteTarget} setInviteTarget={setInviteTarget} onSubmit={inviteToSelectedGroup} />}
        <div className="message-list" ref={timelineRef} aria-live="polite">
          {!currentMessages.length ? <EmptyState title={selected.kind === 'broadcast' ? 'Bienvenue dans le Broadcast' : 'Aucun message'} detail={selected.kind === 'broadcast' ? 'Écrivez le premier message visible par tous.' : 'Les nouveaux messages apparaîtront ici.'} /> : currentMessages.map((message) => (
            message.type === 'system'
              ? <div key={message.id} className="system-message"><span>{message.text}</span></div>
              : <MessageBubble key={message.id} message={message} user={user} onAcceptInvitation={acceptInvitation} onDeclineInvitation={declineInvitation} />
          ))}
        </div>
        <form className="composer" onSubmit={sendMessage}>
          <input ref={composerRef} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={selected.kind === 'broadcast' ? 'Écrire un message à tout le monde…' : selected.kind === 'group' ? `Écrire dans ${selected.name}…` : `Écrire à ${selected.name}…`} disabled={!connected} />
          <button className="send-button" type="submit" disabled={!connected || !draft.trim()} aria-label="Envoyer">↑</button>
        </form>
      </> : <div className="empty-chat"><BroadcastIcon size={49} /><h2>Gardez le contact</h2><p>Sélectionnez une discussion pour commencer à échanger.</p></div>}
    </section>
  );
}
