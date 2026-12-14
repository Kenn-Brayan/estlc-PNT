[![Open in Visual Studio Code](https://classroom.github.com/assets/open-in-vscode-2e0aaae1b6195c2367325f4f02e2d04e9abb55f0b24a779b69b11b9e10269abc.svg)](https://classroom.github.com/online_ide?assignment_repo_id=22044794&assignment_repo_type=AssignmentRepo)

# PNT Chat

Application de messagerie en temps réel avec un serveur Socket.IO, un client terminal et une interface React. Elle prend en charge les messages Broadcast, les conversations privées et les groupes publics ou privés.

## Prérequis

- Node.js et npm
- Bash et `curl` pour le script de lancement

## Installation et lancement

Depuis la racine du projet :

```sh
./lancer.sh
```

Le script installe les dépendances manquantes, démarre le serveur et l'interface, puis ouvre l'application dans le navigateur :

- Interface React : `http://127.0.0.1:5173`
- Serveur Socket.IO : port `3636`

Les ports peuvent être changés avec `WEB_PORT` et `PORT`. Les données SQLite sont stockées dans `data/td6_chat.sqlite` et ce dossier est ignoré par Git.

Pour lancer séparément le serveur et l'interface :

```sh
cd websocket/server
npm install
npm start
```

Dans un autre terminal :

```sh
cd websocket/web-react
npm install
npm run dev
```

## Comptes et client terminal

Dans l'interface, choisissez « Créer un compte » pour créer un compte avec mot de passe, ou « Se connecter » pour utiliser un compte existant.

Pour créer un compte depuis le client terminal :

```sh
cd websocket/client
npm install
node client.js --host localhost --port 3636 --register
```

Sans `--register`, le client terminal se connecte à un compte existant.

## Chiffrement et diagnostic

Le chiffrement des échanges est activé par défaut. Pour lancer volontairement une démonstration en clair :

```sh
ENCRYPTION=off ./lancer.sh
```

Ne désactivez pas le chiffrement sur un réseau non fiable. Pour activer le panneau « Données brutes », démarrez avec `VITE_DEBUG=true` ou ajoutez `?debug=1` à l'URL. Le logger de la console est activé séparément avec `DEBUG=true`. N'activez pas ces options en production.

Voir [docs/PROTOCOL.md](docs/PROTOCOL.md) pour le protocole Socket.IO et [docs/SECURITE.md](docs/SECURITE.md) pour les propriétés et limites de sécurité.

## Tests

```sh
cd websocket/server
npm test
```

Pour vérifier la compilation de l'interface :

```sh
cd websocket/web-react
npm run build
```
