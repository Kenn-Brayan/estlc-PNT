# Interface React PNT Chat

L'interface utilise le serveur Socket.IO TD6, par défaut sur `http://localhost:3636`.

Les nouveaux utilisateurs choisissent « Créer un compte »; les comptes existants utilisent leur nom et mot de passe. L'authentification est précédée d'un échange ECDH P-256. Par défaut, les contenus sensibles sont chiffrés en AES-256-CBC. Pour une démonstration volontairement en clair, lancer serveur et interface avec `ENCRYPTION=off`; le script `lancer.sh` transmet automatiquement ce réglage à Vite.

```sh
cd websocket/server
npm start
```

Dans un autre terminal :

```sh
cd websocket/web-react
npm install
npm run dev
```

Ouvrir `http://localhost:5173`. Le proxy Vite transmet `/socket.io` au serveur local. Pour un serveur différent, définir `VITE_SOCKET_URL` au démarrage de Vite.

Par défaut, le panneau « Données brutes » est masqué. Pour activer l'interface de diagnostic, démarrer Vite avec `VITE_DEBUG=true` ou ajouter `?debug=1` à l'URL (par exemple `http://localhost:5173/?debug=1`). En mode debug, le menu ⋮ donne accès aux deux colonnes de données réseau et déchiffrées. Le logger de la console `debug()` n'écrit que lorsque `DEBUG=true` est défini au démarrage.

Depuis la racine du projet, le script `./lancer.sh` démarre automatiquement le serveur Socket.IO sur le port `3636` et l'interface React sur le port `5173`. Les ports sont configurables avec `PORT` et `WEB_PORT`.

Pour créer un compte dans le client terminal :

```sh
cd websocket/client
node client.js --host localhost --port 3636 --register
```

Sans `--register`, le client terminal tente une connexion à un compte existant. Dans le panneau « Données brutes », le mot de passe est masqué dans la colonne déchiffrée.
