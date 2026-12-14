// web-react/src/components/Sidebar.jsx
// Barre latérale : profil, recherche, filtres, bulles de groupes, liste des discussions et menu.
// Utilise ChatList.jsx, common.jsx (Avatar, HeaderIcon) et crypto.js (badge chiffrement).
import { useEffect, useState } from 'react';
import { Avatar, HeaderIcon } from './common.jsx';
import { ChatList } from './ChatList.jsx';
import { ENCRYPTION_ENABLED } from '../crypto.js';
import { isDebugEnabled } from '../logger.js';

export function Sidebar({
  user, connected, encryptionReady, groups, onlineUsers, send, selected, unread,
  conversationItems, getLastMessage, onSelectConversation, onNewChat, onNewGroup,
  onOpenDebug, onLogout, search, setSearch, activeFilter, setActiveFilter
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const debugEnabled = isDebugEnabled();

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeMenus = (event) => {
      if (event.type === 'keydown' && event.key === 'Escape') {
        setMenuOpen(false);
      }
      if (event.type === 'pointerdown') {
        if (!event.target.closest('.menu-anchor')) setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeMenus);
    window.addEventListener('keydown', closeMenus);
    return () => {
      document.removeEventListener('pointerdown', closeMenus);
      window.removeEventListener('keydown', closeMenus);
    };
  }, [menuOpen]);

  return (
    <aside className="sidebar">
      <header className="sidebar-header">
        <div className="my-profile">
          <span className="avatar-wrap"><Avatar name={user} /><i className={`presence ${connected ? 'online' : ''}`} /></span>
          <div><strong>{user}</strong><span>{connected ? 'En ligne' : 'Hors ligne'}</span><small className={`encryption-badge ${ENCRYPTION_ENABLED && encryptionReady ? 'encrypted' : 'unencrypted'}`} title={ENCRYPTION_ENABLED && encryptionReady ? 'Messages chiffrés' : undefined} aria-label={ENCRYPTION_ENABLED && encryptionReady ? 'Messages chiffrés' : undefined}>{ENCRYPTION_ENABLED ? encryptionReady ? debugEnabled ? '🔒 Chiffré (AES-256-CBC)' : <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true"><rect x="3" y="7" width="10" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" /><path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg> : 'Échange ECDH…' : 'Non chiffré'}</small></div>
        </div>
        <div className="sidebar-actions">
          <button className="icon-button" aria-label="Nouvelle discussion" title="Nouvelle discussion" onClick={() => { onNewChat(); setMenuOpen(false); }}><HeaderIcon type="new-chat" /></button>
          <button className="icon-button" aria-label="Nouveau groupe" title="Nouveau groupe" onClick={() => { onNewGroup(); setMenuOpen(false); }}><HeaderIcon type="new-group" /></button>
          <div className="menu-anchor">
            <button className="icon-button" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>⋮</button>
            {menuOpen && <div className="menu-popover">
              <button onClick={() => { send({ sender: user, action: 'session-save' }); setMenuOpen(false); }}>Sauvegarder la session</button>
              <button onClick={() => { send({ sender: user, action: 'session-download' }); setMenuOpen(false); }}>Télécharger la session</button>
              <button onClick={() => { setMenuOpen(false); if (window.confirm('Supprimer votre session, vos groupes créés et leurs messages ?')) send({ sender: user, action: 'session-delete' }); }}>Supprimer la session</button>
              {debugEnabled && <button onClick={() => { onOpenDebug(); setMenuOpen(false); }}>Données brutes</button>}
              <button onClick={onLogout}>Se déconnecter</button>
            </div>}
          </div>
        </div>
      </header>
      <label className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une discussion" /></label>
      <div className="filter-pills" aria-label="Filtres">
        {['Tous', 'Non lus', 'Favoris', 'Groupes'].map((filter) => <button key={filter} type="button" className={activeFilter === filter ? 'active' : ''} onClick={() => setActiveFilter(filter)}>{filter}</button>)}
      </div>
      <section className="group-strip">
        <button className="create-group-round" aria-label="Créer un groupe" title="Créer un groupe" onClick={onNewGroup}>+</button>
        <div className="group-bubbles">
          {groups.filter((group) => !group.is_private || group.isMember).map((group) => (
            <button key={group.name} className="group-bubble" title={group.name} onClick={() => onSelectConversation({ kind: 'group', name: group.name, key: `group:${group.name}`, isPrivate: Boolean(group.is_private), isMember: Boolean(group.isMember) })}>
              <Avatar name={group.name} group /><span>{group.name}</span>
            </button>
          ))}
        </div>
      </section>
      <ChatList
        conversationItems={conversationItems}
        selected={selected}
        unread={unread}
        getLastMessage={getLastMessage}
        onSelect={onSelectConversation}
        showBroadcastRow={activeFilter !== 'Groupes' && (activeFilter !== 'Non lus' || (unread.broadcast || 0) > 0)}
      />
      <footer className="sidebar-footer"><span>{onlineUsers.length} {onlineUsers.length === 1 ? 'utilisateur' : 'utilisateurs'} en ligne</span><button onClick={() => send({ sender: user, action: 'client-list-clients' })}>Actualiser</button></footer>
    </aside>
  );
}
