// web-react/src/logger.js
// Journal de debug conditionnel (activé via import.meta.env.DEBUG).
// Utilisé par useSocket.js, serverMessages.js et DebugPanel.jsx.
export function debug(event, details) {
  if (import.meta.env.DEBUG !== 'true') return;
  console.debug(`[${new Date().toISOString()}] [${event}]`, details ?? '');
}

export function isDebugEnabled() {
  return new URLSearchParams(window.location.search).get('debug') === '1'
    || import.meta.env.VITE_DEBUG === 'true';
}
