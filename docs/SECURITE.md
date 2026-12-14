# Sécurité

Ce document décrit les protections présentes dans PNT Chat et leurs limites. Le chiffrement applicatif ne remplace pas un déploiement réseau sécurisé.

## Mots de passe

- Les mots de passe sont hachés côté serveur avec le module natif `bcrypt` et un coût de 12.
- SQLite conserve le hash dans `users.password_hash`, jamais le mot de passe en clair.
- L'authentification compare le mot de passe fourni au hash avec `bcrypt.compare`.
- Les mots de passe sont nécessaires en mémoire pendant l'authentification. En mode chiffré par défaut, le champ `password` est chiffré avant son transport.
- Les mots de passe ne sont pas écrits dans les logs applicatifs.

Le hachage bcrypt n'est pas réversible et ne chiffre pas les messages.

## Chiffrement des échanges

Par défaut, chaque connexion Socket.IO commence par un échange ECDH sur P-256 (`prime256v1`). Le serveur et le client dérivent une clé AES-256 à partir du secret ECDH avec SHA-256. Les champs sensibles sont chiffrés en AES-256-CBC avec un IV aléatoire de 16 octets par champ. La clé partagée n'est pas envoyée.

Le serveur déchiffre les contenus pour les valider, les router et les enregistrer, puis chiffre les réponses pour les connexions destinataires. Ce n'est donc **pas** un chiffrement de bout en bout contre le serveur.

### Limites importantes

- L'échange ECDH n'est pas authentifié par signature ou certificat. Sans TLS, un attaquant actif sur le réseau pourrait tenter une attaque de type homme du milieu.
- AES-CBC ne fournit pas à lui seul de vérification d'intégrité ou d'authenticité des données.
- `ENCRYPTION=off` désactive le chiffrement de transport applicatif. Les contenus sensibles, y compris les mots de passe, transitent alors en clair.
- Le chiffrement applicatif ne protège pas contre l'accès à un serveur compromis ou aux données après leur déchiffrement.

Pour un déploiement réel, utiliser HTTPS/WSS et un mécanisme d'échange de clés authentifié ainsi qu'un mode de chiffrement authentifié.

## Données conservées

Les hashes de mot de passe sont enregistrés dans SQLite. Les corps de messages privés, Broadcast et de groupe sont, eux, conservés en clair dans la base pour permettre l'historique et la restauration des sessions. Les événements de groupes peuvent également contenir du texte. Protéger le fichier SQLite et ses sauvegardes par des permissions adaptées; ne pas les exposer publiquement.

## Mode debug

Le panneau « Données brutes » de l'interface affiche les paquets réseau et leur contenu déchiffré. Le serveur peut aussi journaliser des payloads déchiffrés avec `DEBUG=true` (les champs mot de passe sont masqués). Ces outils peuvent révéler le contenu des conversations : les réserver au développement sur une machine de confiance et les désactiver en production.
