// websocket/web/app.js
(function () {
  const { debug, isDebugEnabled, setDebug } = window.ChatLogger;

  let socket = null;
  let currentUser = '';
  let onlineUsers = [];
  let visibleGroups = [];

  const loginScreen = document.getElementById('login-screen');
  const chatScreen = document.getElementById('chat-screen');
  const loginForm = document.getElementById('login-form');
  const usernameInput = document.getElementById('username-input');
  const loginError = document.getElementById('login-error');

  const statusIndicator = document.getElementById('status-indicator');
  const statusText = document.getElementById('status-text');
  const currentUserEl = document.getElementById('current-user');
  const usersCountEl = document.getElementById('users-count');
  const usersListEl = document.getElementById('users-list');
  const groupsListEl = document.getElementById('groups-list');
  const privateDestEl = document.getElementById('private-dest');
  const groupDestEl = document.getElementById('group-dest');
  const timelineEl = document.getElementById('timeline');
  const toastContainer = document.getElementById('toast-container');
  const debugCheckbox = document.getElementById('debug-checkbox');

  debugCheckbox.checked = isDebugEnabled();
  debugCheckbox.addEventListener('change', () => {
    setDebug(debugCheckbox.checked);
    showToast(`Mode DEBUG ${debugCheckbox.checked ? 'activé' : 'désactivé'}`, 'success');
  });

  function showToast(text, kind = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function setOnlineState(isOnline) {
    statusIndicator.classList.toggle('online', isOnline);
    statusIndicator.classList.toggle('offline', !isOnline);
    statusText.textContent = isOnline ? 'Online' : 'Offline';
  }

  function appendMessage({ kind = 'broadcast', title, text, timestamp }) {
    const card = document.createElement('div');
    card.className = `msg-card ${kind}`;
    const time = timestamp ? new Date(timestamp).toLocaleTimeString() : new Date().toLocaleTimeString();

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    meta.textContent = `${title} • ${time}`;

    const body = document.createElement('div');
    body.textContent = text;

    card.appendChild(meta);
    card.appendChild(body);
    timelineEl.appendChild(card);
    timelineEl.scrollTop = timelineEl.scrollHeight;
  }

  function renderUsers(users) {
    onlineUsers = users || [];
    usersCountEl.textContent = String(onlineUsers.length);
    usersListEl.innerHTML = '';
    privateDestEl.innerHTML = '';

    onlineUsers.forEach((u) => {
      const li = document.createElement('li');
      li.textContent = u === currentUser ? `${u} (vous)` : u;
      usersListEl.appendChild(li);

      if (u !== currentUser) {
        const opt = document.createElement('option');
        opt.value = u;
        opt.textContent = u;
        privateDestEl.appendChild(opt);
      }
    });

    if (privateDestEl.options.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Aucun autre client';
      privateDestEl.appendChild(opt);
    }
  }

  function renderGroups(groups) {
    visibleGroups = groups || [];
    groupsListEl.innerHTML = '';
    groupDestEl.innerHTML = '';

    visibleGroups.forEach((g) => {
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = `${g.name} (${g.is_private ? 'Privé' : 'Public'})`;

      const actionBtn = document.createElement('button');
      actionBtn.className = 'btn btn-small';
      if (g.isMember) {
        actionBtn.textContent = 'Quitter';
        actionBtn.onclick = () => emitAction({ sender: currentUser, group: g.name, action: 'leave' });

        const opt = document.createElement('option');
        opt.value = g.name;
        opt.textContent = `#${g.name}`;
        groupDestEl.appendChild(opt);
      } else {
        actionBtn.textContent = 'Rejoindre';
        actionBtn.className += ' btn-primary';
        actionBtn.onclick = () => emitAction({ sender: currentUser, group: g.name, action: 'join' });
      }

      li.appendChild(label);
      li.appendChild(actionBtn);
      groupsListEl.appendChild(li);
    });
  }

  function emitAction(payload) {
    if (!socket) return;
    debug('socket:emit', payload);
    socket.emit('send', payload);
  }

  function restoreSessionMessages(session) {
    if (!session || !Array.isArray(session.messages)) return;
    session.messages.forEach((m) => {
      if (m.kind === 'private') {
        appendMessage({ kind: 'private', title: `[PRIVÉ Restauré] ${m.sender} -> ${m.recipient}`, text: m.content, timestamp: m.created_at });
      } else if (m.kind === 'group') {
        appendMessage({ kind: 'group', title: `[#${m.group_name} Restauré] ${m.sender}`, text: m.content, timestamp: m.created_at });
      } else {
        appendMessage({ kind: 'broadcast', title: `[Restauré] ${m.sender}`, text: m.content, timestamp: m.created_at });
      }
    });
  }

  function connectAndLogin(username) {
    loginError.classList.add('hidden');
    socket = window.io();

    socket.on('connect', () => {
      debug('ws:open', socket.id);
      setOnlineState(true);
      emitAction({ sender: username, action: 'client-hello' });
    });

    socket.on('disconnect', () => {
      debug('ws:close');
      setOnlineState(false);
    });

    socket.on('connect_error', (err) => {
      debug('ws:error', err);
      setOnlineState(false);
    });

    socket.on('message', (data) => {
      debug('socket:recv', data);

      if (data.action === 'server-hello' || data.event === 'user.connected') {
        currentUser = data.username || username;
        currentUserEl.textContent = currentUser;
        loginScreen.classList.add('hidden');
        chatScreen.classList.remove('hidden');
        timelineEl.innerHTML = '';
        renderUsers(data.users);
        renderGroups(data.groups);
        restoreSessionMessages(data.session);
        appendMessage({ kind: 'system', title: 'Système', text: data.msg, timestamp: data.timestamp });
        showToast(`Connecté en tant que ${currentUser}`, 'success');
        return;
      }

      if (data.event === 'user.connectionFailed') {
        loginError.textContent = data.msg;
        loginError.classList.remove('hidden');
        socket.disconnect();
        return;
      }

      if (data.action === 'server-notify-join') {
        renderUsers(data.users);
        appendMessage({ kind: 'system', title: 'Connexion', text: data.msg, timestamp: data.timestamp });
        showToast(data.msg);
        return;
      }

      if (data.action === 'server-notify-leave') {
        renderUsers(data.users);
        appendMessage({ kind: 'system', title: 'Déconnexion', text: data.msg, timestamp: data.timestamp });
        showToast(data.msg);
        return;
      }

      if (data.action === 'server-list-response' && data.users) {
        renderUsers(data.users);
        return;
      }

      if (data.action === 'server-broadcast') {
        appendMessage({ kind: 'broadcast', title: data.sender, text: data.msg, timestamp: data.timestamp });
        return;
      }

      if (data.action === 'server-send') {
        appendMessage({ kind: 'private', title: `[PRIVÉ] ${data.sender} → ${data.dest}`, text: data.msg, timestamp: data.timestamp });
        return;
      }

      if (data.action === 'gbroadcast') {
        appendMessage({ kind: 'group', title: `[#${data.group}] ${data.sender}`, text: data.msg, timestamp: data.timestamp });
        return;
      }

      if (data.action === 'groups' || data.action === 'cgroupe' || data.action === 'join') {
        if (data.groups) renderGroups(data.groups);
        if (data.msg) appendMessage({ kind: 'system', title: 'Groupes', text: data.msg, timestamp: data.timestamp });
        if (data.action === 'join' && Array.isArray(data.messages)) {
          data.messages.forEach((m) => appendMessage({ kind: 'group', title: `[#${data.group}] ${m.sender}`, text: m.msg, timestamp: m.timestamp }));
        }
        return;
      }

      if (data.action === 'group-invited' || data.action === 'group-created' || data.action === 'leave') {
        emitAction({ sender: currentUser, action: 'groups' });
        if (data.msg) {
          appendMessage({ kind: 'system', title: 'Groupes', text: data.msg, timestamp: data.timestamp });
          showToast(data.msg);
        }
        return;
      }

      if (data.action === 'session-download' && data.session) {
        const blob = new Blob([JSON.stringify(data.session, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `session-${currentUser}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Session téléchargée en JSON', 'success');
        return;
      }

      if (data.action === 'server-quit') {
        socket.disconnect();
        chatScreen.classList.add('hidden');
        loginScreen.classList.remove('hidden');
        return;
      }

      if (data.type === 'error' || data.status === 'error') {
        appendMessage({ kind: 'error', title: 'Erreur', text: data.msg || data.message, timestamp: data.timestamp });
        showToast(data.msg || data.message, 'error');
        return;
      }

      if (data.msg) {
        appendMessage({ kind: 'system', title: 'Info', text: data.msg, timestamp: data.timestamp });
        showToast(data.msg, 'success');
      }
    });
  }

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = usernameInput.value.trim();
    if (name) connectAndLogin(name);
  });

  document.getElementById('broadcast-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('broadcast-input');
    const msg = input.value.trim();
    if (!msg) return;
    emitAction({ sender: currentUser, msg, action: 'client-broadcast' });
    input.value = '';
  });

  document.getElementById('private-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const dest = privateDestEl.value;
    const input = document.getElementById('private-input');
    const msg = input.value.trim();
    if (!dest || !msg) return showToast('Sélectionnez un destinataire et tapez un message', 'error');
    emitAction({ sender: currentUser, dest, msg, action: 'client-send' });
    input.value = '';
  });

  document.getElementById('group-msg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const group = groupDestEl.value;
    const input = document.getElementById('group-msg-input');
    const msg = input.value.trim();
    if (!group || !msg) return showToast('Rejoignez/sélectionnez un groupe d\'abord', 'error');
    emitAction({ sender: currentUser, group, msg, action: 'gbroadcast' });
    input.value = '';
  });

  document.getElementById('create-group-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const nameInput = document.getElementById('new-group-name');
    const isPrivate = document.getElementById('new-group-private').checked;
    const group = nameInput.value.trim();
    if (!group) return;
    emitAction({ sender: currentUser, group, isPrivate, action: 'cgroupe' });
    nameInput.value = '';
  });

  document.getElementById('invite-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const group = document.getElementById('invite-group').value.trim();
    const dest = document.getElementById('invite-user').value.trim();
    if (group && dest) emitAction({ sender: currentUser, group, dest, action: 'invite' });
  });

  document.getElementById('btn-refresh-users').addEventListener('click', () => emitAction({ sender: currentUser, action: 'client-list-clients' }));
  document.getElementById('btn-refresh-groups').addEventListener('click', () => emitAction({ sender: currentUser, action: 'groups' }));
  document.getElementById('btn-save-session').addEventListener('click', () => emitAction({ sender: currentUser, action: 'session-save' }));
  document.getElementById('btn-download-session').addEventListener('click', () => emitAction({ sender: currentUser, action: 'session-download' }));
  document.getElementById('btn-delete-session').addEventListener('click', () => emitAction({ sender: currentUser, action: 'session-delete' }));
  document.getElementById('btn-logout').addEventListener('click', () => {
    emitAction({ sender: currentUser, action: 'client-quit' });
    chatScreen.classList.add('hidden');
    loginScreen.classList.remove('hidden');
  });
})();
