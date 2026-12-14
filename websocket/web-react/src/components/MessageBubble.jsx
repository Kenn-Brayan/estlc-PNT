// web-react/src/components/MessageBubble.jsx
// Affiche une bulle de message (privé, broadcast, groupe ou invitation) avec ses actions.
// Utilisé par ChatWindow.jsx ; timeOf vient de utils.js.
import { timeOf } from '../utils.js';

export function MessageBubble({ message, user, onAcceptInvitation, onDeclineInvitation }) {
  return (
    <article className={`message-bubble ${message.sender === user ? 'sent' : 'received'} ${message.type === 'invitation' ? 'invitation-bubble' : ''}`}>
      {message.type === 'group' && <strong className="message-sender">{message.sender}</strong>}
      {message.type === 'invitation' && <strong className="message-sender">{message.sender} vous invite</strong>}
      <p>{message.text}</p>
      {message.type === 'invitation' && message.pending && <div className="invitation-actions"><button className="button button-primary" onClick={() => onAcceptInvitation(message)}>Accepter</button><button className="button button-light" onClick={() => onDeclineInvitation(message)}>Refuser</button></div>}
      {message.type === 'invitation' && message.declined && <small>Invitation refusée</small>}
      <time>{timeOf(message.timestamp)}</time>
    </article>
  );
}
