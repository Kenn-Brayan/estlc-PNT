# PNT Chat — protocole JSON

Les actions métier des clients passent par l’événement Socket.IO `send` et contiennent un objet JSON. L’échange initial de clés utilise `key-exchange`; les réponses applicatives du serveur sont envoyées par `message`.

## États d’une connexion

Une socket suit ces états :

1. déconnectée ;
2. connectée, échange ECDH en cours ;
3. clé AES établie, utilisateur non identifié ;
4. identifiée après `client-hello` authentifié ;
5. quittée après `client-quit`.

Le serveur refuse toute action avant l'échange ECDH, ainsi que toute action métier avant `client-hello` authentifié.

## Authentification et chiffrement

L'événement Socket.IO `key-exchange` précède `send`. Les deux côtés génèrent une clé ECDH `prime256v1`/P-256 et échangent leur clé publique non compressée encodée en base64. Ils dérivent la clé AES-256 avec SHA-256 du secret ECDH; le secret partagé n'est jamais transmis.

Les contenus sensibles (`password`, `msg`, `content`, `reason`, `message`, `text`) voyagent sous la forme `{ "iv": "...", "data": "..." }`, avec un IV aléatoire de 16 octets par champ et AES-256-CBC. Les champs nécessaires au routage restent en clair. Le serveur déchiffre à la réception puis chiffre chaque réponse avec la clé propre à la connexion destinataire. Une erreur de déchiffrement rejette le message sans déconnecter la socket.

```json
{ "action": "client-hello", "sender": "Alice", "authMode": "login",
  "password": { "iv": "base64...", "data": "base64..." } }
```

Pour créer un compte, `authMode` vaut `create`. La base ne conserve que `password_hash` (bcrypt); aucun mot de passe en clair n'est écrit dans les logs.

Le chiffrement est actif par défaut. `ENCRYPTION=off` permet une comparaison de trafic en clair; il faut configurer le serveur et le frontend (`VITE_ENCRYPTION=off`) dans le même mode.

## Modes de conversation

| Mode | Action client | Action serveur | Destinataires |
|---|---|---|---|
| Broadcast | `client-broadcast` | `server-broadcast` | Tous les utilisateurs connectés |
| Privé | `client-send` | `server-send` | Émetteur et destinataire |
| Groupe | `gbroadcast` | `gbroadcast` | Membres du groupe uniquement |

Un message privé n’est jamais un broadcast. Un message de groupe n’est jamais envoyé à un utilisateur qui n’est pas membre.

## Connexion

```json
{
  "action": "client-hello",
  "sender": "Alice",
  "authMode": "login",
  "password": { "iv": "base64...", "data": "base64..." }
}
```

```json
{
  "type": "notification",
  "action": "server-hello",
  "username": "Alice",
  "users": ["Alice", "Bob"],
  "groups": [],
  "session": { "messages": [], "invitations": [] }
}
```

## Groupes

### Création

```json
{
  "action": "cgroupe",
  "group": "pote",
  "isPrivate": true
}
```

Le créateur devient `owner` et premier membre. `isPrivate: false` crée un groupe public.

### Invitation

```json
{
  "action": "invite",
  "group": "pote",
  "dest": "Brayan"
}
```

Le destinataire reçoit une invitation privée :

```json
{
  "type": "private",
  "action": "group-invited",
  "group": "pote",
  "sender": "Michel",
  "dest": "Brayan",
  "isPrivate": true,
  "invitation": true
}
```

Cette notification est envoyée uniquement au destinataire, dans sa conversation privée avec l'invitant. Elle n'est jamais diffusée dans le broadcast ou un groupe. L'invitation comprend le nom du groupe et les actions Accepter/Refuser côté interface. Un utilisateur invité ne peut envoyer de message au groupe qu'après avoir accepté et rejoint le groupe.

### Acceptation et refus

Accepter une invitation utilise l’action `join` :

```json
{ "action": "join", "group": "pote" }
```

Refuser utilise :

```json
{ "action": "decline-invite", "group": "pote" }
```

Pour un groupe privé, `join` est accepté uniquement si une invitation existe. Un utilisateur non invité ne voit pas le groupe dans sa liste et ne peut pas en lire les messages.

## Gestion des membres

```json
{ "action": "members", "group": "pote" }
```

Réponse :

```json
{
  "action": "members",
  "group": "pote",
  "owner": "Michel",
  "members": ["Michel", "Brayan"]
}
```

Le propriétaire peut utiliser `kick`, `ban` et `unban`. Le serveur vérifie le rôle : l’interface ne constitue pas une frontière de sécurité.

## Sessions

```json
{ "action": "session-save" }
{ "action": "session-download" }
{ "action": "session-delete" }
```

Les messages, groupes, invitations et événements nécessaires sont persistés dans SQLite. Le contenu des messages y est stocké en clair; les mots de passe, eux, ne sont conservés que sous forme de hash bcrypt. Une reconnexion avec le même nom restaure l’état enregistré.

Les limites du chiffrement de transport et les recommandations de déploiement sont décrites dans [SECURITE.md](SECURITE.md).

## Erreurs

```json
{
  "type": "error",
  "status": "error",
  "action": "gbroadcast",
  "msg": "Vous n'êtes pas membre de \"pote\""
}
```

Les validations importantes sont toujours effectuées côté serveur : appartenance, invitation, bannissement, propriétaire, destinataire et contenu non vide.
