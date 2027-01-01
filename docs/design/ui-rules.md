# Règles d'interface

> Ce que chaque écran de Binah Shelf doit respecter, et les composants partagés qui les portent

Décisions de l'utilisateur (27/11/2026), reprises de la page « 7 · Identité » de la maquette.

## Principes

- **Minimal d'abord.** Un écran montre ce qu'il faut pour décider ; le détail s'ouvre
  au tap (ligne `Tap` → Drawer). Pas de longs formulaires sur mobile.
- **Rapide et pas répétitif.** On ne redemande jamais une information déjà connue
  (adresse, numéro, moyen de paiement : préremplis, modifiables dans un drawer).
- **Modales, pas d'alarmes.** Pas de bandeau d'avertissement permanent : la mise en
  garde apparaît dans une AlertDialog au moment de l'action risquée.
- **Mobile : jamais de modale, toujours un drawer.** À ≤ 700 px, tout ce qui s'ouvre
  par-dessus l'écran (détail, choix, confirmation) monte par le bas ; la fenêtre
  centrée n'existe que sur ordinateur (décision de l'utilisateur, 27/11/2026).
- **Pas de cartes**, sauf les tuiles bento de l'accueil connecté. Les listes sont des
  lignes séparées par des filets.
- **Blanc, bleu, gris.** Une seule couleur d'action (`accent`). Les couvertures de
  livres apportent la couleur.
- **Livres d'abord.** Couvertures en grand, titres en serif, pastille « NN % pour vous »
  sur les recommandations.
- **Photos réelles.** Une annonce montre les photos du vendeur (présentoir) ; sans
  photo, une couverture générée (motif + titre) — jamais une image trouvée ailleurs.

## Composants partagés (`packages/ui`)

| Composant | Rôle | Référence maquette |
|---|---|---|
| `Overlay` (Dialog ≥ 701 px / Drawer ≤ 700 px) | un seul composant, poignée visible et bouton fermer masqué en mobile, pied de boutons en colonne inversée pleine largeur | `.overlay`, `.dialog`, `.handle` de `binah.css` ; boards de la page 1b |
| `AlertOverlay` | confirmation ; drawer par le bas en mobile (poignée, boutons en colonne inversée pleine largeur), fenêtre centrée sur ordinateur ; `role="alertdialog"` partout | `Compte-deconnexion-mobile`, `Vendeur-reglages-numero-mobile` |
| `TapRow` | ligne résumé (clé, valeur, extra, chevron) qui ouvre un Overlay | `.tap` ; `Livre-mobile`, `Checkout-mobile`, `Compte-mobile` |
| `BookCover` | couverture : photo réelle ou couverture générée (couleur, motif, titre) | `.cov` ; `Identite` (système photo) |
| `MatchPill` | « 94 % pour vous » | `.match` |
| `BentoGrid` / `Tile` | 4 colonnes (2 en mobile), variantes `ink`, `sky`, tailles `w2..w4`, `h2..h3` | `.bento`, `.tile` ; `Accueil-connecte` |
| `Rail` | rangée de couvertures, sur `SlideRow` | `.rail` |
| `SlideRow` | toute rangée qui défile de côté (ci-dessous) | — |
| `Logo` | marque + wordmark « BiShlf » (abréviation **uniquement** dans le logo ; partout ailleurs « Binah Shelf ») | `Logo` |
| `TopNav` / `TabBar` / `SellerNav` | navigation lecteur et vendeur ; un seul `TabBar` sert aux lecteurs et aux vendeurs (les boards `Tabbar` et `SellerTabbar` ne diffèrent que par leurs onglets) ; l'élément courant porte `aria-current="page"` ; dans `TopNav`, un seul style sur toutes les pages publiques : liens gris à côté du logo, trait dessiné sous le lien courant, recherche au centre (absente tant que celle du hero est à l'écran), icônes nommées dès 1280 px ; `SellerNav` garde le signet accent (`Signet`) sur ordinateur ; compteurs en pastille accent, cibles ≥ 44 px | `Nav`, `Tabbar`, `SellerNav`, `SellerTabbar` ; section « Navigation signet » de `binah.css` |
| `EmptyState` / `ErrorState` / `OfflineState` | états vides, erreur, hors ligne, 404 | `Etats` |
| `GlassBar` | barre fixe en verre (achat, recherche au pouce, paiement) | `.glass-panel` |

**Verre opaque** : les surfaces en verre restent à ~85–90 % de blanc (ou d’encre pour les
pastilles sombres), flou léger, bord clair net. L’app est blanche et bleue : la
transparence ne se voit pas et salit les bords. Une surface translucide passe par les
utilitaires `glass*` de `tokens.css` (valeurs dans `tokens.md`, section Verre), jamais par
un `backdrop-blur` ou un `bg-*/NN` posé à la main ; seuls les voiles des Overlays
(`bg-overlay`) restent transparents, ce sont des fonds, pas des surfaces.

**Rangées qui défilent de côté** (décision du propriétaire, 01/01/2027) : toujours
`SlideRow` (le `Carousel` de shadcn), jamais un défilement horizontal natif ni une barre.
Son seul enfant est la rangée (`ul`, `TabsList`…). Le doigt ou la souris la tire ; sur
ordinateur, une flèche apparaît du côté où il reste quelque chose. `current` amène
l’élément choisi en vue, `phoneOnly` laisse l’ordinateur poser la rangée en grille.

**Une seule recherche** (décision du propriétaire, 01/01/2027) : chaque entrée (champ de la
barre, « / », hero, « Chercher » de la barre d’onglets, liens « Chercher un livre » des états
vides et de la 404) ouvre le même panneau (`SearchDrawer` : fenêtre sur ordinateur, drawer
sur téléphone). Ces entrées sont des liens vers `/search` (sans JavaScript, la page), jamais
un second champ ni une liste déroulante. Avant la saisie, le panneau montre les livres en
stock et quelques recherches (`SearchPanel`) ; un nouveau « Chercher un livre » passe par
`LinkOrSearch`.

**Navigation mobile** (décision du propriétaire, 01/01/2027). La barre du haut : le logo à
gauche, l’étagère et le panier (avec son compte) à droite, cibles de 48 px. La barre d’onglets
(lecteur : Accueil, Chercher, Libraires, Moi) est ancrée au pied de l’écran, d’un bord à
l’autre, toujours visible (sauf au pied de page sur un téléphone tenu en largeur) ; elle est
dessinée comme une étagère, l’onglet courant est un livre debout, et loin dans une page il
devient « Haut », le retour en haut. Ce qui flotte au-dessus se place depuis `--tab-bar`.

**Hauteur des pages** : chaque page fait au moins la hauteur de l’écran, même vide ; le pied
de page commence au bas de l’écran au plus tôt, jamais au milieu (décision de l’utilisateur,
01/12/2026). Une seule règle, dans les coquilles (lecteur, vendeur, admin, Connexion, 404) :
la barre et le `<main>` forment une colonne `flex min-h-svh flex-col` (`screenColumn`), le
`<main>` prend la place libre (`flex-1`, dans `pageFrame`). `svh`, pas `vh` : jamais plus haut
que l’écran visible quand la barre d’adresse du téléphone est affichée. Aucune page ne fixe
sa propre hauteur pour ça.

shadcn/ui est la base (Dialog, Drawer via vaul, AlertDialog, Switch, Slider,
ToggleGroup) ; on l'habille avec les tokens, on ne la réécrit pas.

**Jamais d'élément natif** (décision du propriétaire, 06/12/2026) : un bouton est un
`Button`, un champ un `Input`/`InputGroupInput`/`InputOTP`, un libellé un `Label`, un
groupe un `FieldSet`/`FieldLegend`, un tableau un `Table`, une zone qui défile une
`ScrollArea`, une bulle d'aide un `Tooltip` (jamais `title=`), une confirmation un
`AlertOverlay` (jamais `alert/confirm/prompt`). Un contrôle dessiné sur mesure (puce, lien
texte, déclencheur de photo, rangée) est un `Button variant="bare"` : l'élément et le slot
de shadcn, l'allure portée par sa `className`, avec l'anneau de focus et l'état désactivé de
shadcn quand la `className` ne dessine pas les siens. `bare` seulement quand aucune autre
variante ne dessine ce contrôle. Une case, un choix, un curseur, un nombre : `Checkbox`,
`RadioGroup`, `Slider`, `Input inputMode="numeric"`, jamais `type="checkbox|radio|range|number"`. `pnpm run lint` refuse tout le reste
(`scripts/check-native-elements.mjs`) ; seules les primitives shadcn de `packages/ui`
enveloppent les éléments natifs.

## Accessibilité

- Chaque Overlay piège le focus, se ferme avec Échap et au clic sur le fond, rend le
  focus à son déclencheur.
- Cible tactile ≥ 44 px ; contraste AA (vérifié par la commande de contrôle des tokens).
- Les interrupteurs ont `role="switch"` et `aria-checked`.

## Ton des textes

Français, vouvoiement, phrases courtes. Slogan : « Acquiers l'intelligence, un livre à
la fois. » Sous-ligne : « Binah : l'intelligence qui discerne. Chaque livre en donne
une part. »
