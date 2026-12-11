# Schéma de base de données SQLite — TD6

## Modèle Entité-Association (Mermaid)

```mermaid
erDiagram
    users ||--o{ group_members : "appartient"
    users ||--o{ group_invitations : "est invité"
    users ||--o{ group_banned : "est banni"
    users ||--o| sessions : "sauvegarde"
    groups ||--o{ group_members : "contient"
    groups ||--o{ group_invitations : "émet"
    groups ||--o{ group_banned : "exclut"
    groups ||--o{ group_events : "enregistre"
    groups ||--o{ messages : "reçoit"

    users {
        TEXT username PK
        TEXT created_at
        TEXT last_seen
    }
    groups {
        TEXT name PK
        TEXT owner
        INTEGER is_private
        TEXT created_at
    }
    group_members {
        TEXT group_name PK
        TEXT username PK
        TEXT joined_at
    }
    group_invitations {
        TEXT group_name PK
        TEXT username PK
        TEXT invited_by
        TEXT created_at
    }
    group_banned {
        TEXT group_name PK
        TEXT username PK
        TEXT reason
        TEXT banned_at
    }
    group_events {
        INTEGER id PK
        TEXT group_name
        TEXT event
        TEXT actor
        TEXT target
        TEXT reason
        TEXT message
        TEXT created_at
    }
    messages {
        INTEGER id PK
        TEXT sender
        TEXT recipient
        TEXT group_name
        TEXT kind
        TEXT content
        TEXT created_at
    }
    sessions {
        TEXT username PK
        TEXT snapshot_json
        TEXT updated_at
    }
```
