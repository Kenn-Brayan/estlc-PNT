// web-react/src/components/InviteCard.jsx
// Popover d'invitation d'un utilisateur connecté dans le groupe sélectionné.
// Utilisé par ChatWindow.jsx ; App.jsx fournit send/showToast via ChatWindow.
export function InviteCard({ selectedName, onlineUsers, currentUser, inviteTarget, setInviteTarget, onSubmit }) {
  return (
    <form className="invite-popover" onSubmit={onSubmit}>
      <label htmlFor="invite-target">Inviter dans {selectedName}</label>
      <select id="invite-target" value={inviteTarget} onChange={(event) => setInviteTarget(event.target.value)} required>
        <option value="">Choisir un utilisateur connecté</option>
        {onlineUsers.filter((name) => name !== currentUser).map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      <button className="button button-primary" disabled={!inviteTarget}>Envoyer l’invitation</button>
    </form>
  );
}
