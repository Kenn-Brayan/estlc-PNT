# PNT Chat — protocole JSON

Tous les échanges applicatifs passent par l’événement Socket.IO `send` et contiennent un objet JSON. Les réponses du serveur sont envoyées par l’événement `message`.

## États d’une connexion

Une socket suit ces états :

1. déconnectée ;
2. connectée mais non identifiée ;
3. identifiée après `client-hello` ;
4. quittée après `client-quit`.

Le serveur refuse toute action métier avant `client-hello`.

## Modes de conversation

| Mode | Action client | Action serveur | Destinataires |
|---|---|---|---|
| Broadcast | `client-broadcast` | `server-broadcast` | Tous les utilisateurs connectés |
| Privé | `client-send` | `server-send` | Émetteur et destinataire |
| Groupe | `gbroadcast` | `gbroadcast` | Membres du groupe uniquement |

Un message privé n’est jamais un broadcast. Un message de groupe n’est jamais envoyé à un utilisateur qui n’est pas membre.

## Connexion

```json
{ "action": "client-hello", "sender": "Alice" }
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
  "type": "group-invitation",
  "action": "group-invited",
  "group": "pote",
  "sender": "Michel",
  "dest": "Brayan",
  "isPrivate": true,
  "invitation": true
}
```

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

Les messages, groupes, invitations et événements nécessaires sont persistés dans SQLite. Une reconnexion avec le même nom restaure l’état enregistré.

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
