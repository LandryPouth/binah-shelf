# Roadmap — MVP Binah Shelf

> Les epics du MVP dans l'ordre ; seule l'epic en cours est détaillée en stories, les suivantes le sont au moment de les lancer

Objectif utilisateur : MVP en 1 mois, 2 au maximum. Ordre tiré du dossier technique
§20 (phases 1–6), adapté : le stock est livré avant toute vente, le paiement réel
attend un prestataire contractualisé. Chaque epic nomme ses boards — voir
`docs/design/README.md`.

| Epic | Résultat observable | Boards cibles | Prérequis humain |
|---|---|---|---|
| **01 Fondations** | Le monorepo tourne ; une fiche livre réelle s'affiche depuis Postgres, avec les tokens, le logo, les composants partagés et la navigation de la maquette. | Identite, Logo, Nav, Tabbar, SellerNav, SellerTabbar, Etats, page 1b | — |
| 02 Comptes | Un lecteur crée un compte (email, Google, Facebook), se connecte, gère son compte ; rôles lecteur / vendeur / admin. | Connexion*, Compte* | Clés OAuth Google et Facebook ; fournisseur d'email (mot de passe oublié) |
| 03 Boutiques | Un libraire ouvre sa boutique, l'admin la valide, elle apparaît publiquement. Le numéro du vendeur est vérifié par un code à 6 chiffres envoyé **sur WhatsApp** (décision du 28/11 : pas de fournisseur SMS au lancement ; boards Code-whatsapp*), derrière un adaptateur qui accueillera le SMS plus tard. | Vendre*, Vendeur-inscription*, Vendeur-vitrine*, Libraires*, Boutique*, Admin-guichet, Code-whatsapp* | Compte WhatsApp Business (Meta) : numéro dédié, vérification d'entreprise, moyen de paiement — le dev peut démarrer sur le numéro de test de Meta |
| 04 Catalogue & annonces | Un vendeur ajoute un livre (référence partagée + son annonce + ses photos) ; publié aussitôt, sans vérification des fiches (décidé par le propriétaire le 05/12/2026). | Vendeur-ajout* | Compte Cloudinary |
| 05 Stock | Le vendeur suit et corrige son stock ; mouvements, alertes ; réservation 15 min ; jamais négatif sous concurrence. | Vendeur-stock* | — |
| 06 Découverte | Accueil public, recherche + filtres, fiche livre (règle P5, réécrite par 04-09 : toutes les offres du livre), étagère (favoris). Recherche en direct (décision du 28/11) : PC, liste déroulante large sous la recherche, Entrée ou loupe → page complète ; mobile, la loupe déplie la recherche dans la barre, résultats en drawer au-dessus du clavier avec « Voir les N résultats » ; sur l'accueil, la recherche de la barre attend que celle du hero soit dépassée. Test clavier sur émulateur Android, barre d'onglets masquée clavier levé. | Main, Accueil-mobile, Recherche*, Recherche-live*, Livre*, Favoris* | — |
| 07 Panier & commande | Panier mono-boutique, checkout avec modes de remise et frais du vendeur, commande créée avec snapshot ; le vendeur voit ses colis. | Panier*, Checkout*, Commandes*, Vendeur-colis*, Vendeur-commande*, Vendeur-reglages | — |
| 14 Socle MVP | Portages de bethl, déjà faits et testés là-bas, pour un MVP solide : les pannes remontent dans Sentry sans données personnelles (sans DSN, rien n'est envoyé) ; pas de numéro, de lien ni d'email dans les textes des libraires ; limites par compte (et IPv6 par /64) sur panier, commande et annonces ; chaque tâche planifiée tourne une seule fois ; le libraire reçoit un email à chaque commande payée ; SEO (sitemap, robots, noindex des pages privées, JSON-LD Book/Offer en XAF, hreflang) ; parcours clés testés chaque nuit dans un navigateur sur leur propre base. **Lancée juste après l'epic 07, avant l'epic 11** (décision du propriétaire du 11/12/2026). | — | Aucun pour livrer (Sentry s'active avec ses DSN à l'epic 13) |
| 08 Paiement & argent | Paiement Mobile Money via un adaptateur (sandbox), webhooks idempotents, ledger, commission 10 %, relevés vendeur. | Paiement*, Checkout-payer-mobile, Vendeur-releves* | Choix et contrat du prestataire de paiement ; avis juridique avant argent réel |
| 09 Remise & litiges | Code à 4 chiffres, suivi, saisie du code par le vendeur, litige, reversement conditionnel. | Suivi*, Vendeur-remise-mobile, Litige*, Admin-litige*, Vendeur-reglages-numero-mobile | Capacités de reversement du prestataire |
| 10 Admin & support | Guichet de modération, audit, réglage du taux, aide, boîte à idées. | Admin-guichet*, Aide* | — |
| 15 Vraies couvertures et titres bilingues | Les cartes de livre montrent la vraie couverture de l'édition (Open Library, par ISBN-13 exact, copiée une fois sur Cloudinary), la photo principale de l'exemplaire le moins cher en repli ; sans couverture valable, la photo du vendeur est obligatoire ; le vendeur choisit la photo principale de son exemplaire (une seule, la première à défaut), chargée en premier partout ; un titre n'est jamais traduit : une table d'alias vérifiés par l'admin fait trouver « Une vie de boy » en tapant « Houseboy » (« Paru en anglais sous le titre … »), amorcée par 100 à 300 paires tirées de sources ouvertes (Open Library, Wikidata CC0, BnF ; jamais ISBNdb ni Google Books). **Après la fin de l'epic 12, avant l'epic 11** (décisions du propriétaire des 12 et 13/12/2026). | Vendeur-ajout*, Recherche*, fiche livre | Adresse de contact pour Open Library ; avis juridique conseillé sur les couvertures |
| 11 Accueil connecté & demandes | Accueil bento (suggestions par règles, similaires, en route, étagère), demandes de livres et réponses des libraires, alertes prix/stock. Meta n'autorise qu'une URL de webhook par app et le `/webhooks/whatsapp` de la story 03-06 vit dans le module de vérification du téléphone : la première story de l'epic extrait donc un module webhook Meta partagé avant de lire les messages (décision humaine du 02/12). | Accueil-connecte*, Demande*, Vendeur-demandes* | Alertes par WhatsApp (même compte que l'epic 03) ; SMS seulement si un fournisseur est ajouté |
| 12 Bilingue fr/en | `/en` (français sans préfixe), langue choisie gardée sur le compte, erreurs et emails dans la langue du destinataire, tous les écrans en anglais, formats par langue ; textes des libraires traduits automatiquement (module `@binah/translation`, DeepL simulé tant que la clé manque), interrupteur dans `/admin` ; la CI garde les deux catalogues (décision du propriétaire du 11/12/2026). La story 12-01 passe avant l'accueil connecté de l'epic 11. | les boards existants, texte en anglais | Clé DeepL (simulé sans elle) ; relecture de l'anglais |
| 13 Mise en ligne | Preview puis production : Vercel + Render + Postgres managé, domaine, Sentry (DSN des projets api et web, code livré par l'epic 14), sauvegardes. À reprendre de bethl (décision du propriétaire du 11/12/2026) : la checklist de lancement et les guides de déploiement et de sécurité (bethl `docs/plans/launch-checklist.md`, `docs/deployment.md`, `docs/security/*` : loi camerounaise 2024/017 sur les données, SPF/DKIM/DMARC de Resend, clés FIDO2, preview séparée de la prod) ; une sauvegarde quotidienne chiffrée hors de l'hébergeur avec test de restauration (spécifiée par bethl story 50-04) ; en-têtes de sécurité et `security.txt` (bethl story 50-02) ; **pages légales** (CGU, confidentialité, mentions) et CGU acceptées à l'inscription (bethl epic 65, stories 65-01 et 65-02), obligatoires avant d'encaisser ; si Postgres va sur Neon gratuit, un health check économe et une alerte de quota (bethl `apps/api/src/health/*`, `.github/workflows/neon-usage-alert.yml`). | — | **Feu vert explicite**, comptes et domaine ; DSN Sentry ; Search Console |

`*` = desktop et mobile (et leurs états drawer de la page 1b).

## Phase 2 (après le pilote)

Fil social et suivre un libraire, clips, sorties littéraires, carte des boutiques,
scan ISBN / OCR, application native (étude de disponibilité Apple / Google au
Cameroun à faire).

## Avant le premier paiement réel (dossier technique §20 phase 0, §23)

Entretiens avec 2–3 libraires pilotes ; choix du prestataire de paiement ; avis
juridique sur l'encaissement et le reversement ; politique de retour ; zones de
livraison réelles des pilotes.
