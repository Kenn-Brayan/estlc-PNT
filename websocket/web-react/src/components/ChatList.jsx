// web-react/src/components/ChatList.jsx
// Liste des conversations (broadcast + privées + groupes) avec recherche et filtres.
// Utilise Avatar/BroadcastIcon/EmptyState (common.jsx) et timeOf (utils.js).
import { Avatar, BroadcastIcon, EmptyState } from './common.jsx';
import { timeOf } from '../utils.js';

export function ChatList({ conversationItems, selected, unread, getLastMessage, onSelect, showBroadcastRow }) {
  return (
    <section className="conversation-section">
      <div className="conversation-list">
        {showBroadcastRow && <button className={`conversation-row broadcast-row ${selected?.key === 'broadcast' ? 'active' : ''}`} onClick={() => onSelect({ kind: 'broadcast', name: 'Broadcast général', key: 'broadcast' })}>
          <BroadcastIcon />
          <span className="conversation-copy">
            <span className="conversation-top"><strong>Broadcast</strong><time>{getLastMessage('broadcast') ? timeOf(getLastMessage('broadcast').timestamp) : ''}</time></span>
            <span className="conversation-bottom"><span>{getLastMessage('broadcast')?.text || 'Aucun message'}</span>{(unread.broadcast || 0) > 0 && <b>{unread.broadcast}</b>}</span>
          </span>
        </button>}
        {conversationItems.map((item) => {
          const last = getLastMessage(item.key);
          const unreadCount = unread[item.key] || 0;
          return <button key={item.key} className={`conversation-row ${selected?.key === item.key ? 'active' : ''}`} onClick={() => onSelect(item)}>
            <span className="avatar-wrap">{item.kind === 'group' ? <Avatar name={item.name} group /> : <Avatar name={item.name} />}<i className={`presence ${item.kind === 'private' ? item.online ? 'online' : 'offline' : ''}`} /></span>
            <span className="conversation-copy">
              <span className="conversation-top"><strong>{item.name}</strong><time>{last ? timeOf(last.timestamp) : ''}</time></span>
              <span className="conversation-bottom"><span>{last?.text || 'Aucun message'}</span>{unreadCount > 0 && <b>{unreadCount}</b>}</span>
            </span>
          </button>;
        })}
        {!conversationItems.length && <EmptyState title="Aucune discussion" detail="Vos conversations apparaîtront ici." />}
      </div>
    </section>
  );
}
