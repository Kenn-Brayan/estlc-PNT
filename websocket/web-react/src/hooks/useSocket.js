// web-react/src/hooks/useSocket.js
// Gère le cycle de vie Socket.IO : connexion, échange de clés ECDH, envoi chiffré et journal brut.
// Utilise crypto.js et logger.js ; App.jsx fournit showToast et messageHandlerRef.
import { useCallback, useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';
import { debug, isDebugEnabled } from '../logger.js';
import { createClientKeyPair, decryptClientPayload, encryptClientPayload, deriveClientAesKey, ENCRYPTION_ENABLED } from '../crypto.js';

const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;

export function useSocket({ user, showToast, messageHandlerRef, setOnlineUsers, setLoginError }) {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [encryptionReady, setEncryptionReady] = useState(false);
  const [rawEvents, setRawEvents] = useState([]);
  const debugEnabled = isDebugEnabled();
  const aesKeyRef = useRef(null);
  const clientKeyPairRef = useRef(null);
  const credentialsRef = useRef(null);

  const logRaw = useCallback((direction, event, payload, decryptedPayload = payload) => {
    if (!debugEnabled) return;
    const sanitize = (value, decrypted = false) => {
      if (Array.isArray(value)) return value.map((item) => sanitize(item, decrypted));
      if (!value || typeof value !== 'object') return value;
      return Object.fromEntries(Object.entries(value).map(([field, item]) => [
        field,
        field === 'password' && (decrypted || typeof item === 'string')
          ? '[REDACTED]'
          : sanitize(item, decrypted)
      ]));
    };
    const item = {
      id: `${Date.now()}-${Math.random()}`,
      time: new Date().toLocaleTimeString([], { hour12: false }),
      direction,
      event,
      json: JSON.stringify(sanitize(payload)),
      decrypted: JSON.stringify(sanitize(decryptedPayload, true))
    };
    setRawEvents((current) => [...current, item]);
  }, [debugEnabled]);

  const send = useCallback(async (payload) => {
    if (!socket?.connected) {
      showToast('Connexion indisponible. Réessayez dans un instant.', 'error');
      return false;
    }
    if (ENCRYPTION_ENABLED && !aesKeyRef.current) {
      showToast('Échange de clés non terminé.', 'error');
      return false;
    }
    try {
      const networkPayload = await encryptClientPayload(aesKeyRef.current, payload);
      logRaw('out', 'send', networkPayload, payload);
      debug('socket:send', networkPayload);
      socket.emit('send', networkPayload);
      return true;
    } catch (error) {
      debug('socket:encrypt-error', error.message);
      showToast('Impossible de chiffrer le message.', 'error');
      return false;
    }
  }, [socket, logRaw, showToast]);

  const connect = useCallback((credentials) => {
    credentialsRef.current = credentials;
    const client = io(socketUrl, { transports: ['websocket', 'polling'], reconnection: true, reconnectionAttempts: Infinity });
    debug('connection:creating', { url: socketUrl, user: credentials.username });
    setSocket(client);
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const onConnect = async () => {
      debug('connection:open', socket.id);
      setConnected(false);
      setReconnecting(Boolean(user));
      try {
        const keyPair = await createClientKeyPair();
        clientKeyPairRef.current = keyPair.pair;
        if (ENCRYPTION_ENABLED) {
          socket.emit('key-exchange', { publicKey: keyPair.publicKey });
        } else {
          socket.emit('key-exchange', { publicKey: keyPair.publicKey });
        }
      } catch (error) {
        debug('key-exchange:error', error.message);
        showToast('Échec de l’échange de clés.', 'error');
      }
    };
    const onKeyExchange = async (data) => {
      try {
        aesKeyRef.current = ENCRYPTION_ENABLED
          ? await deriveClientAesKey(clientKeyPairRef.current, data.publicKey)
          : null;
        setEncryptionReady(ENCRYPTION_ENABLED);
        setConnected(true);
        setReconnecting(false);
        const credentials = credentialsRef.current;
        if (credentials) {
          const hello = {
            sender: credentials.username,
            password: credentials.password,
            authMode: credentials.authMode,
            action: 'client-hello'
          };
          const networkPayload = await encryptClientPayload(aesKeyRef.current, hello);
          logRaw('out', 'send', networkPayload, { ...hello, password: '[REDACTED]' });
          socket.emit('send', networkPayload);
        }
      } catch (error) {
        debug('key-exchange:error', error.message);
        setConnected(false);
        showToast('Échec de l’échange de clés.', 'error');
      }
    };
    const onKeyExchangeError = (data) => {
      setEncryptionReady(false);
      setConnected(false);
      showToast(data?.msg || 'Échange de clés refusé.', 'error');
    };
    const onDisconnect = (reason) => {
      debug('connection:close', reason);
      setConnected(false);
      setEncryptionReady(false);
      aesKeyRef.current = null;
      clientKeyPairRef.current = null;
      setOnlineUsers([]);
      if (user) setReconnecting(true);
    };
    const onConnectError = (error) => {
      debug('connection:error', error.message);
      setConnected(false);
      setReconnecting(true);
      setLoginError('Connexion au serveur impossible. Nouvelle tentative en cours…');
    };
    const onReconnectAttempt = (attempt) => {
      setReconnecting(true);
      debug('connection:reconnecting', attempt);
    };
    const onMessage = async (wireData) => {
      try {
        const data = await decryptClientPayload(aesKeyRef.current, wireData);
        messageHandlerRef.current?.(data, wireData);
      } catch (error) {
        debug('socket:decrypt-error', error.message);
        showToast('Message reçu illisible : échec du déchiffrement.', 'error');
      }
    };
    socket.on('connect', onConnect);
    socket.on('key-exchange', onKeyExchange);
    socket.on('key-exchange-error', onKeyExchangeError);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('reconnect_attempt', onReconnectAttempt);
    socket.on('message', onMessage);
    return () => {
      socket.off('connect', onConnect);
      socket.off('key-exchange', onKeyExchange);
      socket.off('key-exchange-error', onKeyExchangeError);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('reconnect_attempt', onReconnectAttempt);
      socket.off('message', onMessage);
    };
  }, [socket, user, send, logRaw, showToast, messageHandlerRef, setOnlineUsers, setLoginError]);

  return {
    socket,
    setSocket,
    connected,
    setConnected,
    reconnecting,
    setReconnecting,
    encryptionReady,
    setEncryptionReady,
    rawEvents,
    setRawEvents,
    credentialsRef,
    aesKeyRef,
    send,
    connect,
    logRaw
  };
}
