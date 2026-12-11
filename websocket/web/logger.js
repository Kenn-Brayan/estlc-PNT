// websocket/web/logger.js
// Wrapper debug() activable avec DEBUG=true (localStorage.DEBUG='true' ou ?debug=true)
(function (global) {
  function isDebugEnabled() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('debug') === 'true') return true;
      if (params.get('debug') === 'false') return false;
      return window.localStorage.getItem('DEBUG') === 'true';
    } catch (_) {
      return false;
    }
  }

  function debug(namespace, ...args) {
    if (!isDebugEnabled()) return;
    const ts = new Date().toISOString().slice(11, 23);
    console.debug(`[${ts}] [${namespace}]`, ...args);
  }

  function setDebug(enabled) {
    try {
      window.localStorage.setItem('DEBUG', enabled ? 'true' : 'false');
    } catch (_) {}
  }

  global.ChatLogger = { debug, isDebugEnabled, setDebug };
})(window);
