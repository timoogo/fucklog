# FuckLog — MVP fonctionnel local

Utiliser exclusivement des données de test : cette version n'est pas validée pour une ouverture publique ni pour des témoignages réels. Elle utilise une base SQLite locale non chiffrée, y compris pour les pièces. Ne pas exposer le serveur au réseau.

## Démarrage

Prérequis : pnpm 11.21.0 (il télécharge lui-même Node 24.24.0). Depuis le dépôt :

```sh
git config core.hooksPath .githooks
pnpm install --frozen-lockfile
pnpm exec next dev --hostname 127.0.0.1
```

Ouvrir http://localhost:3000. Au premier lancement, la base `.local-data/fucklog.sqlite` est créée (dossier ignoré par Git) avec quatre dossiers fictifs déjà publiés. Pour repartir de zéro : arrêter le serveur et supprimer `.local-data/`.

Version de production locale : `pnpm build && pnpm start --hostname 127.0.0.1`.

## Comptes de test

| Rôle | Adresse | Mot de passe |
|---|---|---|
| Administrateur | `admin@fucklog.local` | `FuckLog-local-2026!` |
| Contributeur | `test@fucklog.local` | `FuckLog-test-2026!` |

Tout nouveau compte créé depuis « Créer un compte » est contributeur ; un administrateur peut le nommer administrateur depuis `/admin`.

## Parcours

1. « Mon espace » ou « Contribuer » → « Créer un compte », puis se connecter.
2. « Créer un dossier » : titre, description, organisme, catégorie, date, ville et coordonnées approximatives (ex. 48.86 / 2.35 pour Paris), puis « Enregistrer ». Le brouillon reste privé et modifiable.
3. Ajouter des preuves (PNG, JPEG, WebP, PDF, texte, Word ; 5 Mo maximum) et la chronologie : faits, démarches et réclamations, réponses de l'organisme, résolution.
4. « Soumettre à la modération ».
5. Se déconnecter, se connecter en administrateur : `/admin` liste les dossiers à examiner. Ouvrir le dossier, consulter les preuves, modifier si besoin, puis « Approuver et publier » ou « Refuser » avec un motif (renvoyé au contributeur, qui peut corriger et resoumettre). Un dossier publié peut être retiré.
6. Le dossier apparaît dans Dossiers, Data et Carte, avec les filtres existants. Sa page publique propose un message X modifiable et « Partager sur X ».

`/admin` permet aussi de gérer les organismes et catégories proposés à la saisie, et les utilisateurs (désactivation, rôle). `/compte` permet de changer son mot de passe.

## Ce qui est public

Titre, description, organisme, catégorie, date de l'incident, ville, position arrondie (environ 10 km), type et date des démarches et réponses, et le fait que des pièces existent. Les pièces, les descriptions de la chronologie, l'adresse du contributeur, les brouillons et les dossiers en attente ou refusés ne sont jamais exposés. Ne saisir aucune information personnelle ni donnée réelle.

## Agents et API

Une API REST (`/api/v1`) et un serveur MCP (`/api/mcp`) permettent à des scripts et à des agents IA de créer et compléter des dossiers au nom d'un compte, en brouillon. Désactivés par défaut : connectez-vous en administrateur, puis **Administration → Agents et API** (`/admin/debug`) pour les activer et générer une clé. Le serveur n'écoute que sur `127.0.0.1`.

Documentation technique (en anglais) : [`docs/agent-gateway.md`](docs/agent-gateway.md).

## Vérifications

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build
```

Les tests E2E utilisent une base temporaire, jamais `.local-data/`. Limites connues : voir `docs/technical-decisions.md` (section « MVP fonctionnel local »).
