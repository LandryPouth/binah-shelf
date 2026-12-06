# Design — la maquette est la cible

> La maquette haute fidélité est la référence visuelle de chaque écran : on la reproduit, on ne la réinvente pas

## Où la voir

- **En ligne (rendu réel, interactif)** : https://claude.ai/artifact/GTEcWHUVuHW7ctwii6dgDm
  — un canevas organisé en pages ; chaque board porte le titre cité ci-dessous.
- **Dans le dépôt (source lisible par un agent)** : `docs/design/maquette/<Board>.dc.html`.
  Le dépôt et la maquette en ligne ont été réalignés le 04/12/2026 (fusion dans les deux sens).
  Toute retouche d'un board se fait dans les deux : le fichier du dépôt, puis le même fichier
  envoyé au canevas en ligne (`project/<Board>.dc.html`).
  Chaque fichier contient le balisage, le CSS local (`<style>` du `<helmet>`), les
  textes exacts et la logique d'état (`class Component … renderVals()`).
  `binah.css` contient les styles partagés et les tokens ; `canvas.json` la liste des
  boards, leur taille et leur page.
- Les fichiers `.dc.html` ne s'ouvrent pas seuls dans un navigateur (ils dépendent du
  runtime du canevas) : pour voir le rendu, utiliser le lien en ligne.

## Comment s'en servir dans une story

1. La story nomme ses boards (desktop **et** mobile) dans `## UX` de `spec.md`.
2. Lire le `.dc.html` du board : structure, textes, états (`props`, `sc-if`).
3. Traduire avec les composants de `packages/ui` (voir `ui-rules.md`) et les tokens —
   jamais en recopiant le CSS de la maquette dans un composant d'app.
4. Reprendre les textes mot pour mot dans `apps/web/messages/fr.json`.
5. Vérifier le rendu à 390 px et 1440 px dans le navigateur (`cdt`) et décrire en
   texte, dans `## Result`, les écarts restants — aucune capture commitée.

Les données de la maquette (Aïcha, Page 237, les prix) sont des exemples : elles
deviennent des seeds de développement, jamais du contenu codé en dur.

## Carte des boards par epic

| Epic | Boards (fichiers `docs/design/maquette/`) | Routes |
|---|---|---|
| 01 Fondations | `Identite`, `Logo`, `Nav`, `Tabbar`, `SellerNav`, `SellerTabbar`, `Etats`, `Etats-mobile`, page « 1b · Mobile — drawers & modales » (motif Drawer/Dialog) | shell, `/books/[slug]` (squelette) |
| 02 Comptes | `Connexion`, `Connexion-mobile`, `Connexion-inscription-mobile`, `Compte`, `Compte-mobile`, `Compte-notifs-mobile`, `Compte-deconnexion-mobile` | `/login`, `/signup`, `/account` |
| 03 Boutiques | `Vendre`, `Vendre-mobile`, `Vendeur-inscription`, `Vendeur-inscription-mobile`, `Vendeur-vitrine`, `Vendeur-vitrine-mobile`, `Libraires`, `Libraires-mobile`, `Boutique`, `Boutique-mobile`, `Admin-guichet`, `Admin-guichet-mobile` (validation vendeur), `Code-whatsapp`, `Code-whatsapp-mobile`, `Code-whatsapp-etats-mobile` (copiés de la maquette en ligne le 01/12/2026) | `/sell`, `/sell/onboarding`, `/seller`, `/stores`, `/stores/[slug]`, `/admin` |
| 04 Catalogue | `Vendeur-ajout`, `Vendeur-ajout-mobile`, `Vendeur-ajout-isbn-mobile` (un seul formulaire, propriété `etat` : `rempli`, `suggestions`, `isbn`), `Admin-guichet` (références, photos), `Recherche-isbn`, `Recherche-isbn-mobile`, `Recherche-isbn-sans-edition`, `Recherche-isbn-sans-edition-mobile` (recherche par ISBN, « Autres éditions de ce livre »), `Livre`, `Livre-mobile` (libellé d'édition, prop `editions`) | `/seller/books/new`, `/search`, `/books/[slug]` |
| 05 Stock | `Vendeur-stock`, `Vendeur-stock-mobile` (la page « Mes livres » : 04-06 en pose la liste, l'epic 05 y ajoute le stock) | `/seller/books` (`/seller/stock` y redirige) |
| 06 Découverte | `Main`, `Accueil-mobile`, `Recherche`, `Recherche-mobile`, `Recherche-resultats-mobile`, `Recherche-filtres-mobile`, `Recherche-live`, `Recherche-live-mobile`, `Livre`, `Livre-mobile`, `Livre-recevoir-mobile`, `Livre-exemplaire-mobile`, `Favoris`, `Favoris-mobile` | `/`, `/search`, `/books/[slug]`, `/shelf` |
| 07 Panier & commande | `Panier`, `Panier-mobile`, `Panier-conflit-mobile`, `Checkout`, `Checkout-mobile`, `Checkout-recevoir-mobile`, `Commandes`, `Commandes-mobile`, `Vendeur-colis`, `Vendeur-colis-mobile`, `Vendeur-commande`, `Vendeur-commande-mobile`, `Vendeur-reglages` (livraison, retrait) | `/cart`, `/checkout`, `/account/orders`, `/seller/orders` |
| 08 Paiement & argent | `Paiement`, `Paiement-mobile`, `Checkout-payer-mobile`, `Vendeur-releves`, `Vendeur-releves-mobile` | `/checkout/pay`, `/seller/money` |
| 09 Remise & litiges | `Suivi`, `Suivi-mobile`, `Vendeur-remise-mobile`, `Litige`, `Litige-mobile`, `Admin-litige`, `Admin-litige-mobile`, `Vendeur-reglages` + `Vendeur-reglages-numero-mobile` (numéro de reversement) | `/account/orders/[id]`, `/seller/handover`, `/admin/disputes` |
| 10 Admin & support | `Admin-guichet`, `Admin-guichet-mobile`, `Aide`, `Aide-mobile` | `/admin`, `/help` |
| 11 Accueil connecté & demandes | `Accueil-connecte`, `Accueil-connecte-mobile`, `Accueil-connecte-gouts-mobile`, `Demande`, `Demande-mobile`, `Vendeur-demandes`, `Vendeur-demandes-mobile` | `/` (connecté), `/requests`, `/seller/requests` |
| Phase 2 — ne pas construire | `Clips`, `Agenda`, `Evenement`, `Carte`, `Vendeur-scan-mobile`, et le bloc « Le fil » d'`Accueil-connecte` | — |

## Fichiers

- `maquette/binah.css` — styles partagés ; le bloc `:root` et le bloc « V2 MINIMAL »
  (overlay, dialog, tap, match, bento) sont la source des tokens et des motifs.
- `brand/binah-shelf-logo.svg`, `binah-shelf-logo-mono.svg`, `binah-shelf-favicon.svg`
  — le logo final ; `brand/marks.py` le régénère (trois livres, le gauche penché,
  vagues bleues, point rouge `#D93A26`).
- `ui-rules.md` — les règles d'interface et les composants attendus.
- `tokens.md` — la table des tokens à porter dans `packages/ui`.
