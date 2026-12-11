# TD6



## PART I - Extension de votre application de tchat

1. Prendre en charge la création de groupes privés et publiques. Cela implique de développer et d'appliquer les modifications nécessaires, comme par example, modifier en conséquence la spécification des messages. De plus, un utilisateur ne peut rejoindre un groupe que si ce dernier est invité, cela implique ainsi de rajouter de nouveaux messages pour gérer les invitations. Donner la spécification des messages envoyés par le client, et des réponses par le serveur.

2. Utiliser une base de données `sqlite`, en particulier le module `sqlite3`, pour stocker toutes les données relatives au bon fonctionnement du `tchat`. En particulier, les messages envoyés de tous les utilisateurs, tous les évènements survenus dans les groupes, tous les groupes crées, tous les messages échangés dans les groupes, ...
Ainsi si un utilisateur, se déconnecte et se reconnecte, ce dernier devrait retrouver sa session telle quelle !

3. Donner le schéma de votre base de données. 

3. Ajouter les commandes/messages pour permettre à l'utilisateur de sauvegarder, supprimer, télécharger sa session. Donner la spécification des messages envoyés par le client, et des réponses par le serveur.


## PART II - Rebuilding your entire tchat application with the websocket protocol.

The main aim of this part is to rebuild your entire *tchat* application with the *websocket* protocol.

> You can use the node.js library named
[socket.io](https://socket.io) either for the client and server side.

> Both the client and the server are developed using node.js. Note that the client is not running inside a web browser but **must be** a command line application.

1. You can have a look to the main [documentation](https://socket.io/docs/) to have details of the library.

1. In your project directory you should have at least to directory, one for client-side and one another for the server side of the application.

> In the directory dedicated to the code of the **client**, you must install the client side of the socket.io library. For example: ```npm install socket.io-client```

> In the directory dedicated to the code of the **server**, you must install the server side of the socket.io library. For example: ```npm install socket.io```

>  You may have a look to bootstrap code to have an idea of how you can integrate socket.io in your application. 
To this end, look the following code example for the client [socket.io client](websocket/client), and for the server [socket.io server](websocket/server); 

> Clients and servers must be interoperables. To this end we define the format of each exchange messages. **All messages exchanged between clients and servers must be in a Json format**. Specifications for message requests are given, you must give your specification for message responses. Specification for message responses must be the same for all groups.

Il est également possible de développer le client non seulement avec Socket.IO, mais aussi directement avec WebSocket.  

## WebSocket vs Socket.IO

### WebSocket
- Protocole standard du Web (RFC 6455)
- Supporté nativement par les navigateurs (`new WebSocket(url)`)
- Communication bidirectionnelle persistante
- Très performant (faible overhead)
- Mais ne fournit **pas nativement** :
  - reconnection automatique  
  - gestion d’événements personnalisés  
  - rooms / broadcast  
  - fallback si WebSocket est bloqué

### Socket.IO
- Une bibliothèque **au-dessus** de WebSocket
- Ajoute des fonctionnalités importantes :
  - reconnection auto
  - gestion d’événements simples (`socket.on(...)`)
  - rooms / namespaces
  - compatibilité élargie grâce aux fallbacks (long polling si nécessaire)
- Moins performant que WebSocket pur (overhead supplémentaire)
- Nécessite un serveur Socket.IO (non compatible avec un serveur WS standard)

## Tableau comparatif

| Critère | WebSocket | Socket.IO |
|--------|-----------|-----------|
| Nature | Protocole standard | Bibliothèque construite sur WS |
| API native dans le navigateur | ✔️ | ❌ (librairie JS nécessaire) |
| Reconnexion automatique | ❌ | ✔️ |
| Gestion des événements | Basique (message unique) | ✔️ Événements personnalisés |
| Rooms / Broadcast | ❌ | ✔️ |
| Fallback si WS bloqué | ❌ | ✔️ (long polling) |
| Compatibilité entre serveurs | Très large | Seulement Socket.IO |

## En résumé
- **WebSocket** = idéal pour un protocole minimal, performant, et standard.  
- **Socket.IO** = idéal pour développer rapidement des applis temps réel robustes avec beaucoup de fonctionnalités intégrées.

## PART III - Building the UI in the Web Browser

L’objectif est de développer une **application web** qui reprend toutes les fonctionnalités du client terminal du projet tchat.  
Le protocole reste identique : **seule l’interface change**.

---

## 1. Choisir le Framework & Initialiser le Projet

Le client Web peut être développé avec n'importe quel framework moderne.  
Vous pouvez utiliser :

- **Next.js** (framework React complet, idéal pour le SSR/SSG et le routing intégré)
- **React** (avec Vite, Create React App ou un boilerplate minimal)
  
### Pourquoi ces frameworks fonctionnent très bien avec WebSocket ou Socket.IO ?

Tous ces frameworks permettent de gérer très facilement :
- l’état de l’application (state)
- les effets (ex. ouverture d’un WebSocket dans un `useEffect`)
- la communication temps réel (Socket.IO ou WebSocket natif)
- les composants réactifs qui se mettent à jour dès qu’un message est reçu

Peu importe le framework choisi, l’approche reste la même :
1. Initialiser la connexion (Socket.IO ou WebSocket)
2. S'abonner aux messages
3. Mettre à jour l’état local → ce qui met automatiquement à jour l’interface
4. Envoyer des messages vers le serveur (chat, commandes, notifications…)

Ces frameworks permettent ainsi une intégration simple, propre et performante pour développer un client temps réel.

## 3. Correspondance Terminal → Interface Web (UI)

Dans la version terminal, l’utilisateur tape des commandes comme par exemple :

> s;david;hello

> b;hello

> ls;

> q;

1. **Dans l’interface web, remplacez ces commandes par des éléments graphiques**

Connexion / nom d’utilisateur

Formulaire de login : champ “Nom” + bouton “Se connecter”.

Après validation, ouverture de la WebSocket et envoi de client-hello.

2. **Envoi de message privé (send)**

Une liste déroulante ou un champ auto-complet pour choisir le destinataire (dest).

Un champ de texte pour le message.

Un bouton “Envoyer en privé”.
→ Sur clic, créez et envoyez un message JSON client-send.

3. **Broadcast**

Un champ de texte “Message général”.

Un bouton “Envoyer à tous”.
→ Sur clic, créez et envoyez client-broadcast.

4. **Liste des clients (list)**

Soit rafraîchissement automatique à chaque notification du serveur.

Soit un bouton “Rafraîchir la liste des clients” qui envoie client-list-clients.

5. **Quitter (quit)**

Un bouton “Se déconnecter” qui envoie client-quit.

Après la réponse du serveur, fermez proprement la WebSocket et revenez à l’écran de login.  

6. **Ajouter la correspondance pour toutes les autres fonctions**

Pour résumer:

| Fonction      | Terminal        | Web (UI)                        |
| ------------- | --------------- | ------------------------------- |
| Connexion     | `--name david`  | Formulaire login                |
| Message privé | `s;alice;hello` | Destinataire + input message    |
| Broadcast     | `b;hello`       | Bouton “Envoyer à tous”         |
| Liste clients | `ls;`           | Liste auto ou bouton rafraîchir |
| Quitter       | `q;`            | Bouton “Déconnexion”            |

## 4. Gestion des notifications (join / leave)

Le serveur doit envoyer des messages spécifiques quand un utilisateur se connecte ou se déconnecte. Par exemple :

- **Notification de connexion :**

{
  "action": "server-notify-join",
  "sender": "alice",
  "msg": "alice joined the chat"
}


- **Notification de déconnexion :**

{
  "action": "server-notify-leave",
  "sender": "bob",
  "msg": "bob left the chat"
}


Dans votre code front :

Sur réception de ces messages, ajoutez une entrée dans la liste de notifications (ou dans la timeline, avec un style différent).

Mettez à jour la liste des clients connectés (soit en recalculant à partir d’un server-list-response, soit en ajoutant/supprimant le nom directement).

## 5. Système de debug côté navigateur

Évitez console.log dispersés :

Créez un petit wrapper debug() de log (ex. logger.js) 

Utilisez debug() à la place de console.log pour tracer :

 - Ouverture / fermeture de WebSocket
 - Messages envoyés et reçus
 - Erreurs

Activez/désactivez le debug avec une variable d’environnement (ex. DEBUG=true).

## 6. Améliorations de l’interface

Comme pour la version terminal où vous pouvez utiliser chalk, Inquirer, blessed, vous pouvez enrichir l’interface web avec :

Couleurs et thèmes : CSS / Tailwind / Material UI / Bootstrap

### Composants d’UI avancés :

Vous pouvez améliorer le rendu graphique de votre client en utilisant des frameworks de composants react:

React : MUI, Chakra UI, Ant Design

Vue : Vuetify, Element Plus

Notifications visuelles :

Toasts (ex. react-toastify, vue-toastification) pour les messages “alice joined”, “bob left”, erreurs, etc.

### UX :

Il est également possible d'améliorer encore plus l'interactivité avec votre client par exemple en ajoutant des fonctionnalités: 

- Indicateur de connexion (online/offline)

- Affichage du nombre d’utilisateurs connectés

- Scroll automatique vers le bas quand un nouveau message arrive
