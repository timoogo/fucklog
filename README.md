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
2. « Créer un dossier » ouvre la déclaration en cinq étapes, accessibles dans n'importe quel ordre : **Organisme** (recherche par nom, alias ou identifiant X ; un organisme inconnu peut être créé provisoirement), **Incident** (catégorie, conséquences, date, heure facultative, lieu physique, service numérique ou autre), **Récit** (titre et faits obligatoires, précisions facultatives, mots-clés suggérés et modifiables), **Preuves** (images, vidéos, PDF, texte, Word, liens ; privées par défaut, version anonymisée possible), **Validation** (récapitulatif et informations manquantes). Le brouillon est enregistré automatiquement et se reprend plus tard, l'étape courante est conservée dans l'adresse (`?etape=`).
3. « Finaliser le dossier » crée un dossier **privé** : rien n'est publié, rien n'est envoyé sur X ni à l'organisme. La chronologie se complète ensuite : faits, démarches et réclamations, réponses de l'organisme, résolution.
4. « Soumettre à la modération », quand le contributeur le décide.
5. Se déconnecter, se connecter en administrateur : `/admin` liste les dossiers à examiner. Ouvrir le dossier, consulter les preuves, corriger si besoin, puis « Approuver et publier » ou « Refuser » avec un motif (renvoyé au contributeur, qui peut corriger et resoumettre). Un dossier publié peut être retiré.
6. Le dossier apparaît dans Dossiers, Data et Carte, avec les filtres (dont mots-clés et conséquences). Sa page publique propose un message X modifiable et « Partager sur X ».

`/admin` gère les catégories et conséquences proposées à la saisie, et les utilisateurs (désactivation, rôle). `/admin/organismes` gère le catalogue des organismes : création, vérification des propositions, correction, alias, rejet et fusion des doublons. `/compte` permet de changer son mot de passe.

La recherche d'organismes sur X utilise l'API X v2 si la variable d'environnement `X_BEARER_TOKEN` est définie (accès payant chez X) ; sinon, l'interface l'indique et propose un lien de recherche manuelle sur x.com. Elle n'est jamais bloquante.

## Ce qui est public

Titre, description, organisme, catégorie, conséquences, mots-clés, date de l'incident, ville ou nom du service en ligne, position arrondie (environ 10 km), type et date des démarches et réponses, nombre de pièces, et les seules pièces que le contributeur a marquées « publiables ». L'heure, l'adresse, les précisions du lieu, les conséquences détaillées, les attentes, les démarches décrites, les pièces privées (dont tout original doté d'une version anonymisée), les descriptions de la chronologie, l'adresse du contributeur, les brouillons, les dossiers privés et les dossiers en attente ou refusés ne sont jamais exposés. Ne saisir aucune information personnelle ni donnée réelle.

## Agents et API

Une API REST (`/api/v1`) et un serveur MCP (`/api/mcp`) permettent à des scripts et à des agents IA de créer et compléter des dossiers au nom d'un compte, en brouillon. Désactivés par défaut : connectez-vous en administrateur, puis **Administration → Agents et API** (`/admin/debug`) pour les activer et générer une clé. Le serveur n'écoute que sur `127.0.0.1`.

Documentation technique (en anglais) : [`docs/agent-gateway.md`](docs/agent-gateway.md).

## Vérifications

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build
```

Les tests E2E utilisent une base temporaire, jamais `.local-data/`. Limites connues : voir `docs/technical-decisions.md` (section « MVP fonctionnel local »).
