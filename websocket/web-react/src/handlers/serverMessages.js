// web-react/src/handlers/serverMessages.js
// Traduit chaque message Socket.IO déchiffré en mises à jour d'état React.
// Reçoit un ctx fourni par App.jsx (setters, send, showToast, refs partagés).
import { debug } from '../logger.js';

export function handleServerMessage(ctx, data, wireData = data) {
  const {
    socket, user, send, showToast, addMessage, rememberContact, logRaw,
    setOnlineUsers, setConnected, setReconnecting, setLoginError, setAuthMode,
    setDraftPassword, setGroups, setPrivateContacts, setMessages, setSelected,
    setIsMobileConversation, setSocket, setUser, setEncryptionReady,
    credentialsRef, groupInvitesAfterCreate
  } = ctx;

  logRaw('in', 'message', wireData, data);
  debug('socket:message', data);
  if (Array.isArray(data.users)) setOnlineUsers(data.users);

  if (data.action === 'server-hello') {
    setConnected(true);
    setReconnecting(false);
    setLoginError('');
    if (credentialsRef.current) credentialsRef.current.authMode = 'login';
    setAuthMode('login');
    setDraftPassword('');
    setOnlineUsers(data.users || []);
    setGroups((data.groups || []).filter((group) => !group.is_private || group.isMember));
    const restored = [];
    (data.session?.messages || []).forEach((item) => {
      if (item.kind === 'broadcast') {
        restored.push({ id: `restore-${item.id}`, type: 'broadcast', key: 'broadcast', sender: item.sender, text: item.content, timestamp: item.created_at });
      } else if (item.kind === 'private') {
        const peer = item.sender === data.username ? item.recipient : item.sender;
        if (peer && peer !== data.username) {
          setPrivateContacts((current) => current.includes(peer) ? current : [...current, peer]);
          restored.push({ id: `restore-${item.id}`, type: 'private', key: `private:${peer}`, sender: item.sender, recipient: item.recipient, text: item.content, timestamp: item.created_at });
        }
      } else if (item.kind === 'group') {
        restored.push({ id: `restore-${item.id}`, type: 'group', key: `group:${item.group_name}`, group: item.group_name, sender: item.sender, text: item.content, timestamp: item.created_at });
      }
    });
    (data.session?.invitations || []).forEach((invitation) => {
      if (invitation.invited_by && invitation.invited_by !== data.username) {
        setPrivateContacts((current) => current.includes(invitation.invited_by) ? current : [...current, invitation.invited_by]);
        restored.push({
          id: `invite-${invitation.group_name}-${invitation.created_at}`,
          type: 'invitation', key: `private:${invitation.invited_by}`, sender: invitation.invited_by,
          group: invitation.group_name, text: `Invitation au groupe « ${invitation.group_name} »`,
          timestamp: invitation.created_at, pending: true
        });
      }
    });
    setMessages(restored);
    return;
  }
  if (data.action === 'user.connectionFailed') {
    const message = data.msg || 'Connexion refusée.';
    setLoginError(message);
    showToast(message, 'error');
    setConnected(false);
    setEncryptionReady(false);
    setSocket(null);
    setUser('');
    socket?.disconnect();
    return;
  }
  if (data.action === 'server-notify-join' || data.action === 'server-notify-leave') {
    const person = data.user || data.sender;
    const joined = data.action === 'server-notify-join';
    const notice = `${person} ${joined ? 'a rejoint' : 'a quitté'} la discussion`;
    showToast(notice, joined ? 'join' : 'leave');
    addMessage({ id: `${Date.now()}-${Math.random()}`, type: 'system', key: 'broadcast', text: notice, timestamp: data.timestamp });
    return;
  }
  if (data.action === 'server-list-response') {
    setOnlineUsers(data.users || []);
    return;
  }
  if (data.action === 'server-broadcast') {
    addMessage({ id: `${Date.now()}-${Math.random()}`, type: 'broadcast', key: 'broadcast', sender: data.sender, text: data.msg, timestamp: data.timestamp });
    return;
  }
  if (data.action === 'server-send') {
    const peer = data.sender === user ? data.dest : data.sender;
    rememberContact(peer);
    addMessage({ id: `${Date.now()}-${Math.random()}`, type: 'private', key: `private:${peer}`, sender: data.sender, recipient: data.dest, text: data.msg, timestamp: data.timestamp });
    return;
  }
  if (data.action === 'group-invited') {
    const inviter = data.sender;
    rememberContact(inviter);
    addMessage({
      id: `${Date.now()}-${Math.random()}`, type: 'invitation', key: `private:${inviter}`,
      sender: inviter, group: data.group, text: `Invitation au groupe « ${data.group} »`,
      timestamp: data.timestamp, pending: true
    });
    showToast(`${inviter} vous invite dans « ${data.group} »`, 'join');
    return;
  }
  if (data.action === 'gbroadcast') {
    addMessage({ id: `${Date.now()}-${Math.random()}`, type: 'group', key: `group:${data.group}`, group: data.group, sender: data.sender, text: data.msg, timestamp: data.timestamp });
    return;
  }
  if (data.action === 'groups') {
    setGroups((data.groups || []).filter((group) => !group.is_private || group.isMember));
    return;
  }
  if (data.action === 'group-created') {
    send({ sender: user, action: 'groups' });
    showToast(data.msg || `Nouveau groupe public « ${data.group} »`, 'join');
    return;
  }
  if (data.action === 'cgroupe') {
    setGroups((data.groups || []).filter((group) => !group.is_private || group.isMember));
    showToast(data.msg || `Groupe « ${data.group} » créé`, 'success');
    const recipients = groupInvitesAfterCreate.current;
    groupInvitesAfterCreate.current = [];
    recipients.forEach((dest) => send({ sender: user, group: data.group, dest, action: 'invite' }));
    setSelected({ kind: 'group', name: data.group, key: `group:${data.group}`, isPrivate: Boolean(data.isPrivate), isMember: true });
    setIsMobileConversation(true);
    return;
  }
  if (data.action === 'join') {
    setGroups((data.groups || []).filter((group) => !group.is_private || group.isMember));
    const joinedGroup = (data.groups || []).find((group) => group.name === data.group);
    setSelected({ kind: 'group', name: data.group, key: `group:${data.group}`, isPrivate: Boolean(joinedGroup?.is_private), isMember: true });
    setIsMobileConversation(true);
    (data.messages || []).forEach((item) => addMessage({
      id: `${Date.now()}-${Math.random()}`, type: 'group', key: `group:${data.group}`,
      group: data.group, sender: item.sender, text: item.msg, timestamp: item.timestamp
    }));
    showToast(data.msg || `Vous avez rejoint « ${data.group} »`, 'success');
    return;
  }
  if (data.action === 'invitation-declined') {
    setMessages((current) => current.map((item) => item.type === 'invitation' && item.group === data.group ? { ...item, pending: false, declined: true } : item));
    if (data.sender) showToast(data.msg || `${data.sender} a refusé l’invitation`, 'info');
    return;
  }
  if (['group-member-joined', 'group-member-left'].includes(data.action)) {
    addMessage({ id: `${Date.now()}-${Math.random()}`, type: 'system', key: `group:${data.group}`, text: data.msg, timestamp: data.timestamp });
    return;
  }
  if (data.action === 'leave') {
    setGroups((current) => current.filter((group) => group.name !== data.group));
    showToast(data.msg || `Vous avez quitté « ${data.group} »`, 'info');
    setSelected(null);
    setIsMobileConversation(false);
    return;
  }
  if (data.action === 'server-quit') {
    setSocket(null);
    socket?.disconnect();
    setConnected(false);
    setEncryptionReady(false);
    setUser('');
    setDraftPassword('');
    credentialsRef.current = null;
    setSelected(null);
    return;
  }
  if (data.action === 'session-download' && data.session) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data.session, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `session-${user}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('Session exportée.', 'success');
    return;
  }
  if (data.action === 'session-save' || data.action === 'session-delete') {
    showToast(data.msg || 'Opération terminée.', 'success');
    return;
  }
  if (data.type === 'error' || data.status === 'error') {
    showToast(data.msg || data.message || 'Une erreur est survenue.', 'error');
    return;
  }
  if (data.msg) showToast(data.msg, 'info');
}
