// web-react/src/components/DebugPanel.jsx
// Tiroir de diagnostic affichant les événements Socket.IO bruts et leur contenu déchiffré.
// Utilise EmptyState (common.jsx), logger.js (debug) ; App.jsx fournit rawEvents/showToast.
import { useEffect, useRef } from 'react';
import { EmptyState } from './common.jsx';
import { debug } from '../logger.js';

export function DebugPanel({ open, onClose, rawEvents, setRawEvents, showToast }) {
  const rawPanelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    rawPanelRef.current?.focus();
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;

  const copyRaw = async () => {
    const serialized = rawEvents.map((item) => `[${item.time}] ${item.direction === 'out' ? '↑' : '↓'} ${item.event}\nCe qui voyage sur le réseau:\n${item.json}\nContenu déchiffré:\n${item.decrypted}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(serialized);
      showToast('Journal copié.', 'success');
    } catch (error) {
      debug('clipboard:error', error.message);
      showToast('Copie impossible dans ce navigateur.', 'error');
    }
  };

  return (
    <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="raw-drawer" ref={rawPanelRef} tabIndex={-1} aria-label="Données brutes">
        <header><div><span className="eyebrow">OUTIL DE DIAGNOSTIC</span><h2>Données brutes</h2></div><button className="icon-button" aria-label="Fermer" onClick={onClose}>×</button></header>
        <div className="raw-actions"><button className="button button-light" onClick={() => setRawEvents([])}>Effacer</button><button className="button button-primary" onClick={copyRaw}>Copier</button></div>
        <div className="raw-event-list">{rawEvents.map((item) => <article key={item.id} className={`raw-event ${item.direction}`}><div className="raw-event-heading"><span className="raw-direction">{item.direction === 'out' ? '↑' : '↓'} {item.direction === 'out' ? 'Envoyé' : 'Reçu'}</span><time>{item.time}</time></div><strong>{item.event}</strong><div className="raw-columns"><section><label>Ce qui voyage sur le réseau</label><pre>{item.json}</pre></section><section><label>Contenu déchiffré</label><pre>{item.decrypted}</pre></section></div></article>)}{!rawEvents.length && <EmptyState title="Aucune donnée" detail="Les événements Socket.IO apparaîtront ici." />}</div>
      </aside>
    </div>
  );
}
