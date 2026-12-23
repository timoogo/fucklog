# FuckLog — consignes pour Claude

FuckLog est un observatoire citoyen de dossiers (données de démonstration fictives). Application Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, MapLibre, Recharts.

L'accessibilité est une exigence fondamentale du produit, pas une fonctionnalité secondaire.

## Architecture : MVP actuel et cible

Le code actuel est un **MVP intermédiaire** : SQLite local (`node:sqlite`), authentification maison, preuves stockées en base. La cible, **validée dans FL-8**, est :

- PostgreSQL et Drizzle ORM, avec des migrations versionnées ;
- Better Auth, auto-hébergé ;
- stockage privé des preuves derrière une interface commune, avec des adaptateurs local et S3 interchangeables ;
- hébergement portable, fournisseur à décider.

Ne pas rouvrir ces choix, ne pas présenter le MVP comme l'architecture définitive, et ne commencer la migration que dans un ticket dédié. Détails : `docs/technical-decisions.md`.

## Après chaque nouveau clone

```sh
git config core.hooksPath .githooks   # active les hooks versionnés (pre-push, commit-msg)
pnpm install --frozen-lockfile
```

## Commandes

| Commande | Rôle |
|---|---|
| `pnpm install --frozen-lockfile` | Installation reproductible (échoue si le lockfile n'est pas à jour) |
| `pnpm dev` | Serveur de développement |
| `pnpm lint` | ESLint, zéro avertissement toléré |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` / `pnpm test:watch` | Vitest (unitaires et intégration) |
| `pnpm test:e2e` | Playwright + axe-core sur le build de production (port `E2E_PORT`, 3217 par défaut) |
| `pnpm build` | Build de production, avec validation TypeScript |

Avant de considérer une tâche comme terminée, ces cinq vérifications doivent passer en local : lint, typecheck, test, test:e2e, build.

## Versions

- Node **24.24.0** et pnpm **11.21.0**, versions exactes. Node est fixé dans `.nvmrc`, `engines.node` et `devEngines.runtime`, qui doivent rester identiques ; pnpm télécharge ce Node et l'utilise pour tous les scripts.
- `engineStrict: true` : ne jamais le désactiver ni réintroduire `pmOnFail: ignore`.

## Conventions techniques

- TypeScript strict (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`). Pas de `any`, pas de `@ts-ignore` ni `@ts-expect-error`, pas d'assertion non nulle `!` dans le code applicatif (tolérée dans les tests sur des fixtures connues).
- Aucune désactivation de règle ESLint sans commentaire justificatif sur la ligne précédente, à documenter dans `docs/technical-decisions.md`.
- Logique métier pure dans `lib/` (testée unitairement) ; composants dans `components/` ; routes dans `app/`. Réutiliser les helpers existants (`lib/observatory.ts`) plutôt que dupliquer.
- Alias d'import `@/`.
- Ne jamais modifier les textes éditoriaux ni le design sans demande explicite.
- Dépendances : n'ajouter, retirer ou mettre à jour une dépendance qu'avec une justification écrite dans le commit et dans `docs/technical-decisions.md`. Préférer les plages semver existantes aux `overrides`.
- Aucun secret dans le dépôt (`.env*` est ignoré). Gitleaks tourne en CI, avec une limite sur les PR de plus de 30 commits (voir « CI »).

## Tests et TDD

- Cycle rouge → vert → refactor : écrire le test, le voir échouer pour la bonne raison, implémenter, puis remanier.
- Avant de remanier du code existant non testé, écrire des tests de caractérisation qui figent le comportement actuel.
- Tester des comportements observables et des cas limites, pas des détails d'implémentation. Pas de test écrit pour gonfler la couverture.
- Vérifier qu'un nouveau test peut échouer (par exemple en cassant temporairement le code testé).
- Emplacements :
  - unitaires : `lib/**/*.test.ts` ;
  - intégration des composants (Testing Library, requêtes par rôle et nom accessible) : `components/**/*.test.tsx` ;
  - E2E et accessibilité : `e2e/*.spec.ts`. Toute nouvelle route doit être ajoutée à `e2e/routes.ts`.
- Pas de retry, pas de `test.skip`, pas de `.only` commité, pas de test factice.

## Accessibilité (WCAG 2.2 AA)

Exigences pour tout changement d'interface :

- Navigation intégrale au clavier, sans piège, dans un ordre logique.
- Focus toujours visible, jamais perdu : quand un élément focalisé disparaît, le focus est rendu à un élément pertinent.
- Sémantique HTML d'abord (bouton, lien, titres hiérarchisés, tableaux avec en-têtes), ARIA seulement quand le HTML ne suffit pas, et jamais d'`aria-label` sur un élément générique sans rôle.
- États exposés aux technologies d'assistance (`aria-current`, `aria-sort`, `aria-expanded`…), messages dynamiques via `role="status"`.
- Contraste ≥ 4,5:1 pour le texte (3:1 pour le grand texte et les composants d'interface).
- Respect de `prefers-reduced-motion` pour toute animation.
- Toute carte, tout graphique et tout contenu visuel ont une alternative textuelle utilisable au clavier (liste, liens, tableau).
- Aucun parcours essentiel ne dépend exclusivement de la souris.

Contrôles :

- `e2e/accessibility.spec.ts` (axe-core, tags WCAG 2.2 A/AA) et `e2e/keyboard.spec.ts` (focus visible, parcours clavier) doivent passer. Ne jamais désactiver une règle axe ni exclure un élément pour obtenir une CI verte.
- Un scan axe n'est pas une certification WCAG. Examiner aussi les résultats « incomplete » d'axe et tester manuellement au clavier.
- Les corrections sémantiques et ARIA sont autorisées. Toute correction qui modifie le rendu visuel doit d'abord être soumise à l'arbitrage du propriétaire du projet.

## Workflow Git

- Ne jamais travailler directement sur `main`.
- Une branche par ticket Linear : `<type>/<TICKET>-<description-courte>` (exemple : `feat/FL-14-declaration-stepper`). Types : `feat`, `fix`, `chore`, `refactor`, `test`, `docs`, `ci`.
- Commits atomiques au format Conventional Commits (`type(scope): résumé` en anglais, à l'impératif). Le pied de commit référence le ticket : `Refs: FL-14`.
- Chaque commit laisse le projet dans un état où lint, typecheck et tests passent.
- **Aucun push, aucune création de PR, aucun merge, aucun déploiement sans validation explicite du propriétaire.** Aucune fusion automatique (y compris pour Dependabot).
- Aucune signature automatique d'un assistant IA (`Co-Authored-By: Claude …`, `Generated with Claude Code`, lien de session) dans les commits, les messages de squash et les PR. `.claude/settings.json` les désactive et le hook `.githooks/commit-msg` les refuse en local. Les co-auteurs humains et les mentions techniques d'un outil restent permis.
- Ne jamais réécrire un historique déjà poussé.
- Les PR sont fusionnées en **squash** (seul mode autorisé sur le dépôt) ; la branche est supprimée automatiquement après fusion.

### Garde-fous de `main` : ce n'est PAS une protection serveur

Le dépôt est privé sur GitHub Free : ni les rulesets ni la protection de branche ne sont disponibles (l'API répond HTTP 403). **GitHub n'empêche donc techniquement aucun push direct, force push ou suppression de `main`.** Les seuls garde-fous en place sont :

| Garde-fou | Nature | Limites |
|---|---|---|
| Réglages du dépôt : squash seul, fusion automatique désactivée, suppression des branches fusionnées | Configuration des fusions de PR | Sans effet sur les push directs |
| Hook `.githooks/pre-push` : refuse les push, force push et suppressions vers `main` | Préventif, **côté client uniquement** | Inactif tant que `git config core.hooksPath .githooks` n'a pas été lancé ; contourné par `git push --no-verify` ; n'existe pas pour les éditions faites dans l'interface web de GitHub |
| Étape « Detect direct or forced pushes to main » du job Security | **Détection a posteriori** | Le commit est déjà sur `main` quand le job échoue ; rien n'est bloqué ni annulé |
| Ces règles écrites | Convention | Repose sur la discipline |

Conséquences pour Claude :

- Ne jamais présenter ces garde-fous comme une protection.
- Ne jamais utiliser `--no-verify` ni désactiver le hook.
- Si le job Security signale un push direct, le signaler immédiatement au propriétaire.
- Une vraie protection serveur exige GitHub Pro ou un dépôt public (voir `docs/technical-decisions.md`, section FL-2).

## CI

`.github/workflows/ci.yml` : six jobs indépendants (Lint, Typecheck, Unit & Integration, E2E, Build, Security). Les actions sont épinglées par SHA de commit, avec la version en commentaire, et les permissions sont minimales. Aucun `continue-on-error`, aucun `|| true` ni aucun autre masquage d'erreur. Pour mettre à jour une action, vérifier le SHA contre le tag officiel (`git ls-remote https://github.com/<owner>/<repo> refs/tags/<tag>`).

**Limite de Gitleaks sur les PR** : l'action n'analyse que les 30 premiers commits d'une PR. Au-delà, lancer Gitleaks en local sur toute la plage avant de demander la fusion : `gitleaks detect --redact --log-opts="origin/main..HEAD"`. Un job Security vert ne suffit pas à conclure.

## Linear

- Chaque tâche correspond à un ticket Linear du projet FuckLog (identifiants `FL-xxx`). Les identifiants `TIM-xxx` sont les anciens : ils restent dans les branches et les commits existants, mais ne servent plus pour les nouveaux. Correspondances confirmées : `TIM-160` → `FL-1`, `TIM-161` → `FL-2`, `TIM-173` → `FL-14`. Ne jamais déduire une autre correspondance : la demander au propriétaire.
- L'identifiant figure dans le nom de branche, dans le pied de chaque commit et dans le titre ou la description de la PR.
- En fin de ticket, produire un rapport : modifications, résultats des vérifications, problèmes d'accessibilité, risques résiduels, liste des commits.
- Le connecteur Linear (MCP) est configuré séparément. Son absence ne bloque pas le travail : l'identifiant du ticket est alors fourni par le propriétaire.

## Décisions techniques

Consigner toute décision d'infrastructure, toute exception à une règle et tout changement de dépendance dans `docs/technical-decisions.md` (contexte, décision, conséquences).
