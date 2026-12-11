# Décisions techniques

Journal des décisions d'infrastructure. Chaque entrée indique le contexte, la décision et ses conséquences.

## TIM-160 — Versions de Node et pnpm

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

## TIM-160 — Dépendances

- Suppression de `cn` : aucun import. `lib/utils.ts` définit sa propre fonction `cn` (clsx + tailwind-merge).
- `shadcn` déplacé en `devDependencies` (CLI de génération de composants, jamais importé à l'exécution), plage `^4.11.0` conservée.

**Diff de `pnpm-lock.yaml`** (environ 160 lignes), entièrement expliqué :

- importers : suppression de `cn`, `shadcn` déplacé de `dependencies` vers `devDependencies` (toujours résolu en 4.19.0), ajout de `node: runtime:24.24.0` ;
- packages : suppression de `cn@0.5.2`, ajout de `node@runtime:24.24.0` (archives officielles nodejs.org par plateforme, avec intégrité) ;
- `ajv-formats@3.0.1` : normalisation des métadonnées par pnpm 11 (déclaration du peer optionnel `ajv`, même résolution `ajv@8.20.0`).

Aucune autre version de paquet n'a changé : l'ensemble des clés `packages` est identique avant et après, à `cn` et `node` près.

## TIM-160 — TypeScript strict

- `strict` était déjà actif. Ajout de `noUncheckedIndexedAccess`, `noImplicitOverride` et `noFallthroughCasesInSwitch`.
- `typescript.ignoreBuildErrors` supprimé de `next.config.mjs` : `next build` échoue désormais sur toute erreur de type.
- Les 9 erreurs révélées par `noUncheckedIndexedAccess` venaient de deux logiques de parsing par index :
  - le parsing de `bbox`, dupliqué dans `filterDossiers` et `IncidentMap`, est factorisé dans `parseBbox()` (`lib/observatory.ts`), qui renvoie un tuple typé ou `null` ;
  - le calcul de la plage d'un mois, déplacé de `components/data-explorer.tsx` vers `monthRange()` dans `lib/observatory.ts` pour être testable.
- Comportement inchangé pour toutes les entrées existantes : les tests de caractérisation, écrits avant le refactoring, passent avant et après.

## TIM-160 — ESLint

- ESLint 10 en flat config (`eslint.config.mjs`) : `eslint-config-next` (core-web-vitals et typescript) et toutes les règles recommandées de `eslint-plugin-jsx-a11y` (Next n'en active que quelques-unes). Next 16 ne fournit plus `next lint` : le script `lint` appelle le CLI ESLint avec `--max-warnings 0`.
- `react/jsx-no-comment-textnodes` : les libellés visibles `// ERREUR`, `// ERREUR 404` et `// PAS ENCORE OUVERT` sont écrits `{'// …'}`. Le texte rendu est identique.
- `react-hooks/set-state-in-effect` dans `IncidentMap` : exception ligne par ligne justifiée. Le constructeur MapLibre lève une exception de façon synchrone quand WebGL est indisponible ; l'effet reporte alors l'état d'un système externe, ce qui est l'usage prévu des effets. Restructurer le composant (ref callback ou détection WebGL via `useSyncExternalStore`) modifierait la sémantique de détection d'erreur : ce choix est laissé à un ticket dédié.
