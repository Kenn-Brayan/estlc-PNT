// web-react/src/components/NewGroupModal.jsx
// Assistant de création de groupe en 3 étapes : visibilité, nom, membres.
// Utilise Avatar/EmptyState (common.jsx) ; App.jsx fournit onCreateGroup.
import { useEffect, useRef, useState } from 'react';
import { Avatar, EmptyState } from './common.jsx';

export function NewGroupModal({ open, onClose, onlineUsers, user, onCreateGroup }) {
  const [groupStep, setGroupStep] = useState(1);
  const [groupType, setGroupType] = useState(null);
  const [groupName, setGroupName] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]);
  const fieldRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.requestAnimationFrame(() => fieldRef.current?.focus());
    const closeModal = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeModal);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeModal);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      setGroupStep(1);
      setGroupType(null);
      setGroupName('');
      setMemberSearch('');
      setSelectedMembers([]);
    }
  }, [open]);

  if (!open) return null;

  const createGroup = (event) => {
    event.preventDefault();
    const name = groupName.trim();
    if (!name || groupType === null) return;
    if (onCreateGroup({ name, isPrivate: groupType, members: selectedMembers })) onClose();
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="group-modal" onSubmit={createGroup}>
        <header><div><span className="eyebrow">NOUVEAU GROUPE · {groupStep}/3</span><h2>{groupStep === 1 ? 'Choisissez la visibilité' : groupStep === 2 ? 'Nommez votre groupe' : 'Ajoutez des membres'}</h2></div><button type="button" className="icon-button" onClick={onClose}>×</button></header>
        {groupStep === 1 && <div className="type-choices">
          {[{ value: false, title: 'Public', desc: 'Visible par tous. Chacun peut le rejoindre.' }, { value: true, title: 'Privé', desc: 'Invisible aux non-membres. Accès sur invitation.' }].map((item, index) => <button key={item.title} ref={index === 0 ? fieldRef : undefined} type="button" className="type-choice" onClick={() => { setGroupType(item.value); setGroupStep(2); }}><span className="choice-icon">{item.value ? '◈' : '◎'}</span><strong>{item.title}</strong><span>{item.desc}</span></button>)}
        </div>}
        {groupStep === 2 && <div className="step-content"><label htmlFor="group-name">Nom du groupe</label><input ref={fieldRef} id="group-name" value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Ex. Équipe projet" maxLength={50} /><div className="modal-actions"><button type="button" className="button button-light" onClick={() => setGroupStep(1)}>Retour</button><button type="button" className="button button-primary" disabled={!groupName.trim()} onClick={() => setGroupStep(3)}>Continuer</button></div></div>}
        {groupStep === 3 && <div className="step-content"><label htmlFor="member-search">Rechercher un membre</label><input ref={fieldRef} id="member-search" value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Nom d'utilisateur" /><div className="member-list">{onlineUsers.filter((name) => name !== user && name.toLowerCase().includes(memberSearch.trim().toLowerCase())).map((name) => <label key={name} className="member-option"><Avatar name={name} small /><span>{name}</span><input type="checkbox" checked={selectedMembers.includes(name)} onChange={(event) => setSelectedMembers((current) => event.target.checked ? [...current, name] : current.filter((item) => item !== name))} /></label>)}{onlineUsers.filter((name) => name !== user && name.toLowerCase().includes(memberSearch.trim().toLowerCase())).length === 0 && <EmptyState title="Aucun membre" detail="Aucun autre utilisateur n'est connecté pour le moment." />}</div><div className="modal-actions"><button type="button" className="button button-light" onClick={() => setGroupStep(2)}>Retour</button><button type="submit" className="button button-primary" disabled={!groupName.trim()}>Créer le groupe</button></div></div>}
      </form>
    </div>
  );
}
