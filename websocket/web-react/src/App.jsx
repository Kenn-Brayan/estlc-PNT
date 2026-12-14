// web-react/src/App.jsx
// Assemble l'application : état global, hook useSocket, handler de messages et composants.
// Utilise hooks/useSocket.js, handlers/serverMessages.js, components/* et utils.js.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDebugEnabled } from './logger.js';
import { useSocket } from './hooks/useSocket.js';
import { handleServerMessage } from './handlers/serverMessages.js';
import { Login } from './components/Login.jsx';
import { Sidebar } from './components/Sidebar.jsx';
import { ChatWindow } from './components/ChatWindow.jsx';
import { NewChatModal } from './components/NewChatModal.jsx';
import { NewGroupModal } from './components/NewGroupModal.jsx';
import { DebugPanel } from './components/DebugPanel.jsx';
import { ToastStack } from './components/common.jsx';

function App() {
  const [user, setUser] = useState('');
  const [draftUser, setDraftUser] = useState('');
  const [draftPassword, setDraftPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [loginError, setLoginError] = useState('');
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [privateContacts, setPrivateContacts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [messages, setMessages] = useState([]);
  const [selected, setSelected] = useState(null);
  const [unread, setUnread] = useState({});
  const [toasts, setToasts] = useState([]);
  const [rawOpen, setRawOpen] = useState(false);
  const [isMobileConversation, setIsMobileConversation] = useState(false);
  const [groupModal, setGroupModal] = useState(false);
  const [newChatModal, setNewChatModal] = useState(false);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('Tous');
  const debugEnabled = isDebugEnabled();
  const toastCounter = useRef(0);
  const groupInvitesAfterCreate = useRef([]);
  const messageHandlerRef = useRef(null);

  const showToast = useCallback((text, kind = 'info') => {
    const id = ++toastCounter.current;
    setToasts((current) => [...current, { id, text, kind }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4300);
  }, []);

  const {
    socket, setSocket, connected, setConnected, reconnecting, setReconnecting,
    encryptionReady, setEncryptionReady, rawEvents, setRawEvents,
    credentialsRef, aesKeyRef, send, connect, logRaw
  } = useSocket({ user, showToast, messageHandlerRef, setOnlineUsers, setLoginError });

  useEffect(() => {
    messageHandlerRef.current = (data, wireData) => handleServerMessage({
      socket, user, send, showToast, addMessage, rememberContact, logRaw,
      setOnlineUsers, setConnected, setReconnecting, setLoginError, setAuthMode,
      setDraftPassword, setGroups, setPrivateContacts, setMessages, setSelected,
      setIsMobileConversation, setSocket, setUser, setEncryptionReady,
      credentialsRef, groupInvitesAfterCreate
    }, data, wireData);
  });

  const onlineSet = useMemo(() => new Set(onlineUsers), [onlineUsers]);

  const addMessage = useCallback((message) => {
    setMessages((current) => [...current, message]);
    if (message.key && message.key !== selected?.key) {
      setUnread((current) => ({ ...current, [message.key]: (current[message.key] || 0) + 1 }));
    }
  }, [selected]);

  const rememberContact = useCallback((name) => {
    if (!name || name === user) return;
    setPrivateContacts((current) => current.includes(name) ? current : [...current, name]);
  }, [user]);

  const startLogin = (event) => {
    event.preventDefault();
    const name = draftUser.trim();
    if (!name || !draftPassword) return;
    setLoginError('');
    setUser(name);
    setPrivateContacts([]);
    setMessages([]);
    setSelected({ kind: 'broadcast', name: 'Broadcast', key: 'broadcast' });
    connect({ username: name, password: draftPassword, authMode });
  };

  const logout = () => {
    if (socket?.connected) send({ sender: user, action: 'client-quit' });
    else {
      socket?.disconnect();
      setSocket(null);
      setConnected(false);
      setEncryptionReady(false);
      setUser('');
      setDraftPassword('');
      credentialsRef.current = null;
      aesKeyRef.current = null;
    }
  };

  const selectConversation = (conversation) => {
    setSelected(conversation);
    setUnread((current) => ({ ...current, [conversation.key]: 0 }));
    setIsMobileConversation(true);
    if (conversation.kind === 'group' && !conversation.isMember) {
      send({ sender: user, group: conversation.name, action: 'join' });
    }
  };

  const currentMessages = selected
    ? messages.filter((message) => message.type === 'system'
      ? !message.key || message.key === selected.key
      : message.key === selected.key)
    : [];

  const contacts = Array.from(new Set([...privateContacts, ...onlineUsers.filter((name) => name !== user)]));
  const conversationItems = [
    ...contacts.map((name) => ({ kind: 'private', name, key: `private:${name}`, online: onlineSet.has(name) })),
    ...groups.filter((group) => !group.is_private || group.isMember).map((group) => ({
      kind: 'group', name: group.name, key: `group:${group.name}`, isPrivate: Boolean(group.is_private), isMember: Boolean(group.isMember)
    }))
  ].filter((item) => item.name.toLowerCase().includes(search.trim().toLowerCase()))
    .filter((item) => activeFilter === 'Tous'
      || (activeFilter === 'Non lus' && (unread[item.key] || 0) > 0)
      || (activeFilter === 'Favoris' && item.kind === 'private')
      || (activeFilter === 'Groupes' && item.kind === 'group'));

  const getLastMessage = (key) => messages.filter((item) => item.key === key).at(-1);

  const createGroup = ({ name, isPrivate, members }) => {
    groupInvitesAfterCreate.current = members;
    return send({ sender: user, group: name, isPrivate, action: 'cgroupe' });
  };

  if (!user) {
    return (
      <Login
        draftUser={draftUser} setDraftUser={setDraftUser}
        draftPassword={draftPassword} setDraftPassword={setDraftPassword}
        authMode={authMode} setAuthMode={setAuthMode} setLoginError={setLoginError}
        loginError={loginError} onSubmit={startLogin} toasts={toasts}
      />
    );
  }

  return (
    <main className={`app-shell ${isMobileConversation ? 'mobile-thread-open' : ''}`}>
      <Sidebar
        user={user} connected={connected} encryptionReady={encryptionReady}
        groups={groups} onlineUsers={onlineUsers} send={send}
        selected={selected} unread={unread}
        conversationItems={conversationItems} getLastMessage={getLastMessage}
        onSelectConversation={selectConversation}
        onNewChat={() => setNewChatModal(true)}
        onNewGroup={() => setGroupModal(true)}
        onOpenDebug={() => setRawOpen(true)}
        onLogout={logout}
        search={search} setSearch={setSearch}
        activeFilter={activeFilter} setActiveFilter={setActiveFilter}
      />
      <ChatWindow
        reconnecting={reconnecting} selected={selected} user={user} connected={connected}
        currentMessages={currentMessages} onlineSet={onlineSet} onlineUsers={onlineUsers}
        send={send} showToast={showToast} onBack={() => setIsMobileConversation(false)}
      />
      <NewChatModal
        open={newChatModal} onClose={() => setNewChatModal(false)}
        onlineUsers={onlineUsers} user={user} onlineSet={onlineSet}
        onSelect={selectConversation}
      />
      <NewGroupModal
        open={groupModal} onClose={() => setGroupModal(false)}
        onlineUsers={onlineUsers} user={user} onCreateGroup={createGroup}
      />
      {debugEnabled && <DebugPanel open={rawOpen} onClose={() => setRawOpen(false)} rawEvents={rawEvents} setRawEvents={setRawEvents} showToast={showToast} />}
      <ToastStack toasts={toasts} />
    </main>
  );
}

export default App;
