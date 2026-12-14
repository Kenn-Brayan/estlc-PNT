// websocket/web/app.js
(function () {
  const { debug, isDebugEnabled, setDebug } = window.ChatLogger;

  let socket = null;
  let currentUser = '';
  let onlineUsers = [];
  let visibleGroups = [];
  let selectedConversation = 'all';
  let conversationFilter = 'all';
  let conversationSearch = '';
  let logoutTimer = null;
  let loggingOut = false;
  let notificationSoundAt = 0;
  let audioContext = null;
  const unreadConversations = new Set();
  const favoriteConversations = new Set();
  const invitationStates = new Map();
  const privateContacts = new Set();
  let messageHistory = [];

  const loginScreen = document.getElementById('login-screen');
  const chatScreen = document.getElementById('chat-screen');
  const loginForm = document.getElementById('login-form');
  const usernameInput = document.getElementById('username-input');
  const loginError = document.getElementById('login-error');
  const loginButton = document.querySelector('#login-form button[type="submit"]');

  const statusIndicator = document.getElementById('status-indicator');
  const statusText = document.getElementById('status-text');
  const currentUserEl = document.getElementById('current-user');
  const usersCountEl = document.getElementById('users-count');
  const usersListEl = document.getElementById('users-list');
  const groupsListEl = document.getElementById('groups-list');
  const privateDestEl = document.getElementById('private-dest');
  const groupDestEl = document.getElementById('group-dest');
  const timelineEl = document.getElementById('timeline');
  const threadTitleEl = document.getElementById('thread-title');
  const threadStatusEl = document.querySelector('.thread-status');
  const broadcastModeButton = document.getElementById('broadcast-mode');
  const notificationBar = document.getElementById('notification-bar');
  const groupManage = document.getElementById('group-manage');
  const groupOwnerEl = document.getElementById('group-owner');
  const groupMembersEl = document.getElementById('group-members');
  const toastContainer = document.getElementById('toast-container');
  const debugCheckbox = document.getElementById('debug-checkbox');
  const conversationSearchInput = document.getElementById('conversation-search');
  const memberSearchInput = document.getElementById('member-search');
  const memberChecklist = document.getElementById('member-checklist');
  let newGroupPrivate = null;
  let pendingGroupInvites = [];

  debugCheckbox.checked = isDebugEnabled();
  debugCheckbox.addEventListener('change', () => {
    setDebug(debugCheckbox.checked);
    showToast(`Mode DEBUG ${debugCheckbox.checked ? 'activé' : 'désactivé'}`, 'success');
  });

  document.querySelectorAll('.conversation-tabs button').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.conversation-tabs button').forEach((button) => button.classList.remove('active'));
      tab.classList.add('active');
      const label = tab.textContent.trim();
      conversationFilter = label === 'Groupes' ? 'groups' : label === 'Non lus' ? 'unread' : label === 'Favoris' ? 'favorites' : 'all';
      onlineUsers.filter((user) => user !== currentUser).forEach((user) => privateContacts.add(user));
      renderConversationList();
    });
  });

  broadcastModeButton?.addEventListener('click', () => {
    selectConversation('all');
    renderConversationList();
  });

  document.getElementById('open-group-modal').addEventListener('click', () => {
    pendingGroupInvites = [];
    document.getElementById('group-create-modal').classList.remove('hidden');
    showGroupStep(1);
  });
  document.getElementById('close-group-modal').addEventListener('click', closeGroupModal);
  document.querySelectorAll('[data-group-private]').forEach((button) => {
    button.addEventListener('click', () => {
      newGroupPrivate = button.dataset.groupPrivate === 'true';
      showGroupStep(2);
      document.getElementById('new-group-name').focus();
    });
  });
  document.getElementById('group-step-back-1').addEventListener('click', () => showGroupStep(1));
  document.getElementById('group-step-next-2').addEventListener('click', () => {
    const name = document.getElementById('new-group-name').value.trim();
    if (!name) return showToast('Saisissez un nom de groupe', 'error');
    renderMemberChecklist();
    showGroupStep(3);
  });
  document.getElementById('group-step-back-2').addEventListener('click', () => showGroupStep(2));
  document.getElementById('create-group-submit').addEventListener('click', createGroup);
  memberSearchInput.addEventListener('input', renderMemberChecklist);

  conversationSearchInput?.addEventListener('input', () => {
    conversationSearch = conversationSearchInput.value.trim().toLowerCase();
    renderConversationList();
  });

  function showToast(text, kind = 'info') {
    playNotificationSound();
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function setLoginButton(label, disabled) {
    if (!loginButton) return;
    loginButton.disabled = disabled;
    loginButton.classList.toggle('is-loading', disabled);
    const labelEl = loginButton.querySelector('span');
    if (labelEl) labelEl.textContent = label;
    else loginButton.textContent = label;
  }

  function showGroupStep(step) {
    document.querySelectorAll('.group-step').forEach((element, index) => {
      element.classList.toggle('hidden', index + 1 !== step);
    });
    document.getElementById('group-step-title').textContent = `Nouveau groupe · ${step}/3`;
  }

  function closeGroupModal() {
    document.getElementById('group-create-modal').classList.add('hidden');
    document.getElementById('new-group-name').value = '';
    memberSearchInput.value = '';
    newGroupPrivate = null;
    showGroupStep(1);
  }

  function renderMemberChecklist() {
    memberChecklist.innerHTML = '';
    const search = memberSearchInput.value.trim().toLowerCase();
    onlineUsers.filter((user) => user !== currentUser && user.toLowerCase().includes(search)).forEach((user) => {
      const label = document.createElement('label');
      label.className = 'member-option';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = user;
      const name = document.createElement('span');
      name.textContent = user;
      label.append(checkbox, name);
      memberChecklist.appendChild(label);
    });
    if (!memberChecklist.childElementCount) {
      const empty = document.createElement('p');
      empty.className = 'member-empty';
      empty.textContent = search ? 'Aucun membre trouvé.' : 'Aucun autre utilisateur connecté.';
      memberChecklist.appendChild(empty);
    }
  }

  function createGroup() {
    const group = document.getElementById('new-group-name').value.trim();
    if (!group || newGroupPrivate === null) return;
    pendingGroupInvites = [...memberChecklist.querySelectorAll('input:checked')].map((checkbox) => checkbox.value);
    emitAction({ sender: currentUser, group, isPrivate: newGroupPrivate, action: 'cgroupe' });
    closeGroupModal();
  }

  function showTopNotification(text) {
    if (!notificationBar) return;
    playNotificationSound();
    notificationBar.textContent = text;
    notificationBar.classList.remove('hidden');
    clearTimeout(showTopNotification.timer);
    showTopNotification.timer = setTimeout(() => notificationBar.classList.add('hidden'), 5000);
  }

  function getAudioContext() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    if (!audioContext) audioContext = new AudioContext();
    if (audioContext.state === 'suspended') audioContext.resume();
    return audioContext;
  }

  function playNotificationSound() {
    try {
      const now = Date.now();
      if (now - notificationSoundAt < 120) return;
      notificationSoundAt = now;
      const context = getAudioContext();
      if (!context) return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(520, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(700, context.currentTime + 0.1);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.035, context.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.16);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.17);
    } catch (error) {
      debug('audio:notification-unavailable', error);
    }
  }

  function completeLogout() {
    clearTimeout(logoutTimer);
    logoutTimer = null;
    loggingOut = false;
    if (socket) socket.disconnect();
    socket = null;
    currentUser = '';
    chatScreen.classList.add('hidden');
    loginScreen.classList.remove('hidden');
    document.getElementById('btn-logout').disabled = false;
    usernameInput.value = '';
    usernameInput.focus();
  }

  function playSendSound() {
    try {
      const context = getAudioContext();
      if (!context) return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(640, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(880, context.currentTime + 0.08);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.045, context.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.12);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.13);
    } catch (error) {
      debug('audio:send-unavailable', error);
    }
  }

  function updateInvitationCards(group, state) {
    invitationStates.set(group, state);
    document.querySelectorAll(`[data-invitation-group="${CSS.escape(group)}"]`).forEach((card) => {
      const accept = card.querySelector('[data-invitation-action="accept"]');
      const decline = card.querySelector('[data-invitation-action="decline"]');
      if (!accept || !decline) return;
      const resolved = state === 'accepted' || state === 'declined';
      accept.disabled = resolved;
      decline.disabled = resolved;
      if (state === 'accepted') {
        accept.textContent = 'Acceptée';
        decline.textContent = 'Refus désactivé';
      } else if (state === 'declined') {
        accept.textContent = 'Acceptation désactivée';
        decline.textContent = 'Refusée';
      }
    });
  }

  function setOnlineState(isOnline) {
    statusIndicator.classList.toggle('online', isOnline);
    statusIndicator.classList.toggle('offline', !isOnline);
    statusText.textContent = isOnline ? 'Online' : 'Offline';
  }

  function renderMessage({ kind = 'broadcast', title, text, timestamp, invitation }) {
    const card = document.createElement('div');
    card.className = `msg-card ${kind}`;
    if (kind === 'invitation' && invitation) card.dataset.invitationGroup = invitation.group;
    const time = timestamp ? new Date(timestamp).toLocaleTimeString() : new Date().toLocaleTimeString();

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    meta.textContent = `${title} • ${time}`;

    const body = document.createElement('div');
    body.textContent = text;

    card.appendChild(meta);
    card.appendChild(body);
    if (kind === 'invitation' && invitation) {
      const actions = document.createElement('div');
      actions.className = 'invitation-actions';
      const accept = document.createElement('button');
      accept.className = 'primary-button small';
      accept.textContent = 'Accepter';
      accept.dataset.invitationAction = 'accept';
      accept.onclick = () => {
        emitAction({ sender: currentUser, group: invitation.group, action: 'join' });
        updateInvitationCards(invitation.group, 'accepted');
      };
      const decline = document.createElement('button');
      decline.className = 'ghost-button';
      decline.textContent = 'Refuser';
      decline.dataset.invitationAction = 'decline';
      decline.onclick = () => {
        emitAction({ sender: currentUser, group: invitation.group, action: 'decline-invite' });
        updateInvitationCards(invitation.group, 'declined');
      };
      actions.append(accept, decline);
      card.appendChild(actions);
      if (invitationStates.has(invitation.group)) updateInvitationCards(invitation.group, invitationStates.get(invitation.group));
    }
    timelineEl.appendChild(card);
    timelineEl.scrollTop = timelineEl.scrollHeight;
  }

  function appendMessage(message) {
    messageHistory.push(message);
    if (message.conversationKey && selectedConversation !== message.conversationKey) unreadConversations.add(message.conversationKey);
    renderConversationList();
    if (!isMessageInConversation(message, selectedConversation)) return;
    renderMessage(message);
  }

  function isMessageInConversation(message, conversation) {
    if (conversation === 'all') return message.kind === 'broadcast' || message.kind === 'broadcast mine';
    return message.conversationKey === conversation;
  }

  function selectConversation(name) {
    selectedConversation = name;
    unreadConversations.delete(name);
    const isBroadcast = name === 'all';
    if (threadTitleEl) threadTitleEl.textContent = isBroadcast ? 'Broadcast général' : name;
    if (threadStatusEl) threadStatusEl.textContent = isBroadcast ? 'Tout le monde peut voir les messages' : name.startsWith('#') ? 'Membres du groupe uniquement' : 'Conversation privée';
    broadcastModeButton?.classList.toggle('active', isBroadcast);
    const inviteForm = document.getElementById('invite-form');
    if (name.startsWith('#')) {
      inviteForm?.classList.add('visible');
      const inviteGroup = document.getElementById('invite-group');
      if (inviteGroup) inviteGroup.value = name.slice(1);
      emitAction({ sender: currentUser, group: name.slice(1), action: 'members' });
      groupManage?.classList.remove('hidden');
    } else {
      inviteForm?.classList.remove('visible');
      groupManage?.classList.add('hidden');
    }
    if (name.startsWith('#')) groupDestEl.value = name.slice(1);
    else if (name !== 'all') privateDestEl.value = name;
    timelineEl.innerHTML = '';
    messageHistory
      .filter((message) => isMessageInConversation(message, selectedConversation))
      .forEach(renderMessage);
    const composerInput = document.getElementById('broadcast-input');
    composerInput.placeholder = isBroadcast ? 'Écrire un message à tout le monde…' : name.startsWith('#') ? `Écrire dans ${name}…` : `Écrire à ${name}…`;
  }

  function renderConversationList() {
    usersListEl.innerHTML = '';
    const items = [
      ...Array.from(new Set([...privateContacts, ...onlineUsers.filter((user) => user !== currentUser)]), (user) => ({ key: user, name: user, kind: 'private' })),
      ...visibleGroups.map((group) => ({ key: `#${group.name}`, name: group.name, kind: 'group' }))
    ];

    items.forEach((item) => {
      if (conversationFilter === 'groups' && item.kind !== 'group') return;
      if (conversationSearch && !item.name.toLowerCase().includes(conversationSearch)) return;
      const messages = messageHistory.filter((message) => message.conversationKey === item.key);
      const latest = messages[messages.length - 1];
      if (conversationFilter === 'unread' && !unreadConversations.has(item.key)) return;
      if (conversationFilter === 'favorites' && !favoriteConversations.has(item.key)) return;
      const li = document.createElement('li');
      li.className = `conversation-row ${selectedConversation === item.key ? 'selected' : ''}`;
      li.dataset.kind = item.kind;
      li.addEventListener('click', () => {
        selectConversation(item.key);
        renderConversationList();
      });

      const avatar = document.createElement('span');
      avatar.className = `conversation-avatar ${item.kind}`;
      avatar.textContent = item.kind === 'group' ? '#' : item.name.slice(0, 1).toUpperCase();
      if (item.kind === 'private') {
        const presence = document.createElement('span');
        presence.className = `presence-dot ${onlineUsers.includes(item.name) ? 'online' : 'offline'}`;
        avatar.appendChild(presence);
      }
      const content = document.createElement('span');
      content.className = 'conversation-content';
      const top = document.createElement('span');
      top.className = 'conversation-top';
      const name = document.createElement('strong');
      name.textContent = item.name;
      const time = document.createElement('time');
      time.textContent = latest?.timestamp ? new Date(latest.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      top.append(name, time);
      const preview = document.createElement('span');
      preview.className = 'conversation-preview';
      preview.textContent = latest?.text || (item.kind === 'group' ? 'Groupe de discussion' : 'En ligne');
      content.append(top, preview);
      const favorite = document.createElement('button');
      favorite.className = `conversation-favorite ${favoriteConversations.has(item.key) ? 'active' : ''}`;
      favorite.textContent = favoriteConversations.has(item.key) ? '★' : '☆';
      favorite.title = 'Ajouter aux favoris';
      favorite.onclick = (event) => {
        event.stopPropagation();
        if (favoriteConversations.has(item.key)) favoriteConversations.delete(item.key);
        else favoriteConversations.add(item.key);
        renderConversationList();
      };
      li.append(avatar, content, favorite);
      if (unreadConversations.has(item.key)) {
        const unread = document.createElement('span');
        unread.className = 'unread-badge';
        unread.textContent = '•';
        unread.setAttribute('aria-label', 'Messages non lus');
        li.appendChild(unread);
      }
      usersListEl.appendChild(li);
    });
  }

  function renderGroupMembers(data) {
    if (!groupManage || !groupOwnerEl || !groupMembersEl) return;
    groupManage.classList.remove('hidden');
    groupOwnerEl.textContent = `Propriétaire : ${data.owner || 'inconnu'}`;
    groupMembersEl.innerHTML = '';
    (data.members || []).forEach((member) => {
      const row = document.createElement('div');
      row.className = 'member-row';
      const label = document.createElement('span');
      label.textContent = `${member}${member === data.owner ? ' · owner' : ' · membre'}`;
      row.appendChild(label);
      if (data.owner === currentUser && member !== currentUser) {
        const actions = document.createElement('span');
        actions.className = 'member-actions';
        const kick = document.createElement('button');
        kick.className = 'ghost-button';
        kick.textContent = 'Expulser';
        kick.onclick = () => emitAction({ sender: currentUser, group: data.group, dest: member, action: 'kick', reason: 'Expulsé par le propriétaire' });
        const ban = document.createElement('button');
        ban.className = 'ghost-button danger';
        ban.textContent = 'Bannir';
        ban.onclick = () => emitAction({ sender: currentUser, group: data.group, dest: member, action: 'ban', reason: 'Banni par le propriétaire' });
        actions.append(kick, ban);
        row.appendChild(actions);
      }
      groupMembersEl.appendChild(row);
    });
  }

  function renderUsers(users) {
    onlineUsers = users || [];
    usersCountEl.textContent = String(onlineUsers.length);
    privateDestEl.innerHTML = '';

    onlineUsers.forEach((u) => {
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
    renderConversationList();
  }

  function renderGroups(groups) {
    visibleGroups = groups || [];
    groupsListEl.innerHTML = '';
    groupDestEl.innerHTML = '';

    visibleGroups.forEach((g) => {
      if (g.is_private && !g.isMember) return;
      const li = document.createElement('li');
      li.className = 'group-avatar';
      const label = document.createElement('span');
      label.className = 'group-avatar-name';
      label.textContent = g.name;
      li.title = `Ouvrir le groupe ${g.name}`;
      li.addEventListener('click', () => selectConversation(`#${g.name}`));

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

      const avatar = document.createElement('span');
      avatar.className = 'group-avatar-image';
      avatar.textContent = g.name.slice(0, 1).toUpperCase();
      li.append(avatar, label, actionBtn);
      groupsListEl.appendChild(li);
    });
    renderConversationList();
  }

  function emitAction(payload) {
    if (!socket) return;
    debug('socket:emit', payload);
    socket.emit('send', payload);
  }

  function restoreSessionMessages(session) {
    if (!session) return;
    (session.messages || []).forEach((message) => {
      if (message.kind === 'private') {
        const contact = message.sender === currentUser ? message.recipient : message.sender;
        if (contact && contact !== currentUser) privateContacts.add(contact);
      }
    });
    (session.invitations || []).forEach((invitation) => {
      if (invitation.invited_by && invitation.invited_by !== currentUser) contacts.add(invitation.invited_by);
    });
    (session.messages || []).forEach((m) => {
      if (m.kind === 'private') {
        const contact = m.sender === currentUser ? m.recipient : m.sender;
        if (contact) privateContacts.add(contact);
        appendMessage({ kind: m.sender === currentUser ? 'private mine' : 'private', conversationKey: m.sender === currentUser ? m.recipient : m.sender, title: `[PRIVÉ Restauré] ${m.sender} -> ${m.recipient}`, text: m.content, timestamp: m.created_at });
      } else if (m.kind === 'group') {
        appendMessage({ kind: m.sender === currentUser ? 'group mine' : 'group', conversationKey: `#${m.group_name}`, title: `[#${m.group_name} Restauré] ${m.sender}`, text: m.content, timestamp: m.created_at });
      } else if (m.kind === 'broadcast') {
        appendMessage({ kind: m.sender === currentUser ? 'broadcast mine' : 'broadcast', conversationKey: 'all', title: `[Restauré] ${m.sender}`, text: m.content, timestamp: m.created_at });
      }
    });
    (session.invitations || []).forEach((invitation) => {
      appendInvitation({
        sender: invitation.invited_by,
        group: invitation.group_name,
        msg: `${invitation.invited_by} vous a invité dans le groupe "${invitation.group_name}"`,
        timestamp: invitation.created_at
      });
    });
  }

  function appendInvitation(data) {
    if (data.sender && data.sender !== currentUser) privateContacts.add(data.sender);
    const message = {
      kind: 'invitation',
      conversationKey: data.sender,
      title: `[PRIVÉ] ${data.sender}`,
      text: `Invitation au groupe « ${data.group} »`,
      timestamp: data.timestamp,
      invitation: { group: data.group }
    };
    messageHistory.push(message);
    renderConversationList();
    if (selectedConversation === 'all') selectConversation(data.sender);
    else if (selectedConversation === data.sender) renderMessage(message);
  }

  function connectAndLogin(username) {
    loginError.classList.add('hidden');
    setLoginButton('Connexion…', true);
    if (socket) socket.disconnect();
    messageHistory = [];
    selectedConversation = 'all';
    if (typeof window.io !== 'function') {
      loginError.textContent = 'Le module de connexion n’est pas chargé. Rechargez la page.';
      loginError.classList.remove('hidden');
      setLoginButton('Entrer dans PNT Chat', false);
      return;
    }
    try {
      socket = window.io({ transports: ['websocket', 'polling'] });
    } catch (error) {
      loginError.textContent = 'Impossible de démarrer la connexion. Vérifiez que le serveur est lancé.';
      loginError.classList.remove('hidden');
      setLoginButton('Entrer dans PNT Chat', false);
      return;
    }

    socket.on('connect', () => {
      debug('ws:open', socket.id);
      setOnlineState(true);
      emitAction({ sender: username, action: 'client-hello' });
    });

    socket.on('disconnect', () => {
      debug('ws:close');
      setOnlineState(false);
      if (loggingOut) completeLogout();
    });

    socket.on('connect_error', (err) => {
      debug('ws:error', err);
      setOnlineState(false);
      loginError.textContent = 'Connexion impossible au serveur. Vérifiez le serveur puis réessayez.';
      loginError.classList.remove('hidden');
      setLoginButton('Entrer dans PNT Chat', false);
    });

    socket.on('message', (data) => {
      debug('socket:recv', data);

      if (data.action === 'server-hello' || data.event === 'user.connected') {
        currentUser = data.username || username;
        currentUserEl.textContent = currentUser;
        loginScreen.classList.add('hidden');
        chatScreen.classList.remove('hidden');
        setLoginButton('Entrer dans PNT Chat', false);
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
        setLoginButton('Entrer dans PNT Chat', false);
        return;
      }

      if (data.action === 'server-notify-join') {
        renderUsers(data.users);
        appendMessage({ kind: 'system', title: 'Connexion', text: data.msg, timestamp: data.timestamp });
        showTopNotification(data.msg);
        showToast(data.msg);
        return;
      }

      if (data.action === 'server-notify-leave') {
        renderUsers(data.users);
        appendMessage({ kind: 'system', title: 'Déconnexion', text: data.msg, timestamp: data.timestamp });
        showTopNotification(data.msg);
        showToast(data.msg);
        return;
      }

      if (data.action === 'server-list-response' && data.users) {
        renderUsers(data.users);
        return;
      }

      if (data.action === 'members') {
        renderGroupMembers(data);
        const owner = data.owner ? ` • propriétaire : ${data.owner}` : '';
        showTopNotification(`Membres de #${data.group} : ${(data.members || []).join(', ')}${owner}`);
        return;
      }

      if (['kick', 'ban', 'unban', 'kicked', 'banned'].includes(data.action)) {
        if (data.msg) showTopNotification(data.msg);
        emitAction({ sender: currentUser, action: 'groups' });
        if (selectedConversation.startsWith('#')) emitAction({ sender: currentUser, group: selectedConversation.slice(1), action: 'members' });
        return;
      }

      if (data.action === 'server-broadcast') {
        appendMessage({ kind: data.sender === currentUser ? 'broadcast mine' : 'broadcast', conversationKey: 'all', title: data.sender, text: data.msg, timestamp: data.timestamp });
        return;
      }

      if (data.action === 'server-send') {
        privateContacts.add(data.sender === currentUser ? data.dest : data.sender);
        appendMessage({ kind: data.sender === currentUser ? 'private mine' : 'private', conversationKey: data.sender === currentUser ? data.dest : data.sender, title: `[PRIVÉ] ${data.sender} → ${data.dest}`, text: data.msg, timestamp: data.timestamp });
        return;
      }

      if (data.action === 'gbroadcast') {
        appendMessage({ kind: data.sender === currentUser ? 'group mine' : 'group', conversationKey: `#${data.group}`, title: `[#${data.group}] ${data.sender}`, text: data.msg, timestamp: data.timestamp });
        return;
      }

      if (data.action === 'groups' || data.action === 'cgroupe' || data.action === 'join') {
        if (data.groups) renderGroups(data.groups);
        if (data.msg) showToast(data.msg, 'success');
        if (data.action === 'cgroupe' && pendingGroupInvites.length) {
          pendingGroupInvites.forEach((dest) => emitAction({ sender: currentUser, group: data.group, dest, action: 'invite' }));
          pendingGroupInvites = [];
        }
        if (data.action === 'join' && Array.isArray(data.messages)) {
          if (data.group) updateInvitationCards(data.group, 'accepted');
          data.messages.forEach((m) => appendMessage({ kind: m.sender === currentUser ? 'group mine' : 'group', conversationKey: `#${data.group}`, title: `[#${data.group}] ${m.sender}`, text: m.msg, timestamp: m.timestamp }));
          selectConversation(`#${data.group}`);
        }
        return;
      }

      if (data.action === 'group-invitation' || (data.action === 'group-invited' && data.invitation)) {
        appendInvitation(data);
        showTopNotification(data.msg);
        showToast(data.msg, 'success');
        return;
      }

      if (data.action === 'group-invited' || data.action === 'group-created' || data.action === 'leave' || data.action === 'invitation-declined') {
        if (data.action === 'invitation-declined' && data.group) updateInvitationCards(data.group, 'declined');
        emitAction({ sender: currentUser, action: 'groups' });
        if (data.msg) showToast(data.msg, 'success');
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
        completeLogout();
        return;
      }

      if (data.type === 'error' || data.status === 'error') {
        if (data.action === 'cgroupe') pendingGroupInvites = [];
        showTopNotification(data.msg || data.message);
        showToast(data.msg || data.message, 'error');
        return;
      }

      if (data.msg) {
        showToast(data.msg, 'success');
      }
    });
  }

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = usernameInput.value.trim();
    if (name) {
      getAudioContext();
      connectAndLogin(name);
    }
  });

  document.getElementById('broadcast-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('broadcast-input');
    const msg = input.value.trim();
    if (!msg) return;
    if (selectedConversation === 'all') {
      emitAction({ sender: currentUser, msg, action: 'client-broadcast' });
    } else if (selectedConversation.startsWith('#')) {
      emitAction({ sender: currentUser, group: selectedConversation.slice(1), msg, action: 'gbroadcast' });
    } else {
      emitAction({ sender: currentUser, dest: selectedConversation, msg, action: 'client-send' });
    }
    playSendSound();
    input.value = '';
  });

  document.getElementById('private-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const dest = privateDestEl.value;
    const input = document.getElementById('private-input');
    const msg = input.value.trim();
    if (!dest || !msg) return showToast('Sélectionnez un destinataire et tapez un message', 'error');
    emitAction({ sender: currentUser, dest, msg, action: 'client-send' });
    playSendSound();
    input.value = '';
  });

  document.getElementById('group-msg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const group = groupDestEl.value;
    const input = document.getElementById('group-msg-input');
    const msg = input.value.trim();
    if (!group || !msg) return showToast('Rejoignez/sélectionnez un groupe d\'abord', 'error');
    emitAction({ sender: currentUser, group, msg, action: 'gbroadcast' });
    playSendSound();
    input.value = '';
  });

  document.getElementById('invite-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const group = document.getElementById('invite-group').value.trim();
    const dest = document.getElementById('invite-user').value.trim();
    if (group && dest) emitAction({ sender: currentUser, group, dest, action: 'invite' });
  });

  document.getElementById('btn-refresh-users').addEventListener('click', () => emitAction({ sender: currentUser, action: 'client-list-clients' }));
  document.getElementById('btn-refresh-groups')?.addEventListener('click', () => emitAction({ sender: currentUser, action: 'groups' }));
  document.getElementById('btn-save-session').addEventListener('click', () => emitAction({ sender: currentUser, action: 'session-save' }));
  document.getElementById('btn-download-session').addEventListener('click', () => emitAction({ sender: currentUser, action: 'session-download' }));
  document.getElementById('btn-delete-session').addEventListener('click', () => emitAction({ sender: currentUser, action: 'session-delete' }));
  document.getElementById('btn-logout').addEventListener('click', () => {
    const activeSocket = socket;
    if (!activeSocket || !activeSocket.connected) return completeLogout();
    loggingOut = true;
    document.getElementById('btn-logout').disabled = true;
    activeSocket.emit('send', { sender: currentUser, action: 'client-quit' });
    logoutTimer = setTimeout(completeLogout, 1200);
  });
})();
