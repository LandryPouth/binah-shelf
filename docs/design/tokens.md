# Tokens de design

> Les seules valeurs de couleur, typographie, rayon et ombre autorisées dans l'app, portées depuis `maquette/binah.css`

Source : `docs/design/maquette/binah.css` (`:root` lignes 8–30 et bloc « V2 MINIMAL »).
Les noms historiques de la maquette (`--laterite`, `--mangue`…) sont renommés ici par
rôle ; un agent ne réintroduit pas les anciens noms dans le code.

## Couleurs — interface (blanc, bleu, gris)

| Token | Valeur | Rôle |
|---|---|---|
| `paper` | `#F7F8FA` | fond de page |
| `surface` | `#FFFFFF` | dialog, drawer, champ, tuile |
| `ink` | `#11151B` | texte principal, bouton noir |
| `ink-2` | `#343B46` | texte secondaire fort |
| `muted` | `#5D6673` | texte secondaire, légendes |
| `line` | `#DDE2E9` | séparateurs, contours |
| `line-strong` | `#B7BFCA` | contour d’un bouton à filet (`--line-2` de la maquette) |
| `mist` | `#E3E8EE` | fond neutre (ancien `--sable`) |
| `accent` | `#2563A6` | **seule couleur d'action** (bouton principal, lien actif, pastille « % pour vous ») |
| `accent-strong` | `#1A4F86` | survol, texte d'accent, « Shlf » du logo |
| `accent-deep` | `#123A66` | tuile « ink » du bento, couvertures sombres |
| `accent-soft` | `#E4EEF9` | fond d'état sélectionné, pastille |
| `sky` | `#A9CBEE` | tuile « sky », avatar |
| `ok` / `ok-soft` | `#2C6A3E` / `#E1EEDD` | statut positif, « Neuf » |
| `danger` | `#B4261B` | erreur, action destructive |
| `dot` | `#D93A26` | **réservé au point du logo** |
| `phase2` / `phase2-soft` | `#6E56CF` / `#EFEBFB` | badge « Phase 2 » uniquement |
| `overlay` | `rgb(10 14 20 / .42)` | fond derrière dialog et drawer |

Couleurs d'illustration (fonds flous, murs de livres, couvertures générées) :
`#F09BBE`, `#B7C6E0`, `#BCD0A4`, plus les couleurs de couverture — jamais pour un
élément d'interface.

## Paires de contraste

Vérifiées par `pnpm run lint:tokens` avec les valeurs de `packages/ui/src/styles/tokens.css` :
chaque paire texte / fond utilisée dans l'interface atteint 4,5:1 (WCAG AA). Une nouvelle
paire s'ajoute ici avant d'être utilisée.

| Texte | Fond | Usage |
|---|---|---|
| `ink` | `paper` | texte courant |
| `ink` | `surface` | texte dans dialog, drawer, champ |
| `ink-2` | `paper` | texte secondaire fort |
| `muted` | `paper` | légendes |
| `muted` | `surface` | légendes dans un dialog |
| `surface` | `accent` | bouton principal |
| `accent` | `paper` | lien actif |
| `accent-strong` | `paper` | texte d'accent |
| `accent-strong` | `accent-soft` | état sélectionné, pastille |
| `ok` | `ok-soft` | statut « Neuf » |
| `danger` | `surface` | erreur |
| `paper` | `accent-deep` | tuile « ink » du bento |
| `ink` | `sky` | tuile « sky » |
| `phase2` | `phase2-soft` | badge « Phase 2 » |

## Logo

Vagues (du plus foncé au plus clair) : `#0B2545`, `#123A66`, `#1A4F86`, `#2563A6`,
`#3A7DC0`, `#5E9AD3`, `#8DBAE3`, `#C4DCF1` ; point `#D93A26`. Composant unique
`<Logo>` généré depuis `brand/binah-shelf-logo.svg` ; en dessous de 24 px, la
version aplats `brand/binah-shelf-favicon.svg`.

## Typographie

| Token | Police | Usage |
|---|---|---|
| `serif` | Instrument Serif (400, italique) | titres, prix mis en avant, wordmark |
| `sans` | Geist (300–700) | texte courant, boutons |
| `mono` | Geist Mono (400, 500) | numéros, codes, montants en tableau |

Chargées avec `next/font/google`, jamais par `<link>`.

## Forme et mouvement

| Token | Valeur |
|---|---|
| `radius-dialog` | 22 px (24 px en haut du drawer mobile) |
| `radius-field` / `radius-button` | 14 px / 16 px |
| `radius-tile` | 18 px (tuile du bento sur mobile ; `radius-dialog` sur desktop) |
| `radius-cover` / `radius-cover-spine` | 5 px côté tranche ouverte / 2 px côté dos (`.cov` de `binah.css`) |
| `radius-sheet` | 30 px (feuille de verre du formulaire, `.sheet` des planches Connexion) |
| `radius-wall-spine` | 6 px (dos du mur de livres derrière la feuille, `.wall span` des planches Connexion) |
| `radius-check` | 4 px (case à cocher) |
| `breakpoint-mobile` | ≤ 700 px : Dialog → Drawer |
| `breakpoint-wide` | ≥ 901 px : mise en page large (sommaire latéral et grand avatar de la planche Compte ; plus petits de 701 à 900 px) |
| animations | `bs-fade`, `bs-pop`, `bs-up`, `bs-signet` (signet de la navigation) de `binah.css`, ≤ 240 ms, désactivées si `prefers-reduced-motion` |
| animations du dock de la recherche (téléphone) | `bs-dock-join` (460 ms : la bulle ↑ arrive, touche la pilule « Filtres », s’écrase et se pose à 8 px), `bs-dock-hit` (460 ms : la pilule encaisse le choc), `bs-dock-leave` (260 ms, ease-in : la bulle repart), sur `--ease-spring` (ressort en `linear()`). Exception aux 240 ms, comme le pied de page : une arrivée déclenchée par le défilement, pas la réponse à un geste. Seuls translate, scale et opacity bougent. Sous `prefers-reduced-motion` : pas d’écrasement ni de trajet, la bulle apparaît en fondu sur place (transition d’opacité, 150 ms linéaire), le dock ne bouge pas, la barre d’onglets s’efface en fondu au lieu de glisser |
| animations du pied de page | `bs-draw` (l’étagère de l’accueil se dessine au trait), `bs-lift` (un livre sort du rang et y revient, en boucle lente), `bs-sway` (son signet bleu ondule) : lancées à l’arrivée du pied de page (seule exception aux 240 ms : c’est la fin de la page, pas une réponse à un geste), désactivées si `prefers-reduced-motion` |

## Ombres

Les ombres par défaut de Tailwind sont retirées (`--shadow-*: initial`) : seules celles-ci
existent, en classes `shadow-<token>`. Valeurs dans `packages/ui/src/styles/tokens.css`,
reprises de `binah.css`.

| Token | Source maquette | Usage |
|---|---|---|
| `hairline` | — | onglet actif, petits reliefs |
| `raised` | `.glass-panel` | popover, liste de select, barre fixe en verre |
| `bar` | `.glass-bar` | barre de navigation en verre ; adoucie le 01/12/2026 (demande de l’humain) : filet à 4,5 %, ombre longue et basse `0 18px 36px -26px` à 26 % |
| `dialog` | `.dialog` | Dialog et AlertDialog |
| `tile` / `tile-hover` | `.tile`, `a.tile:hover` | tuiles du bento |
| `cover` | `.cov` | couvertures de livres |
| `line` | `.match` | contour d'une pastille (filet `line`) |
| `line-strong` | `.btn-line` | bouton à filet (Google, Facebook) |
| `thumb` | — | poignée du curseur de prix de la recherche : cerclée d’encre à l’intérieur (1,5 px), posée par un filet `hairline` |
| `float` / `float-hover` | `.bsearch`, `.capsule` (v64) | îlots blancs de la barre : la recherche et la capsule étagère · panier · compte |
| `glass` | `.glass` | bord du verre des îlots flottants : filet d’encre net, ombre de flottement douce |
| `glass-soft` | — | même verre, ombre plus légère : îlots posés dans la barre |

## Verre

Le verre de `binah.css` (flou + saturation + ombre), en utilitaires de `tokens.css`. Il ne
se voit que sur du contenu : sur le papier uni, il se lit comme du blanc.

**Verre opaque** (direction du 30/11/2026) : l'app est blanche et bleue, la transparence ne
s'y voit pas et salit les bords. Chaque verre garde 86 à 92 % de sa surface (`surface`,
`paper` ou `ink`), un flou léger (12 à 20 px, saturation 1,4) et un bord clair net
(`--shadow-glass` : filet d'encre à 12 %, ombre de flottement douce, jamais de liseré blanc
ni de bord sombre). Toujours le préfixe `-webkit-backdrop-filter` (iOS Safari). Sans
`backdrop-filter` : 95 % ; sous `prefers-reduced-transparency` : surface pleine, sans flou.

| Utilitaire | Source maquette | Usage |
|---|---|---|
| `glass` | `.glass` | îlots flottants : barre d’onglets mobile (pilule ronde), pilule « Haut de page », pilule « Filtres » et bulle ↑ de la recherche — 92 % (relevé le 01/12/2026 : un texte de la page ne doit jamais se lire à travers un îlot) |
| `glass-soft` | — | îlots de la barre : recherche et capsule (ombre plus légère) — 88 % |
| `glass-bar` | `.glass-bar` | barres de navigation collantes (lecteur, vendeur, admin) — 90 % de `paper` |
| `glass-panel` | `.glass-panel` | barre fixe du bas (`GlassBar`) — 92 % |
| `glass-dark` | `.glass-dark` | pastilles sombres posées sur la page (hors ligne, « Photo de l’exemplaire ») — 86 % d’`ink` |
