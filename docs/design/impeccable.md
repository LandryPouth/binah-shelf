# Impeccable — ce qui est installé, ce qui est coupé

Impeccable (skill de design de Paul Bakaus, Apache 2.0, https://impeccable.style) est installé
**globalement** pour Claude Code depuis le 2026-11-28 (v4.11.1, moteur 0.1.31). Il sert aux revues de
design (`/impeccable critique`, `/impeccable audit`, `polish`…). Les sources de vérité du projet restent
`docs/design/` (maquette, `ui-rules.md`, `tokens.md`), `docs/product/` et les tokens de `packages/ui` :
une proposition d'Impeccable qui les contredit est écartée.

## Installé

| Élément | Où |
|---|---|
| Skill `impeccable` | `~/.claude/skills/impeccable` |
| Sous-agents (`impeccable-asset-producer`, `-documenter`, `-finish-reviewer`, `-manual-edit-applier`, `-motion-reviewer`) | `~/.claude/agents/` |
| Moteur du détecteur (binaire) | `~/.impeccable/bin/0.1.31/` |

Commande d'installation utilisée : `npx impeccable@4.11.1 install --providers=claude --global --no-hooks -y`.

## Désactivé, et pourquoi

| Coupé | Comment | Pourquoi | Rallumer |
|---|---|---|---|
| Hook de design (analyse chaque fichier UI édité, PostToolUse/Stop) | installé avec `--no-hooks` : rien dans `~/.claude/settings.json` | tourne même quand une commande est refusée, sur tous les projets ; bruit pendant les epics | `npx impeccable install --providers=claude --global --force` (sans `--no-hooks`), ou `/impeccable hooks on` |
| Télémétrie (choix de directions envoyés au catalogue) | `~/.impeccable/config.json` → `"telemetry": false` (`npx impeccable telemetry off`) | rien ne sort de la machine sans besoin | `npx impeccable telemetry on` |
| Mode live (`/impeccable live`) | non utilisé, par règle | peut lancer `claude`/`codex` **sans permissions ni bac à sable** pour appliquer des variantes | ne pas l'utiliser ; sinon `IMPECCABLE_LIVE_COPY_AGENT=chat` |
| `/impeccable init`, `document`, `world` dans ce dépôt | non lancés | créeraient `PRODUCT.md`, `DESIGN.md`, `.impeccable/` en doublon de `docs/product/` et `docs/design/` | seulement si on décide de remplacer nos docs |

Reste actif : la récupération du catalogue de directions sur impeccable.style quand un nouveau design
démarre (la coupure de télémétrie ne l'empêche pas).

## Faire un vrai audit

```bash
# détecteur déterministe (62 règles, sans IA), sur le code de l'app
npx impeccable detect apps/web packages/ui --json
```

Puis dans Claude Code : `/impeccable audit` (rapport P0–P3) et `/impeccable critique` (revue UX notée)
sur les écrans visés. Pour un audit au fil de l'eau, rallumer le hook le temps de la session (tableau
ci-dessus), puis le recouper.

## Quand rallumer le hook, et ce que l'humain fait

Seulement pour une session d'audit design dédiée, à la demande de l'humain (règle globale de Claude :
`~/.claude/rules/impeccable.md`) :

1. Claude prévient : le hook analysera chaque fichier UI édité, dans tous les projets, et téléchargera son
   moteur au premier usage ; il sera recoupé à la fin.
2. Claude réinstalle avec le hook ; **l'humain recharge Claude Code** (les hooks se lisent au démarrage).
3. Fin de l'audit : Claude réinstalle avec `--no-hooks`, vérifie `~/.claude/settings.json` ; **l'humain
   recharge Claude Code**.

Jamais pendant une epic ni une session non surveillée.
