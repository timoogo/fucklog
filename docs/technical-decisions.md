# Décisions techniques

Journal des décisions d'infrastructure. Chaque entrée indique le contexte, la décision et ses conséquences.

Les tickets Linear portent désormais des identifiants `FL-xxx`. Correspondances confirmées : `TIM-160` → `FL-1`, `TIM-161` → `FL-2`, `TIM-173` → `FL-14`. L'ancien identifiant reste indiqué dans les titres, car les branches et les commits existants le portent.

## FL-8 — Architecture cible

**Contexte.** Les choix structurants ont été validés par le responsable produit (FL-8, issue GitHub #14). Le code actuel n'en met aucun en œuvre : c'est un MVP intermédiaire.

| Domaine | MVP actuel | Cible validée |
|---|---|---|
| Persistance | SQLite (`node:sqlite`), migrations par `PRAGMA user_version` | PostgreSQL et Drizzle ORM, migrations versionnées ; PostGIS à étudier ; aucun fournisseur imposé |
| Authentification | Comptes et sessions maison | Better Auth, auto-hébergeable ; identité de connexion séparée de l'identité publique |
| Preuves | BLOB en base, non chiffrés | Stockage privé derrière une interface commune, adaptateurs local et S3 interchangeables ; métadonnées dans PostgreSQL |
| Hébergement | Local uniquement | Architecture portable, fournisseur à décider |

**Restent à préciser** : modalités de connexion et MFA, chiffrement et analyse des fichiers, journalisation, localisation des données, fournisseur d'hébergement.

**Conséquences.** Pas de nouvelle dépendance structurante à SQLite ou à l'authentification maison au-delà des besoins du MVP. La migration fera l'objet de tickets dédiés. Aucune donnée réelle avant qu'elle soit faite et que les exigences de sécurité soient documentées.

## FL-1 (ancien TIM-160) — Versions de Node et pnpm

**Contexte.** `packageManager` déclarait `pnpm@12.3.4` alors que l'installation et le build validés utilisaient pnpm 11.21.0. `pnpm-workspace.yaml` contenait `pmOnFail: ignore`, qui faisait ignorer silencieusement cet écart. Aucune version de Node n'était déclarée (Node 26 en local).

**Décision.**

- `packageManager: pnpm@11.21.0`, `engines.pnpm: 11.21.0`.
- Node **24.24.0** (LTS), version exacte, déclarée à trois endroits qui doivent rester identiques :
  - `devEngines.runtime` (`onFail: download`) : pnpm télécharge ce Node dans `node_modules/.bin/node` et l'utilise pour tous les scripts `pnpm run` / `pnpm exec`, quelle que soit la version de Node installée sur la machine ;
  - `engines.node` : contrôlé à l'installation grâce à `engineStrict: true` ;
  - `.nvmrc` : lu par `actions/setup-node` en CI et par les gestionnaires de versions locaux.
- Suppression de `pmOnFail: ignore`. Avec le comportement par défaut de pnpm 11, une version de pnpm différente de `packageManager` bascule automatiquement sur la version déclarée.

**Vérifications effectuées.**

- `engines.node` différent du runtime → `ERR_PNPM_UNSUPPORTED_ENGINE`, l'installation échoue.
- `packageManager` modifié → pnpm s'exécute dans la version déclarée.
- `pnpm exec node -v` et le `node` résolu par les scripts → `v24.24.0` (Node 26 installé globalement).

## FL-1 (ancien TIM-160) — Dépendances

- Suppression de `cn` : aucun import. `lib/utils.ts` définit sa propre fonction `cn` (clsx + tailwind-merge).
- `shadcn` déplacé en `devDependencies` (CLI de génération de composants, jamais importé à l'exécution), plage `^4.11.0` conservée.

**Diff de `pnpm-lock.yaml`** (environ 160 lignes), entièrement expliqué :

- importers : suppression de `cn`, `shadcn` déplacé de `dependencies` vers `devDependencies` (toujours résolu en 4.19.0), ajout de `node: runtime:24.24.0` ;
- packages : suppression de `cn@0.5.2`, ajout de `node@runtime:24.24.0` (archives officielles nodejs.org par plateforme, avec intégrité) ;
- `ajv-formats@3.0.1` : normalisation des métadonnées par pnpm 11 (déclaration du peer optionnel `ajv`, même résolution `ajv@8.20.0`).

Aucune autre version de paquet n'a changé : l'ensemble des clés `packages` est identique avant et après, à `cn` et `node` près.

## FL-1 (ancien TIM-160) — TypeScript strict

- `strict` était déjà actif. Ajout de `noUncheckedIndexedAccess`, `noImplicitOverride` et `noFallthroughCasesInSwitch`.
- `typescript.ignoreBuildErrors` supprimé de `next.config.mjs` : `next build` échoue désormais sur toute erreur de type.
- Les 9 erreurs révélées par `noUncheckedIndexedAccess` venaient de deux logiques de parsing par index :
  - le parsing de `bbox`, dupliqué dans `filterDossiers` et `IncidentMap`, est factorisé dans `parseBbox()` (`lib/observatory.ts`), qui renvoie un tuple typé ou `null` ;
  - le calcul de la plage d'un mois, déplacé de `components/data-explorer.tsx` vers `monthRange()` dans `lib/observatory.ts` pour être testable.
- Comportement inchangé pour toutes les entrées existantes : les tests de caractérisation, écrits avant le refactoring, passent avant et après.

## FL-1 (ancien TIM-160) — ESLint

- ESLint 10 en flat config (`eslint.config.mjs`) : `eslint-config-next` (core-web-vitals et typescript) et toutes les règles recommandées de `eslint-plugin-jsx-a11y` (Next n'en active que quelques-unes). Next 16 ne fournit plus `next lint` : le script `lint` appelle le CLI ESLint avec `--max-warnings 0`.
- `react/jsx-no-comment-textnodes` : les libellés visibles `// ERREUR`, `// ERREUR 404` et `// PAS ENCORE OUVERT` sont écrits `{'// …'}`. Le texte rendu est identique.
- `react-hooks/set-state-in-effect` dans `IncidentMap` : exception ligne par ligne justifiée. Le constructeur MapLibre lève une exception de façon synchrone quand WebGL est indisponible ; l'effet reporte alors l'état d'un système externe, ce qui est l'usage prévu des effets. Restructurer le composant (ref callback ou détection WebGL via `useSyncExternalStore`) modifierait la sémantique de détection d'erreur : ce choix est laissé à un ticket dédié.

## FL-1 (ancien TIM-160) — Correctifs de sécurité des dépendances

`pnpm audit --audit-level=high` échouait **dès le lockfile d'origine** (commit `71c8f68`) : 1 critique et 4 élevées, toutes dans des outils de développement.

| Avis | Paquet | Chemin | Correction |
|---|---|---|---|
| GHSA-ghv9-86vm-4v8m (critique), GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f | `cross-spawn` 7.0.6 | eslint, shadcn | 7.1.2, dans la plage `^7.0.x` des dépendants |
| GHSA-27r3-jxmh-p828 | `body-parser` 2.2.2 | shadcn → `@modelcontextprotocol/sdk` → express | n'est plus tiré par shadcn 4.24.1 |
| GHSA-mrhx-c7xc-m3w5 | `zod` 3.25.76 | shadcn, eslint-plugin-react-hooks | 4.6.7. Aucune 3.x n'est corrigée et shadcn 4.19.0 imposait `zod ^3.24.1` |

- La résolution de `shadcn` passe de 4.19.0 à 4.24.1, **dans la plage déclarée `^4.11.0`**, inchangée. shadcn 4.24.1 dépend de `zod ^4.2.0`. C'est un CLI de développement, jamais importé par l'application.
- Résultat : `pnpm audit` → aucune vulnérabilité connue, tous niveaux confondus.
- Aucun `overrides` ni aucune exclusion d'avis : les corrections passent uniquement par les plages semver déjà déclarées.

## FL-1 (ancien TIM-160) — ESLint 9 plutôt que 10

ESLint 10 ne figure pas dans les plages de peers de `eslint-plugin-react`, `eslint-plugin-import` et `eslint-plugin-jsx-a11y`, embarqués par `eslint-config-next` 16.4.6 (qui demande `eslint >=9`). Le choix se porte donc sur ESLint `^9.39.5`. `pnpm peers check` ne signale aucun problème.

**Risque résiduel** : la branche 9 d'ESLint est marquée comme n'étant plus maintenue. Il faudra passer à ESLint 10 dès que les plugins de `eslint-config-next` le supporteront. Dependabot ouvrira la PR correspondante.

## FL-1 (ancien TIM-160) — Tests E2E et accessibilité

- Playwright lance le **build de production** (`next build && next start`) sur le port 3217, modifiable avec `E2E_PORT`. `reuseExistingServer: false` : en local, une autre application Next occupait le port 3100 et était testée silencieusement à la place de FuckLog. Aucun retry, pour ne pas masquer d'instabilité.
- `e2e/accessibility.spec.ts` : scan axe-core de chaque route avec les tags WCAG 2.0, 2.1 et 2.2 A/AA. Un scan automatique ne vaut pas certification WCAG.
- `e2e/keyboard.spec.ts` couvre ce qu'axe ne vérifie pas : focus visible sur chaque arrêt de tabulation, parcours de la carte au clavier avec retour du focus, alternative textuelle au graphique, état de tri annoncé, compteurs nommés.

### Corrections d'accessibilité (sémantiques, sans changement visuel)

Relevées par les résultats « à vérifier » d'axe et par la revue manuelle, puis corrigées après des tests en échec :

| Problème | Critère WCAG | Correction |
|---|---|---|
| `aria-label` sur un `div` sans rôle : la carte n'était pas annoncée | 4.1.2 | `role="region"` sur le conteneur de la carte |
| Compteurs de réactions annoncés comme de simples nombres (`aria-label` interdit sur un `span` générique) | 1.1.1, 4.1.2 | `role="img"` sur les deux compteurs de `DossierCard` |
| Fermer l'aperçu de la carte supprimait le bouton focalisé : focus perdu | 2.4.3 | le focus revient sur l'entrée de liste correspondante |
| État de tri du tableau non exposé | 1.3.1, 4.1.2 | `aria-sort` sur l'en-tête de la colonne triée |

Aucun sélecteur CSS ne cible ces attributs : le rendu visuel est identique.

### Vérifications manuelles sans correction nécessaire

- Contraste des libellés d'axes du graphique, qu'axe ne peut pas calculer en SVG : `#666` sur `#f1efe6` = 4,98:1 en 12px, conforme AA.
- `prefers-reduced-motion` : le défilement fluide est désactivé en CSS, et MapLibre désactive nativement ses animations non essentielles (`flyTo`, `easeTo`).
- Carte : toute la sélection visible est disponible sous forme de liste de boutons, et les dossiers non localisables sous forme de liens. Les clusters et les points ne sont utilisables qu'à la souris, mais la liste couvre la même information.
- Graphique : les liens mensuels (`.month-links`) en donnent l'équivalent textuel, utilisable au clavier.

## FL-1 (ancien TIM-160) — CI et sécurité

- `.github/workflows/ci.yml` : six jobs indépendants et parallèles (Lint, Typecheck, Unit & Integration, E2E, Build, Security), déclenchés sur chaque pull request et sur chaque push vers `main`.
  - `permissions: {}` au niveau du workflow. Chaque job reçoit `contents: read`, et Security reçoit en plus `pull-requests: read` (gitleaks-action liste les commits de la PR). `persist-credentials: false` sur chaque checkout.
  - Actions épinglées par SHA de commit, vérifiées par `git ls-remote` contre les tags officiels : checkout v7.0.1, setup-node v7.2.0, pnpm/action-setup v6.1.1, upload-artifact v7.0.2, gitleaks-action v3.0.0.
  - Node vient de `.nvmrc` et pnpm de `packageManager`. Le job Typecheck vérifie que `.nvmrc`, `engines.node`, `devEngines.runtime` et le Node effectivement utilisé par les scripts concordent.
  - Aucun `continue-on-error`, aucun `|| true`, aucun retry. Aucun déploiement.
- Security : Gitleaks sur tout l'historique (`fetch-depth: 0`, dépôt personnel donc sans licence, commentaires de PR désactivés) et `pnpm audit --audit-level=high`.
- Pas de `.gitleaks.toml` : il ne ferait que répéter les règles par défaut. On l'ajoutera si une allowlist devient nécessaire.
- `.gitleaksignore` contient une seule exception, l'empreinte exacte (commit, fichier, règle, ligne) d'une clé d'agent factice, écrite dans un test qui vérifie son refus (401). Elle n'a jamais été générée par l'application et n'ouvre aucun accès. Cette empreinte ne couvre que le commit `d107671` (`bd9a63a` avant la réécriture des messages de la branche) : règles, seuils et fichiers analysés restent inchangés. La valeur est aussi remplacée dans le test, sinon le commit de squash sur `main`, qui a une autre empreinte, serait signalé à son tour. Toute nouvelle exception suit la même forme, jamais un fichier ni une règle entière.
- **Limite connue de Gitleaks en CI, non corrigée.** D'après son code, gitleaks-action v3.0.0 demande la liste des commits de la PR sans pagination : l'API GitHub n'en renvoie que 30, et l'analyse s'arrête au trentième. Sur une PR plus longue, le job peut être vert alors que les derniers commits n'ont pas été lus. Après la fusion, le commit de squash est analysé en entier, mais le contenu est alors déjà sur `main`. En attendant une correction, lancer avant la fusion : `gitleaks detect --redact --log-opts="origin/main..HEAD"`.
- Dependabot : mises à jour hebdomadaires npm et GitHub Actions, regroupées. Il ouvre des PR uniquement : aucune fusion automatique n'est configurée.
- Workflow validé avec `actionlint` (shellcheck inclus).

## FL-2 (ancien TIM-161) — Garde-fous de `main` sans protection serveur

**Contexte.** Le dépôt `timoogo/fucklog` est privé, sur un compte GitHub Free. Les rulesets et la protection de branche classique y sont indisponibles : `GET /repos/timoogo/fucklog/rulesets` et `GET /repos/timoogo/fucklog/branches/main/protection` répondent HTTP 403 « Upgrade to GitHub Pro or make this repository public to enable this feature ». Le dépôt doit rester privé.

**Décision (option retenue : garde-fous partiels sur Free).**

| Exigence initiale | Mise en œuvre | Vraiment imposée par GitHub ? |
|---|---|---|
| Squash merge privilégié | Squash seul mode de fusion autorisé (merge commit et rebase désactivés) | Oui, pour les fusions de PR |
| Aucun merge automatique | `allow_auto_merge: false` | Oui |
| Suppression des branches fusionnées | `delete_branch_on_merge: true` | Oui |
| PR obligatoire pour modifier `main` | Hook `pre-push` local et détection CI | **Non** |
| Interdiction des force push sur `main` | Hook `pre-push` local et détection CI (`github.event.forced`) | **Non** |
| Interdiction de supprimer `main` | Hook `pre-push` local | **Non** |
| Six checks obligatoires avant fusion | Les checks tournent sur chaque PR, mais rien n'empêche de fusionner s'ils sont rouges | **Non** |
| Branche à jour avant fusion | Non imposable | **Non** |
| Résolution des conversations | Non imposable | **Non** |

**Hook `.githooks/pre-push`** (versionné, activé par `git config core.hooksPath .githooks`). Il refuse tout push dont la référence distante est `refs/heads/main` et distingue push direct, force push et suppression. Testé sur un dépôt distant jetable :

| Cas | Résultat |
|---|---|
| Push d'une branche de travail | Autorisé |
| Push direct vers `main` (en avance rapide, ou d'une branche via `feat/x:main`) | Refusé |
| Force push vers `main` | Refusé |
| Suppression de `main` | Refusé |
| `--no-verify` | Contourné (limite inhérente aux hooks) |

**Détection CI** : une étape du job Security existant (pas de septième job). Elle s'exécute uniquement sur un push vers `main` et lance `.github/scripts/check-main-push.sh`. Ce script échoue si le push est forcé, ou si l'un des commits poussés n'est pas le `merge_commit_sha` d'une PR fusionnée (API `commits/{sha}/pulls`, permission `pull-requests: read` déjà accordée). Il a été testé sur les deux cas :
- le commit initial `71c8f68`, poussé directement, est détecté ;
- un commit de squash d'une PR fusionnée (dépôt public `actions/checkout`) passe.

**Limites.** Ces garde-fous ne constituent **pas** une protection serveur :

- le hook est local, facultatif tant qu'il n'est pas installé, et contournable (`--no-verify`, édition via l'interface web de GitHub) ;
- la détection CI intervient après coup : le commit fautif est déjà sur `main` et rien n'est annulé ;
- rien n'empêche de fusionner une PR dont les checks échouent, qui n'est pas à jour ou dont des conversations restent ouvertes : c'est à vérifier manuellement avant chaque fusion.

**Pour une protection réelle** : passer à GitHub Pro (ou rendre le dépôt public, ce qui est exclu). La configuration cible est alors un ruleset sur `main` :
- PR obligatoire avec 0 approbation requise (projet solo) ;
- résolution des conversations obligatoire ;
- les six checks obligatoires, branche à jour exigée ;
- force push et suppression bloqués ;
- aucun contournement autorisé.

## FL-14 — Aucune signature automatique d'assistant IA

**Contexte.** Claude Code ajoute par défaut un trailer `Co-Authored-By` aux commits et une ligne « Generated with » aux PR. 40 des 43 commits de `feat/TIM-173-declaration-stepper` portaient ce trailer.

**Décisions.**

- `.claude/settings.json` (versionné, limité à ce dépôt) vide `attribution.commit` et `attribution.pr`, et désactive `attribution.sessionUrl`. La forme objet est préférée à `attribution: false`, que les versions antérieures à 2.1.281 rejettent avec tout le fichier.
- Hook `.githooks/commit-msg` : refuse une ligne entière de signature, reconnue à l'adresse de l'assistant (Claude, Copilot, Cursor, Codex, Aider, Devin, Gemini), à la formule « Generated with Claude Code » ou au trailer `Claude-Session`. Un co-auteur humain, même prénommé Claude, et la mention d'un outil dans une phrase sont acceptés. Comportement testé dans `test/commit-msg-hook.test.ts`.
- **Exception unique à l'interdiction de réécrire un historique poussé**, validée par le propriétaire le 23 décembre 2026, avant toute PR : les trailers ont été retirés des messages de cette branche. Code, auteurs et dates sont identiques sur les 43 commits.

**Limites.** Comme `pre-push`, le hook est local, inactif sans `core.hooksPath` et contournable. Il ne voit ni les descriptions de PR ni le message de squash composé par GitHub, qui reprend par défaut les messages des commits : les relire avant de fusionner. Une signature d'un format inconnu n'est pas détectée. Le commit `0fa5a22` de `main` conserve ses trailers.

## MVP fonctionnel local — persistance, comptes, modération

**Contexte.** Le MVP doit être utilisable en local (compte, dossier, preuves, modération, publication) sans attendre la mise en œuvre de l'architecture cible (voir FL-8). Il s'agit d'une étape intermédiaire. Uniquement des données de test.

**Décisions (simples, réversibles et provisoires).**

- **Aucune nouvelle dépendance.** Persistance avec `node:sqlite` (intégré à Node 24), fichier `.local-data/fucklog.sqlite` (ignoré par Git, `FUCKLOG_DATA_DIR` pour le déplacer, utilisé par les tests E2E). Les pièces sont stockées en BLOB, **non chiffrées**.
- **Schéma versionné** par `PRAGMA user_version`, migrations dans une transaction `BEGIN IMMEDIATE` (le build lance plusieurs processus). v1 : colonne `moderation_note` et, sur une base vide, publication des quatre exemples fictifs de `lib/demo-data.ts` pour que l'observatoire ne soit pas vide.
- **Comptes** : mots de passe hachés avec `scrypt` (sel aléatoire), sessions par jeton aléatoire dont seul le SHA-256 est stocké, cookie `httpOnly`, `SameSite=Lax`, 7 jours. Rôles `user` et `admin`, vérifiés côté serveur dans chaque page et chaque Server Action (`requireUser`). La protection CSRF repose sur la vérification d'origine des Server Actions de Next.
- **Règles métier pures dans `lib/dossiers.ts`** (testées) : validation des saisies, transitions (`draft`/`rejected` → `submitted` par le propriétaire ; `submitted` → `published`/`rejected` et `published` → `rejected` par un administrateur, motif obligatoire pour refuser), validation des pièces par signature binaire (le type MIME du navigateur n'est pas une preuve).
- **Projection publique** (`toPublicDossier`) : seule source de l'observatoire. Exposés : titre, description, organisme, catégorie, date d'incident, ville, coordonnées arrondies au dixième, type et date des démarches/réponses/résolutions, présence ou non de pièces. Jamais exposés : propriétaire, pièces, descriptions des événements, brouillons, dossiers soumis ou refusés. Le statut public (« Sans réponse », « Réponse reçue », « Résolu ») et les dates de réponse et de résolution sont dérivés de la chronologie.
- **Pièces** : téléchargement en `application/octet-stream` (`attachment`, `nosniff`, `no-store`), réservé au propriétaire et aux administrateurs. Aperçu en ligne pour les images (CSP `sandbox`) et les PDF (sans `sandbox`, incompatible avec le lecteur PDF du navigateur).
- **Message X** : texte préparé (`prepareXMessage`) et modifiable, limité à 256 caractères (280 moins le lien compté 23 et l'espace). Publication par l'intention `x.com/intent/post` : aucune API ni jeton X.

**Conséquences et limites, à lever avant toute ouverture publique.** Pas de limitation des tentatives de connexion, pas de vérification d'adresse e-mail ni de réinitialisation de mot de passe, pas de chiffrement des pièces, pas de journal d'audit de la modération, base mono-machine. Le texte de méthodologie de l'observatoire (« les dates d'incident, de réponse et de résolution ne sont pas renseignées ») n'est plus exact : texte éditorial, laissé en l'état en attente d'arbitrage.

## Agent Gateway — API REST et serveur MCP

**Contexte.** Créer et compléter des dossiers depuis des scripts et des agents IA, sans dupliquer les règles métier ni affaiblir la confidentialité des dossiers.

**Décisions.**

- Conventions techniques en anglais pour tout le nouveau code (`case`, `evidence`, `event`, codes d'erreur, outils MCP, variables d'environnement). Les tables et colonnes existantes (`dossiers`, `organisations`, types d'événement `fait`, `demarche`…) sont conservées pour la compatibilité ; la correspondance est faite à la frontière de l'API (`lib/agent-api.ts`). Aucun renommage global.
- Un service métier unique (`lib/server/cases.ts`) est extrait des server actions ; interface web, REST et MCP l'appellent tous. Les agents agissent toujours comme le propriétaire de la clé sans droit de modération, même si ce compte est administrateur.
- Les schémas JSON de `lib/agent-api.ts` sont à la fois la source de validation et la documentation publiée (OpenAPI, outils MCP) : un seul endroit à maintenir. Validateur minimal écrit à la main pour le sous-ensemble utilisé.
- **Aucune nouvelle dépendance.** Le serveur MCP (Streamable HTTP sans état, JSON-RPC, quatre méthodes) est écrit à la main : le SDK officiel apporte une pile HTTP et une validation redondantes pour un périmètre réduit. À reconsidérer si des fonctions avancées du protocole deviennent nécessaires (flux SSE, notifications serveur, OAuth).
- Clés API : `fl_` + 32 octets aléatoires, seul le hachage SHA-256 est stocké (une clé aléatoire de 256 bits ne justifie pas un hachage lent). Liées à un compte actif, révocables, avec expiration et permissions granulaires.
- Limitation de débit, idempotence et journal en SQLite : adaptés à une instance locale unique, sans service supplémentaire.
- Interrupteurs : la passerelle est désactivée par défaut ; l'environnement peut forcer chaque service à « désactivé », l'administration ne peut pas passer outre. `/admin/debug` n'est activé par défaut qu'en développement.
- `pnpm dev` et `pnpm start` écoutent sur `127.0.0.1` : aucune exposition réseau par défaut.

**Conséquences.** Migration v2 purement additive (quatre tables), réversible en supprimant ces tables. Pas de limitation des échecs d'authentification par adresse IP, journal non infalsifiable, pas de chiffrement au repos : à traiter avant toute exposition publique. Intégration Muse non testée. Détails : `docs/agent-gateway.md`.

## FL-14 (ancien TIM-173) — Déclaration en étapes

**Contexte.** Remplacer le formulaire unique de dossier par une déclaration en cinq étapes (organisme, incident, récit, preuves, validation), avec sauvegarde automatique, organismes provisoires, recherche X facultative, justificatifs sécurisés et données réutilisables dans l'observatoire, sans refaire l'application ni changer son identité visuelle.

**Décisions.**

- **Schéma v3** (migration `migrateDeclaration`, dans la transaction de migration, clés étrangères désactivées le temps de reconstruire les tables puis `PRAGMA foreign_key_check`). Table `organisations` reconstruite (alias, identifiant X, site, description, statut `validated` / `provisional` / `rejected`) : les entrées existantes deviennent validées, les organismes saisis librement dans des dossiers deviennent provisoires et liés. Table `consequences` (référentiel administrable). `dossiers` reconstruite : `organisation_id`, conséquences et mots-clés en JSON, heure, localisation typée (`physical` / `digital` / `other`, les dossiers avec une ville deviennent `physical`), précisions privées, `revision`, `updated_at`, statut `private`. `evidence` reconstruite : liens externes, visibilité (`private` par défaut), version anonymisée (`original_id`, une seule par original, suppression en cascade). Les dossiers, pièces et événements existants sont conservés (test `lib/server/db.test.ts`). Migration non réversible automatiquement : avant la mise à jour, faire une sauvegarde cohérente avec SQLite, `sqlite3 .local-data/fucklog.sqlite ".backup '<destination>'"`, puis la contrôler avec `PRAGMA integrity_check`. Ne pas copier les fichiers à chaud : la base est en mode WAL et le fichier `.sqlite` seul peut être incomplet.
- **Statut « privé »** : la finalisation fait passer un brouillon complet à `private`. Elle ne soumet, ne publie, ne poste et ne contacte rien. La soumission reste une action distincte ; l'API des agents peut toujours soumettre depuis un brouillon.
- **Ce qui devient public** : conséquences, mots-clés, nom du service en ligne et pièces explicitement marquées publiables. Restent privés : heure, adresse, URL et précisions du lieu, conséquences détaillées, attentes, démarches décrites. Un original doté d'une version anonymisée ne peut pas être rendu public (contrôle serveur) ; une pièce publique n'est servie anonymement que si le dossier est publié (`/api/preuves/[id]`).
- **Sauvegarde automatique** : déclenchée par les modifications (regroupées 1,2 s, envoyées tout de suite au changement d'étape), une seule requête à la fois, avec contrôle de `revision` (refus `CONFLICT` plutôt qu'écrasement d'un autre onglet). Chaque modification est copiée dans `localStorage` jusqu'à son enregistrement : un échec, une coupure ou un onglet fermé ne perd rien, et la copie est proposée (jamais appliquée d'office) au retour. Les champs invalides sont retirés de la sauvegarde et signalés, le reste est enregistré. Pas de toast par sauvegarde : un indicateur discret.
- **Envoi des pièces** par une route dédiée (`POST /api/dossiers/[id]/preuves`, `XMLHttpRequest` pour la progression), authentifiée par la session : l'en-tête `Origin` est exigé et doit correspondre à l'hôte (protection CSRF, les Server Actions ayant la leur). Vidéos MP4 et WebM acceptées jusqu'à 25 Mo, stockées en BLOB comme les autres pièces : acceptable en local, à déplacer vers un stockage de fichiers avant toute ouverture.
- **Recherche X facultative** : appel serveur à `GET /2/users/search` de l'API X v2 si `X_BEARER_TOKEN` est défini (délai de 4 s, aucune erreur propagée). Sinon « X indisponible » et un lien de recherche manuelle. Les comptes trouvés ne préremplissent qu'une proposition, jamais considérée comme officielle.
- **Mots-clés** suggérés sans service externe ni modèle de langage : fréquence des mots du récit, mots vides français exclus. Jamais imposés, dédoublonnés à la casse et aux accents près (`lib/text.ts`).
- **Composants réutilisables** (`components/ui/banner.tsx`, `components/ui/toaster.tsx`, `components/declaration/field.tsx`, `components/word-repeat.tsx`) sans nouvelle couleur ni dépendance. `WordRepeat` : boucle CSS sans couture, `aria-hidden`, figée sous `prefers-reduced-motion`.
- **Exception ESLint** : `@next/next/no-img-element` désactivée sur l'aperçu des images dans `components/declaration/evidence-step.tsx`. `next/image` passerait par l'optimiseur d'images, qui ne transmet pas le cookie de session : les pièces privées ne s'afficheraient pas, et l'optimiseur pourrait en garder une copie en cache.
- **Aucune nouvelle dépendance.**

**Conséquences et limites.** Les pièces (vidéos comprises) restent non chiffrées en base. Le texte de méthodologie de l'observatoire n'a pas été modifié (texte éditorial). Les dossiers antérieurs n'ont ni conséquences ni mots-clés. La sauvegarde de dernière chance à la fermeture de l'onglet peut arriver après le rechargement d'un autre onglet : le conflit est alors signalé et l'utilisateur choisit la version à garder.

## FL-14 — Corrections issues de la revue de la PR #35

**Contexte.** Une revue indépendante a relevé neuf défauts. Ils sont corrigés sans changement de schéma ni de dépendance.

**Décisions.**

- **Organisme hors catalogue** : une fiche vide envoyée par la déclaration ne change rien quand le dossier n'est lié à aucune fiche. Le nom écrit par un agent ou un modérateur est donc conservé, et affiché à l'étape Organisme.
- **Soumission** : elle fait partie de la déclaration et attend que toutes les saisies soient enregistrées. Elle est refusée si un enregistrement échoue, si une valeur est invalide ou si des modifications retrouvées sur l'appareil attendent une décision. Les étapes sont inertes pendant l'envoi.
- **Adresse web du service** : elle n'est plus lue par la requête publique. Seul le nom du service est public.
- **Aperçu de la modération** : il est produit par la projection publique elle-même (`publicationPreview`), pour ne jamais s'en écarter.
- **Organisme rejeté** : il bloque la finalisation, la soumission et la publication, sur le site, par REST et par MCP. Un nom écrit à la main qui ne correspond qu'à une fiche rejetée compte aussi comme rejeté.
- **Catégorie « Service public »** : insérée à la création de la base seulement. Les bases existantes l'ont déjà reçue.
- **Contrôle d'origine des API** : il n'a jamais protégé du DNS rebinding, contrairement à ce qui était écrit. Seul le texte est corrigé. Une liste d'hôtes autorisés reste à décider.

**Risques résiduels, à traiter avant toute donnée réelle.**

- **Pièces volumineuses** : `app/api/dossiers/[id]/preuves/route.ts` lit tout l'envoi en mémoire avant de contrôler sa taille (5 Mo, ou 25 Mo pour une vidéo). Un compte connecté peut saturer la mémoire du serveur. À traiter par une limite pendant la lecture ou devant l'application.
- **Réponses de l'API conservées** : pour rejouer une requête, `idempotency_records` garde la réponse, contenu du dossier compris. La purge des réponses de plus de 24 heures n'a lieu qu'à la requête suivante munie d'une clé d'idempotence : sans nouvel appel, elles restent. Modifier un dossier n'efface pas ces copies.
- **Brouillons dans `localStorage`** : une saisie non enregistrée reste en clair dans le navigateur, y compris après la déconnexion, jusqu'à son enregistrement ou son abandon. Risque sur un appareil partagé. L'effacer à la déconnexion ferait perdre des saisies : choix à faire.

## FL-14 (ancien TIM-173) — Nettoyage des styles et pied de page global

**Contexte.** Harmoniser les styles autour de Tailwind, supprimer le CSS mort, rendre `WordRepeat` autonome, ajouter un pied de page commun à toutes les pages et empêcher le build de toucher à la base de développement.

**Décisions.**

- **Tout le style des pages est en classes Tailwind.** `observatory-platform.css`, `declaration.css` et `globals-local.css` sont supprimés. `app/globals.css` ne contient plus que :
  - l'import de Tailwind ;
  - les jetons du thème et les animations (`--animate-word-repeat`, `--animate-step-enter`, `--animate-toast-enter`, appliquées sous `motion-safe:`) ;
  - les points de rupture du design (`@custom-variant laptop`, `tablet`, `small`, `mobile`, `tiny`, en `max-width`, déclarés du plus large au plus étroit pour que le plus étroit l'emporte) ;
  - les styles de base des balises, dans `@layer base` : liens, curseur, contour de focus par défaut, sélection, `color-scheme`, `--chart-1` (couleur du composant `chart` de shadcn), et `overflow-wrap: anywhere` sur les titres en dernier recours ;
  - une règle pour `.maplibregl-ctrl-attrib`, élément généré par MapLibre hors de portée des classes.
- **Les anciennes variables** (`--paper`, `--ink`, `--red`, `--grey`, `--subtle`) doublaient les jetons du thème : elles sont supprimées au profit de ces jetons.
- **Classes partagées dans des modules TypeScript.** Les combinaisons réutilisées sont des constantes :
  - `components/ui/styles.ts` : pages de détail et d'erreur ;
  - `components/ui/account-styles.ts` : pages connectées ;
  - `components/declaration/styles.ts` : assistant de déclaration ;
  - `monoLabel` et les composants de `components/observatory-views.tsx`.

  Chaque élément reçoit ses classes explicitement, sans sélecteur descendant posé sur la page, pour deux raisons :
  - l'assistant de déclaration est rendu dans une page connectée, et une règle descendante de la page l'atteindrait ;
  - Tailwind émet les variantes (`[&_li]:…`) après les utilitaires simples, à spécificité égale : elles l'emporteraient sur les classes de l'élément.

  Seules exceptions, des éléments sans autre classe : les `dl` du récapitulatif, les paragraphes d'une bannière et le texte passé à l'en-tête d'une vue.
- **Pièges relevés pendant la conversion** :
  - Une constante exportée par un module `'use client'` devient une référence client dans un composant serveur : les constantes de style vivent dans des modules sans directive.
  - `cn()` (tailwind-merge) retire un `leading-*` placé avant une classe de taille de police : placer la taille d'abord.
  - Les tailles nommées (`text-sm`…) changent aussi l'interlignage : utiliser des valeurs arbitraires (`text-[14px]`).
  - `grid-cols-N` vaut `minmax(0, 1fr)` : écrire `grid-cols-[repeat(3,1fr)]` là où l'ancien CSS utilisait `1fr`.
  - Les variantes `hover:` de Tailwind 4 ne s'appliquent que sous `@media (hover: hover)` : sur écran tactile, un effet de survol n'apparaît plus au toucher. C'est le seul écart de comportement de la conversion.
- **Contour de focus des pages connectées et de l'assistant** : couleur lue dans `--focus-ring`, que fixe la page (`#e33`) ou l'assistant (rouge du thème). Chaque élément focalisable porte la classe `focusRing`. Le rendu est vérifié élément par élément, couleur, épaisseur et décalage.
- **Deux corrections de rendu, volontaires** :
  - la loupe du champ de recherche d'organisme recouvrait le texte saisi, car son retrait à gauche était annulé par un sélecteur plus spécifique ;
  - les boutons désactivés de l'assistant ont retrouvé le curseur `not-allowed`.

  Tout le reste est identique au pixel près, vérifié sur 4 largeurs (1280, 800, 390 et 340 px) et sur les parcours complets.
- **Grands titres responsives** : les titres des pages connectées et le titre des pages de détail suivent la largeur de l'écran sous 444 px et 430 px. Sous ces largeurs, leur taille minimale empêchait un mot comme « ADMINISTRATION. » de tenir. Au-dessus, les tailles sont inchangées. `overflow-wrap: anywhere` ne sert plus que de filet de sécurité pour un mot saisi par un utilisateur (titre de dossier, nom d'organisme). `e2e/headings.spec.ts` vérifie, à 320, 360 et 390 px, qu'aucun titre des pages publiques et privées ne doit couper un mot.
- **Dépendances retirées** : `@base-ui/react` et `class-variance-authority` ne servaient qu'à `components/ui/button.tsx`, composant généré par shadcn et importé nulle part ; `tw-animate-css` n'était utilisé par aucune classe. Retirer le composant, l'import et les trois paquets réduit l'installation et la surface de mise à jour sans changer le rendu.
- **Conséquences pour shadcn** : le CLI reste en `devDependencies`, et `components.json` est inchangé (style `base-nova`, CSS `app/globals.css`). `components/ui/chart.tsx`, seul composant shadcn utilisé, ne dépend d'aucun des paquets retirés. Pour ajouter un composant :
  - `shadcn add` réinstalle les dépendances déclarées par le composant (`@base-ui/react`, `class-variance-authority` pour le style `base-nova`) ;
  - `tw-animate-css` n'est ajouté qu'à l'initialisation : un composant animé (`animate-in`, `fade-in`… : menus, boîtes de dialogue, info-bulles) s'afficherait sans animation. Il faut alors réinstaller le paquet et rétablir `@import 'tw-animate-css'` ;
  - le thème ne définit que sept couleurs (fond, texte, primaire, atténué, bordure). Les jetons attendus par d'autres composants (`popover`, `card`, `accent`, `ring`, `input`, `destructive`…) n'existent pas, déjà avant ce nettoyage : ils sont à définir dans `@theme` ;
  - le CLI peut aussi écrire des variables dans `globals.css`, par exemple `--chart-*` : relire ce fichier après chaque ajout.
- **`WordRepeat`** est stylé par Tailwind, sans feuille dédiée ; son animation est un jeton du thème. `contain-inline-size` lui fait prendre la largeur de son conteneur au lieu de celle du texte : il ne peut plus élargir une grille ou une flexbox. Seul l'axe horizontal est rogné, pour ne pas couper les jambages.
- **Pied de page unique** (`components/footer.tsx`), rendu par le layout racine sur toutes les pages. Il remplace les deux pieds de page précédents (pages de détail et observatoire) et réunit leurs mentions :
  - « Observatoire citoyen indépendant. » ;
  - « Un témoignage n'est pas un fait vérifié. » ;
  - l'avertissement « Tout est fictif dans cette démonstration. ».

  L'application ne sert que des données de démonstration : la base neuve publie les dossiers fictifs et rien ne permet d'y verser des données réelles. L'avertissement est donc toujours affiché, et le bandeau « Jeu de données fictif » de l'observatoire est conservé. `e2e/footer.spec.ts` vérifie ces mentions sur chaque page.

  Le layout est une colonne flexible de hauteur `min-h-dvh` : le pied de page reste en bas de l'écran sur une page courte, sans position fixe. L'ancre `#top` est sur `<body>`. Le contour de focus devient couleur papier sur le fond rouge, où le rouge par défaut serait invisible.
- **Le build n'ouvre pas la base** : `lib/server/db.ts` n'ouvre SQLite qu'au premier accès (objet `Proxy`), et tout accès échoue pendant `next build` (`NEXT_PHASE=phase-production-build`). Le build ne peut donc ni créer, ni migrer, ni remplir `.local-data/`, ni la base désignée par `FUCKLOG_DATA_DIR`. `lib/server/db-build.test.ts` le vérifie.
- **Débordements à 320 px (WCAG 1.4.10)** :
  - la grille de cartes utilise `minmax(0, 1fr)` ;
  - l'en-tête de carte passe à la ligne sous 360 px ;
  - les tableaux d'administration défilent dans une zone dédiée (`components/ui/table-scroll.tsx`) au lieu de toute la page.
- **Exception ESLint** : `jsx-a11y/no-noninteractive-tabindex` désactivée sur cette zone défilante. Elle doit recevoir le focus pour être défilable au clavier (WCAG 2.1.1, règle axe `scrollable-region-focusable`) ; elle porte un rôle `region` et un nom.
- **Styles inline conservés**, car ce sont des valeurs calculées à l'exécution sans équivalent utilitaire :
  - largeur des barres de `data-explorer.tsx` ;
  - couleurs de `components/ui/chart.tsx` ;
  - durée de défilement de `WordRepeat`.

**Conséquences et limites.**
- Les classes longues rendent certains composants plus denses à lire. Les constantes nommées limitent ce coût.
- Les tests E2E repèrent les messages par rôle et par texte, plus par classe CSS.
- Un mot saisi plus large que l'écran reste coupé sans tiret : sans dictionnaire de césure, c'est préférable au défilement horizontal.
