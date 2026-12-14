# FuckLog — prototype fonctionnel local

Utiliser exclusivement des données de test : cette version n'est pas validée pour une ouverture publique ni pour des témoignages réels. Elle utilise une base SQLite locale non chiffrée, y compris les pièces. Ne pas exposer le serveur au réseau.

## Démarrage

Prérequis : Node 24.24.0 et pnpm 11.21.0. Depuis le dépôt :

```sh
pnpm install --frozen-lockfile
pnpm exec next dev --hostname 127.0.0.1
```

Ouvrir http://localhost:3000. Créer un compte contributeur depuis « Mon espace ». Compte administrateur de test initial : `admin@fucklog.local`, mot de passe `FuckLog-local-2026!`. Compte contributeur de test : `test@fucklog.local`, mot de passe `FuckLog-test-2026!`. Changer ces mots de passe depuis les comptes avant toute autre utilisation. Les données sont conservées dans `.local-data/`, ignoré par Git. Une sauvegarde de ce dossier doit être traitée comme sensible.

Pour le parcours : créer et enregistrer un dossier, ajouter une pièce et soumettre ; se déconnecter, se connecter en administrateur, examiner puis approuver ; consulter les vues publiques. Les coordonnées approximatives de la ville sont nécessaires pour placer un point sur la carte.

La publication expose le titre, la description, l'organisme, la catégorie, la ville et des coordonnées arrondies. Ne saisir aucune information personnelle, ni donnée réelle. Les pièces et événements restent privés. L'application n'est pas conçue pour plusieurs machines, un déploiement public ou la protection de données réelles.
