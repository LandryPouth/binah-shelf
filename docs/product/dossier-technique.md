# Dossier de conception technique — Marketplace de livres physiques au Cameroun

> **Version :** 1.0 — 23 novembre 2026  
> **Statut :** cadrage fonctionnel et technique de référence, à transformer en spécifications détaillées et en backlog  
> **Périmètre géographique initial :** Cameroun  
> **Produit :** marketplace multi-vendeurs de livres physiques, sans stock détenu par la plateforme

---

## 1. Décisions produit à considérer comme acquises

Ce document intègre les décisions suivantes. Elles doivent rester les références tant qu'une décision produit explicite ne les remplace pas.

1. **La gestion de stock fait partie du MVP.** Un vendeur doit pouvoir créer, consulter, corriger et suivre les quantités disponibles dès la première version publique.
2. **Chaque vendeur ajoute les images de ses propres annonces.** La plateforme ne suppose pas qu'elle possède les droits sur une couverture trouvée ailleurs. Pour un livre d'occasion, les photos doivent représenter l'exemplaire réellement vendu.
3. **Le scan et l'OCR ne font pas partie du MVP.** Ils pourront être ajoutés plus tard pour lire un ISBN ou des informations bibliographiques et accélérer la création d'une référence ou d'une annonce. Le modèle de données doit toutefois permettre cette évolution.
4. **La plateforme ne possède pas de stock et n'achète pas les livres pour les revendre.** Le vendeur reste responsable des exemplaires, de leur état, de leur disponibilité et de leur préparation.
5. **Il s'agit d'une marketplace spécialisée dans les livres physiques**, neufs et d'occasion. Les ebooks, fichiers PDF, abonnements de lecture et livres numériques sont exclus du périmètre initial.
6. **Une commande ne contient que des livres d'une seule boutique.** Le panier multi-vendeurs est volontairement exclu du MVP.
7. **Le client paie sur la plateforme**, sous réserve de la mise en place d'un montage de paiement contractuellement et réglementairement validé avec un prestataire compétent.
8. **La réception est confirmée par un code à 4 chiffres**, généré par le système et communiqué au client. Le code est saisi par le vendeur ou le livreur autorisé après remise et inspection du colis.
9. **Trois modes de remise sont prévus :** livraison par le vendeur, livraison par un partenaire du vendeur, ou retrait par le client à un point de retrait convenu.
10. **Le vendeur reste responsable de son stock.** La plateforme fournit les outils, les alertes, les réservations temporaires et la traçabilité ; elle ne garantit pas physiquement l'existence des exemplaires.
11. **La page de détail d'un livre ne montre que la boutique de l'annonce.** Les autres boutiques n'apparaissent que si c'est le dernier exemplaire ou si cette boutique n'en a plus (voir 7.1). *Remplacée le 05/12/2026 par le propriétaire : la fiche livre liste toutes les offres en stock (règle P5 de `business-rules.md`, story 04-09).*
12. **Commission de 10 % sur les livres** (décision du 27/11/2026, remplace les taux de 5 % et 8 % du 3.1). Le taux est un paramètre, et il est copié sur chaque commande à sa création. Pas d'abonnement vendeur au MVP. *Amendée le 14/12/2026 par le propriétaire : les frais du prestataire de paiement s'ajoutent à la commission en un taux global sur le prix des livres, payé par le client au lancement, en une ligne « Frais de service » (story 08-03 ; taux lus de l'environnement de l'API, puis réglables dans l'administration avec la répartition client / boutique, story 08-12). Voir les règles A1 à A3 de `business-rules.md`.*
13. **Connexion par email et mot de passe, Google ou Facebook** (décision du 27/11/2026), sur le modèle de BeThl. Le numéro de téléphone est demandé à la première commande, pour la livraison ; il ne sert pas à se connecter.

## 2. Vision et objectifs

Construire une place de marché qui aide les librairies, revendeurs professionnels et boutiques spécialisées à présenter leur catalogue, gérer leurs disponibilités et vendre au-delà de leur audience habituelle, tout en permettant aux lecteurs de rechercher et commander des livres auprès de vendeurs identifiés.

La plateforme doit notamment :

- centraliser la découverte de livres proposés par plusieurs boutiques ;
- aider les vendeurs à numériser leur activité sans leur imposer de changer leur organisation commerciale du jour au lendemain ;
- rendre le stock visible et éviter autant que possible les ventes d'exemplaires déjà indisponibles ;
- rendre le prix, l'état du livre, le vendeur, les frais et les modalités de remise compréhensibles avant la commande ;
- apporter de la traçabilité dans le paiement, la commande, la remise et le traitement des litiges ;
- permettre à la plateforme de croître sans devenir propriétaire de l'inventaire ni opérateur logistique.

### 2.1 Principes de conception

- **Vendeur d'abord :** les vendeurs contrôlent leurs annonces, leurs prix, leur stock, leurs photos et leurs modes de livraison.
- **Référentiel commun, offres indépendantes :** plusieurs vendeurs peuvent vendre la même édition, mais chaque offre commerciale reste propre à sa boutique.
- **Traçabilité financière :** aucun solde vendeur ne doit être modifié arbitrairement ; chaque mouvement doit avoir une origine et une contrepartie.
- **Confiance sans promesse excessive :** le code de réception prouve une confirmation enregistrée, pas automatiquement l'authenticité, l'état ou le contenu exact du colis.
- **MVP exploitable :** commencer avec un monolithe modulaire, un seul pays, une seule devise et des processus compréhensibles.
- **Évolution préparée, sans construire trop tôt :** prévoir les points d'extension pour l'OCR, les imports, les applications mobiles et des services logistiques futurs sans les développer maintenant.

## 3. Modèle économique et tarification

Les montants ci-dessous constituent une **proposition de lancement à valider avec les vendeurs pilotes et les prestataires de paiement**. Ce ne sont pas des tarifs déjà contractés.

### 3.1 Tarification recommandée

> **Décision du 27/11/2026 :** la commission retenue est de **10 %** (voir décision 12). Les taux de 5 % et 8 % du tableau ci-dessous sont remplacés.

| Élément | Pendant le pilote | Après le pilote — proposition de référence |
|---|---:|---:|
| Création de compte vendeur | Gratuit | Gratuit |
| Ouverture de boutique | Gratuite | Gratuite |
| Publication d'une annonce | Gratuite | Gratuite |
| Abonnement mensuel obligatoire | Aucun | Aucun au lancement commercial |
| Commission marketplace | **5 %** du montant net des livres vendus et remis | **8 %** du montant net des livres vendus et remis |
| Frais de service facturés à l'acheteur | Aucun | Aucun au lancement |
| Frais de livraison | Affichés séparément, selon le mode choisi | Affichés séparément, selon le mode choisi |
| Frais du prestataire de paiement | Selon le contrat réel, sans frais inventés ni majoration cachée | Selon le contrat réel, sans frais inventés ni majoration cachée |

La période du tarif pilote doit être écrite dans les conditions du pilote (par exemple, 90 jours après ouverture ou une période convenue avec chaque vendeur). Le passage au tarif standard doit être annoncé à l'avance et accepté selon les conditions contractuelles. **Ne pas modifier le taux en cours de commande.**

### 3.2 Base de calcul

La commission s'applique uniquement au montant des livres effectivement vendu, après les réductions financées par le vendeur, et hors frais de livraison.

```text
Commission = taux applicable × montant net des livres

Montant net vendeur sur les livres
  = montant net des livres
  - commission marketplace
  - frais de paiement imputables au vendeur, si le contrat le prévoit
  - autres ajustements dûment documentés (remboursements, litiges, etc.)

Total payé par le client
  = montant net des livres
  + frais de livraison affichés
  + taxes/frais légalement applicables et affichés, le cas échéant
```

Les frais de livraison sont reversés ou réglés au bénéficiaire défini lors de la commande : vendeur-livreur, partenaire de livraison, ou autre bénéficiaire autorisé par le modèle contractuel. Ils ne sont pas inclus dans la base de calcul de la commission marketplace.

Les frais du prestataire de paiement doivent être négociés et connus avant le lancement. Le contrat précisera s'ils sont supportés par la plateforme, le vendeur ou partagés. S'ils sont répercutés au vendeur, ils doivent apparaître séparément dans son relevé. Ne pas ajouter une ligne de frais au client sans validation commerciale, contractuelle et juridique.

### 3.3 Exemple de tarification

Hypothèse : un client commande des livres pour **20 000 XAF** et choisit une livraison à **1 500 XAF**.

| Élément | Montant |
|---|---:|
| Sous-total des livres | 20 000 XAF |
| Livraison | 1 500 XAF |
| Total payé par le client | **21 500 XAF** |
| Commission pilote à 5 % sur les livres seulement | 1 000 XAF |
| Produit vendeur sur les livres avant frais PSP et autres ajustements | **19 000 XAF** |

Les 1 500 XAF de livraison sont affectés au bénéficiaire de cette livraison selon le mode sélectionné. Le coût du prestataire de paiement n'est pas simulé ici : il doit être remplacé par le tarif réel négocié. Au taux standard proposé de 8 %, la commission sur 20 000 XAF serait de 1 600 XAF.

### 3.4 Règles tarifaires complémentaires

- Une commande non payée ou non remise ne génère pas de commission définitive.
- En cas de remboursement complet, la commission correspondante est annulée ou créditée selon le mécanisme comptable convenu.
- En cas de remboursement partiel, la commission est recalculée sur la valeur des livres conservés par l'acheteur.
- Une promotion financée par le vendeur diminue la base de commission. Une promotion financée par la plateforme doit être enregistrée séparément comme dépense de promotion.
- Une vente annulée à cause d'un stock erroné ne doit pas produire de commission.
- Les taux et règles applicables sont enregistrés sur la commande au moment du paiement : une modification future de tarif ne recalcule jamais rétroactivement les anciennes commandes.
- Les obligations fiscales, la TVA éventuelle sur les frais de plateforme, la facturation et les responsabilités du vendeur doivent être confirmées avec un conseil fiscal local.

### 3.5 Évolutions tarifaires possibles — hors MVP

Ne pas ajouter ces éléments au MVP sauf besoin commercial confirmé : abonnements Pro, mise en avant payante, campagnes sponsorisées, outils d'analytics avancés, frais de traitement de commandes exceptionnelles ou services de catalogue assisté. Les fonctionnalités essentielles de publication et de gestion du stock doivent rester accessibles sans abonnement durant le lancement.

## 4. Marché, utilisateurs et rôles

### 4.1 Utilisateurs principaux

- **Visiteur :** consulte les livres, boutiques, prix, disponibilités et conditions de vente.
- **Acheteur :** crée un compte, commande, paie, suit sa commande et confirme ou conteste la réception.
- **Vendeur :** professionnel ou activité commerciale disposant d'une boutique, gérant son catalogue d'offres et son stock.
- **Livreur partenaire :** personne ou entreprise désignée par le vendeur pour une livraison particulière. Le MVP peut commencer sans compte livreur complet ; l'accès sécurisé à la confirmation doit néanmoins être prévu.
- **Support :** traite les demandes d'assistance et prépare les dossiers de litige sans pouvoir modifier librement les écritures financières.
- **Administrateur :** gère les utilisateurs, boutiques, catégories, contenus signalés, paramètres et opérations sensibles.

### 4.2 Rôles applicatifs

Proposition initiale : `VISITOR`, `CUSTOMER`, `SELLER`, `COURIER`, `SUPPORT`, `ADMIN`.

Les permissions doivent être contrôlées côté serveur et complétées par des vérifications de propriété. Le rôle `SELLER` ne donne accès qu'aux boutiques, annonces, stocks, commandes et relevés appartenant au vendeur connecté. Le rôle `COURIER` ne donne accès qu'aux livraisons qui lui sont assignées.

### 4.3 Vérification des vendeurs

Collecter progressivement les informations nécessaires à la confiance et au paiement : identité du responsable, nom commercial, téléphone vérifié, adresse ou zone d'activité, coordonnées de contact, informations de règlement et documents raisonnablement requis par le partenaire financier. Le niveau de vérification doit être défini avec le PSP et les obligations KYC applicables.

Ne jamais afficher publiquement les documents d'identité ou les coordonnées financières. Prévoir une revue manuelle des nouveaux vendeurs pendant le pilote.

## 5. Catalogue : références bibliographiques et annonces vendeurs

### 5.1 Séparer le livre de l'offre

Le modèle central distingue :

- **Book :** œuvre ou référence bibliographique générale ;
- **BookEdition :** édition précise lorsqu'elle est identifiable (ISBN, éditeur, année, format, langue, etc.) ;
- **Listing :** offre d'un vendeur pour un exemplaire ou un ensemble d'exemplaires de cette édition ;
- **ListingImage :** photos ajoutées par le vendeur pour illustrer sa propre offre.

Un même livre ou une même édition peut donc avoir plusieurs annonces, chacune avec un prix, un état, un stock, un descriptif et des photos propres à un vendeur.

### 5.2 Informations du livre

Champs bibliographiques recommandés :

- titre principal ;
- sous-titre ;
- auteur(s) ;
- éditeur ;
- ISBN-10/ISBN-13, facultatif si indisponible ;
- langue ;
- année de publication ;
- édition ;
- format (broché, relié, poche, etc.) ;
- nombre de pages, facultatif ;
- catégorie(s) ;
- résumé ou description éditoriale ;
- mots-clés.

Un vendeur peut proposer un ouvrage ancien ou local sans ISBN. Le formulaire doit donc permettre la création d'une référence sans ISBN, avec modération éventuelle.

### 5.3 Création d'une annonce par le vendeur

Le vendeur doit pouvoir :

1. rechercher une référence existante par titre, ISBN, auteur ou éditeur ;
2. sélectionner la bonne édition si elle existe ;
3. demander la création d'une nouvelle référence si aucun résultat ne correspond ;
4. saisir son prix et sa quantité disponible ;
5. indiquer l'état du livre ;
6. saisir une description commerciale et toute précision utile ;
7. téléverser ses propres photos ;
8. choisir les modes de remise et les zones desservies ;
9. publier, mettre en pause ou retirer son annonce.

La recherche du référentiel évite les doublons, mais ne doit pas bloquer les vendeurs qui ont des titres absents de la base. Les nouvelles références peuvent être publiées avec un statut `PENDING_REVIEW` ou selon une règle de modération définie.

### 5.4 État des livres

Pour les livres d'occasion, utiliser des états normalisés, accompagnés d'une explication lisible :

- `NEW` : neuf ;
- `LIKE_NEW` : comme neuf ;
- `VERY_GOOD` : très bon état ;
- `GOOD` : bon état ;
- `ACCEPTABLE` : état acceptable, défauts visibles à décrire.

La description doit signaler les annotations, pages manquantes, taches, couverture endommagée, humidité, reliure abîmée ou tout défaut significatif. L'administrateur peut suspendre une annonce dont les photos et la description induisent l'acheteur en erreur.

### 5.5 Images : responsabilité et règles

- Le vendeur téléverse les photos de l'offre depuis son appareil.
- Les images d'un livre d'occasion doivent être des photos réelles de l'exemplaire vendu, avec au moins la couverture et, si nécessaire, les défauts visibles.
- Pour un livre neuf, le vendeur peut fournir une photo de l'exemplaire ou une image de couverture dont il est autorisé à se servir. La plateforme ne doit pas supposer que toute image trouvée en ligne est libre de droits.
- Les images d'une annonce sont rattachées à `Listing`, pas automatiquement partagées avec toutes les offres du même `BookEdition`.
- Prévoir une image principale, un ordre d'affichage, une légende facultative et un contrôle de taille/type.
- Stockage : Cloudinary ou solution équivalente, avec accès sécurisé à l'upload, transformations d'image, limites de taille et suppression contrôlée.
- La plateforme peut modérer ou retirer les images qui violent les règles de contenu ou les droits de tiers.

### 5.6 OCR et scan — phase future

Le futur module pourra proposer : scan de code-barres/ISBN, OCR de la couverture, extraction titre/auteur/éditeur, recherche de correspondances dans le catalogue, et préremplissage d'une annonce. Le vendeur devra toujours confirmer les informations extraites avant publication. Conserver des champs de provenance et de confiance pour les données issues de l'OCR. Aucun OCR ne doit créer une annonce définitive ou modifier le stock sans validation humaine.

## 6. Gestion de stock — obligatoire dans le MVP

### 6.1 Modèle de stock

Le stock est géré par annonce et par vendeur, jamais par la référence bibliographique globale. Une édition peut avoir cinq annonces et donc cinq stocks indépendants.

Champs et notions recommandés :

- `quantityOnHand` : quantité physique déclarée par le vendeur ;
- `quantityReserved` : quantité temporairement réservée pour des checkouts en cours ;
- `quantityAvailable` : valeur calculée = `quantityOnHand - quantityReserved` ;
- `lowStockThreshold` : seuil d'alerte configurable ;
- `trackInventory` : doit être vrai pour les annonces vendues dans le MVP ;
- `allowBackorder` : faux par défaut ; les précommandes et ventes sans stock sont exclues du MVP.

Ne pas faire confiance à une quantité disponible calculée uniquement dans le navigateur. La décision finale doit être prise dans une transaction de base de données.

### 6.2 Fonctions du Seller Center

Le vendeur doit pouvoir :

- consulter le stock disponible par annonce ;
- augmenter ou diminuer une quantité avec motif ;
- faire un ajustement d'inventaire (ex. vente en boutique physique, perte, casse, erreur de comptage) ;
- visualiser l'historique des mouvements ;
- recevoir une alerte de stock bas ;
- désactiver une annonce ou la laisser automatiquement indisponible à zéro ;
- filtrer les annonces en stock, en rupture, en stock faible ou en brouillon ;
- consulter les quantités réservées et comprendre qu'elles ne sont pas disponibles pour une autre vente.

Un mouvement de stock doit être historisé : `OPENING_BALANCE`, `SALE`, `RESERVATION`, `RESERVATION_RELEASE`, `MANUAL_ADJUSTMENT`, `DAMAGE`, `LOSS`, `RETURN`, `CANCELLATION`, `ADMIN_CORRECTION`.

### 6.3 Réservation pendant le checkout

Le panier seul ne réserve pas le stock. À l'ouverture du checkout :

1. le serveur vérifie la disponibilité actuelle de chaque ligne ;
2. il crée une réservation temporaire atomique ;
3. il diminue la quantité disponible calculée et augmente la quantité réservée ;
4. il fixe une expiration (par exemple 10 à 15 minutes, configurable) ;
5. il associe la réservation au checkout et aux lignes de commande ;
6. si le paiement est confirmé dans la fenêtre autorisée, la réservation est convertie en vente ;
7. si le paiement échoue ou expire, la réservation est libérée.

La confirmation du paiement doit être idempotente. Un webhook reçu deux fois ne doit jamais réduire le stock deux fois. Si un paiement arrive après expiration et que le stock n'est plus disponible, le système ne doit pas confirmer la commande comme si de rien n'était : créer un état d'exception, suspendre le versement et enclencher le remboursement ou une résolution manuelle selon les règles du PSP.

### 6.4 Prévention des ventes simultanées

Protéger l'opération par transaction SQL et verrouillage approprié (`SELECT ... FOR UPDATE`, mise à jour conditionnelle, ou stratégie équivalente). Ajouter des tests de concurrence : deux clients essaient d'acheter le dernier exemplaire au même instant ; une seule réservation doit réussir.

### 6.5 Responsabilités du vendeur

Le vendeur s'engage à tenir son stock à jour, traiter rapidement les commandes, ne pas publier un exemplaire qu'il ne possède pas ou ne peut pas fournir, et signaler les erreurs. La plateforme journalise les ruptures et annulations liées à un stock incorrect pour suivre la fiabilité de chaque boutique.

## 7. Parcours client et marketplace

### 7.1 Découverte

- page d'accueil ;
- recherche par titre, auteur, ISBN, éditeur et mots-clés ;
- filtres par catégorie, langue, état, prix, vendeur, ville/zone et disponibilité ;
- pages livre/édition ;
- page boutique et profil vendeur ;
- annonces recommandées uniquement si elles sont disponibles et actives.

Toujours distinguer le livre et les offres : prix, état, stock, photos, délai et modes de remise appartiennent à l'annonce.

**Règle de la page de détail (décision du 27/11/2026) :** la page de détail d'un livre affiche **uniquement l'offre de la boutique de l'annonce consultée**. Les offres des autres boutiques qui ont le même livre ne sont pas montrées, sauf dans deux cas :

- **dernier exemplaire** chez cette boutique : un bloc discret sous le bouton d'achat (« Si celui-ci part, N autres boutiques l'ont ») ;
- **plus de stock** chez cette boutique : l'achat est désactivé, le client peut demander à être prévenu du retour en stock, les autres boutiques qui l'ont sont proposées, puis la possibilité de publier une demande de livre.

Il n'y a donc pas de comparateur d'offres sur la fiche : une carte de livre (accueil, recherche, favoris) représente l'exemplaire d'une boutique et affiche le nom de cette boutique, pas « N boutiques · dès X F ».

### 7.2 Panier mono-vendeur

Le panier contient des annonces d'une seule boutique. Si le client tente d'ajouter un livre d'une autre boutique, proposer de vider le panier ou de terminer la première commande avant d'en commencer une nouvelle. Ne pas fusionner plusieurs vendeurs dans une seule commande au MVP.

### 7.3 Checkout

Le checkout doit présenter : boutique et vendeur, lignes et quantités, prix des livres, réductions, mode de remise, frais de livraison, total, délai indicatif, coordonnées nécessaires, politique d'annulation/retour, moyen de paiement et conditions de confirmation de réception.

Les frais de livraison et leur bénéficiaire sont déterminés par l'option sélectionnée. Si le prix exact de livraison n'est pas connu, ne pas inventer un prix : demander un devis ou afficher clairement la méthode de calcul avant le paiement. Pour garder un checkout simple, le MVP peut limiter la livraison à des zones et tarifs prédéfinis par le vendeur.

### 7.4 Compte et suivi

Le client doit pouvoir retrouver ses commandes, le statut, le vendeur, le mode de remise, les informations utiles, les reçus et le canal de support. La plateforme ne doit pas révéler le code de réception au vendeur avant que le client le partage au moment de la remise.

## 8. Livraison, retrait et confirmation de réception

### 8.1 Modes de remise

- `SELLER_DELIVERY` : le vendeur effectue la livraison ;
- `SELLER_PARTNER_DELIVERY` : le vendeur remet le colis à son propre partenaire ;
- `CUSTOMER_PICKUP` : le client récupère le colis au lieu convenu.

La plateforme n'exploite pas son propre réseau de livreurs dans le MVP. Elle enregistre le mode choisi, le responsable, le coût, la zone, les instructions et les événements de suivi disponibles.

### 8.2 Code de réception à 4 chiffres

- Généré côté serveur avec un générateur cryptographiquement sûr ;
- associé à une livraison ou à une commande unique ;
- stocké sous forme de hash, jamais en clair ;
- visible au client dans son espace après que la commande est prête à être remise ;
- saisi par un vendeur ou un livreur autorisé ;
- valable une seule fois et pendant une période définie ;
- protégé par une limite d'essais, un délai entre tentatives et une journalisation ;
- régénération ou procédure de secours uniquement via un processus contrôlé.

Le code est communiqué à la personne qui effectue la remise, après que le client a inspecté les livres. Pour un retrait sur place, la même procédure s'applique.

### 8.3 Limites du code

Le code indique que la remise a été confirmée par une personne ayant accès au code. Il ne prouve pas automatiquement que le livre est authentique, complet, dans l'état annoncé ou que le bon exemplaire a été remis. Ajouter des contrôles complémentaires : horodatage, identité du remettant, commande, type de remise, éventuelles photos/preuves avec consentement et procédure de litige.

### 8.4 Litiges et incident de livraison

Prévoir : commande non remise, client absent, vendeur absent, colis perdu, livre endommagé, mauvais titre, état non conforme, quantité manquante, code refusé ou remise contestée.

Lorsqu'un litige est ouvert dans la fenêtre prévue, le versement concerné est placé en attente si le contrat de paiement le permet. Une équipe support peut demander des éléments aux deux parties, décider d'une solution selon la politique publiée, et enregistrer la décision. Un administrateur ne doit pas pouvoir modifier silencieusement un résultat financier.

## 9. Paiements, conservation des fonds et reversement

### 9.1 Principe fondamental

Séparer trois opérations :

1. **Encaissement :** le prestataire confirme le paiement du client.
2. **Conservation/affectation conditionnelle :** les fonds restent sous le contrôle légal et opérationnel du prestataire ou du mécanisme contractuel prévu, le temps que les conditions de remise soient remplies.
3. **Reversement :** après confirmation et absence de blocage, le montant dû au vendeur et au bénéficiaire des frais de livraison est réglé selon le contrat.

La plateforme doit éviter de recevoir et conserver elle-même des fonds appartenant à des vendeurs sur un compte bancaire ordinaire sans analyse juridique et montage autorisé. Le paiement conditionnel, le cantonnement, le split ou le reversement différé doivent être confirmés par écrit avec le prestataire et un conseil juridique compétent dans la CEMAC.

### 9.2 Recherche d'un partenaire de paiement

Évaluer les prestataires selon les critères suivants :

- encaissement web/app en XAF ;
- couverture réelle Orange Money, MTN MoMo et autres canaux pertinents ;
- capacité à traiter un modèle marketplace multi-vendeurs ;
- possibilité contractuelle de conserver/affecter les fonds et de différer le règlement après confirmation ;
- reversement à plusieurs vendeurs ou bénéficiaires ;
- API et webhooks signés ;
- remboursements et gestion des paiements tardifs ;
- KYC/KYB, plafonds, délais, frais et rapprochement ;
- gestion des litiges, incidents et réclamations ;
- conformité réglementaire CEMAC et statut exact de chaque entité contractante.

Orange Money Cameroun présente publiquement une offre de web paiement destinée notamment aux marketplaces. Cela constitue une piste de discussion, **pas une preuve que le service fournit le séquestre, le cantonnement ou le reversement conditionnel souhaité**. Ces fonctions doivent être obtenues par écrit et validées avant tout paiement réel. Voir les sources en fin de document.

### 9.3 États de paiement

Proposition : `CREATED`, `PENDING`, `PROCESSING`, `CONFIRMED`, `FAILED`, `EXPIRED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`, `REQUIRES_REVIEW`.

Conserver les tentatives séparément (`PaymentAttempt`) pour suivre chaque appel au PSP. Le statut interne ne doit pas être modifié sur la seule base d'une redirection navigateur ; utiliser la confirmation vérifiée du prestataire.

### 9.4 Reversement vendeur

États proposés : `NOT_ELIGIBLE`, `ELIGIBLE`, `ON_HOLD`, `PROCESSING`, `PAID`, `FAILED`, `CANCELLED`.

Conditions d'éligibilité : commande payée, remise confirmée, délai de contestation atteint si applicable, absence de litige ouvert, données de versement vérifiées et fonds réellement disponibles selon le PSP. Le paiement d'un vendeur ne doit pas être déclenché uniquement parce qu'un champ de commande est passé à `DELIVERED`.

### 9.5 Grand livre financier (ledger)

Mettre en place un ledger immuable en partie double dès que les flux réels démarrent. Enregistrer les montants en unités monétaires entières ou en `Decimal`, jamais en `float`.

Chaque écriture doit porter : devise, montant, compte débité/crédité, commande, paiement, vendeur/bénéficiaire, référence PSP, date, catégorie et clé d'idempotence. Les corrections se font par écritures de compensation, pas par modification silencieuse d'une ancienne écriture.

Exemples de comptes conceptuels : fonds en attente auprès du PSP, montant dû au vendeur, commission plateforme à recevoir, frais de paiement, montant dû au livreur, remboursements à traiter, réserve/litige.

Prévoir un rapprochement quotidien ou périodique entre le ledger et les rapports du PSP.

### 9.6 Webhooks et sécurité financière

- vérifier la signature ou le mécanisme d'authentification du PSP ;
- vérifier le montant, la devise, le bénéficiaire et la référence de transaction ;
- enregistrer le payload utile avec accès restreint et politique de rétention ;
- appliquer une clé d'idempotence ;
- traiter les événements de manière asynchrone et rejouable ;
- rejeter les transitions impossibles ;
- rapprocher régulièrement les transactions ;
- alerter en cas de paiement confirmé sans commande, de montant inattendu, de webhook dupliqué ou de paiement tardif.

## 10. Commandes, remboursements et règles métier

### 10.1 Statuts de commande proposés

`PENDING_PAYMENT` → `PAID` → `ACCEPTED` → `PREPARING` → `READY_FOR_HANDOVER` → `IN_DELIVERY` ou `READY_FOR_PICKUP` → `DELIVERED` → `PAYOUT_PENDING` → `COMPLETED`.

Branches possibles : `PAYMENT_FAILED`, `CANCELLED`, `DELIVERY_FAILED`, `DISPUTED`, `REFUND_PENDING`, `REFUNDED`, `PAYOUT_FAILED`, `REQUIRES_REVIEW`.

Tous les changements doivent passer par des règles métier contrôlées. Ne jamais permettre un passage arbitraire de `PENDING_PAYMENT` à `COMPLETED`.

### 10.2 Snapshots de commande

Au moment de la commande, enregistrer des copies immuables des informations utiles : titre, édition, ISBN si disponible, vendeur/boutique, état annoncé, photos ou références de photos, prix unitaire, quantité, réductions, frais, adresse ou point de retrait, mode de livraison et conditions acceptées. Un changement ultérieur dans l'annonce ne doit pas modifier l'historique de la commande.

### 10.3 Annulations et remboursements

Définir clairement les délais d'acceptation par le vendeur, les motifs d'annulation, les situations de remboursement, le remboursement partiel, les coûts de retour éventuels et le traitement d'une commande déjà remise. Ne pas promettre un remboursement automatique tant que l'API et le contrat du PSP ne le permettent pas.

### 10.4 Politique de qualité et d'authenticité

Interdire les livres contrefaits, piratés ou présentés de manière trompeuse. Le vendeur garantit qu'il est autorisé à vendre les exemplaires proposés et que les photos/descriptions ne violent pas les droits de tiers. Prévoir un canal de signalement, la suspension d'une annonce et un mécanisme de récidive.

## 11. Seller Center

Fonctionnalités indispensables :

- profil et paramètres de boutique ;
- onboarding et état de vérification ;
- création/édition de références et d'annonces ;
- téléversement et réorganisation des photos ;
- gestion du prix, de l'état, de la description et des catégories ;
- stock, mouvements, réservations et alertes ;
- commandes et actions de préparation ;
- paramétrage des modes et zones de livraison/retrait ;
- historique des ventes ;
- relevés de commission, frais et reversements ;
- gestion des coordonnées de paiement avec vérification renforcée ;
- liens publics partageables vers la boutique et les annonces ;
- statistiques de base : vues, clics, commandes, taux de conversion approximatif, ventes et ruptures.

Un vendeur ne doit pas pouvoir modifier les coordonnées de reversement sans procédure sécurisée, notification et délai de protection si le PSP le permet.

## 12. Administration et support

L'administration doit couvrir : gestion des comptes et boutiques, validation des vendeurs, catégories, références bibliographiques, demandes de fusion de doublons, annonces signalées, contrôle des images, commandes bloquées, remboursements, litiges, rapprochement des paiements, historique d'audit et configuration des paramètres commerciaux.

Toute opération sensible (validation vendeur, suspension, déblocage d'un payout, remboursement manuel, changement de coordonnées sensibles) doit être journalisée avec utilisateur, horodatage, motif et ancienne/nouvelle valeur. Pour les montants importants, envisager une validation à deux personnes.

## 13. Architecture technique recommandée

### 13.1 Choix d'architecture

Commencer par un **monolithe modulaire**, pas par des microservices. Le domaine financier, le stock et la commande nécessitent des transactions cohérentes ; un découpage prématuré augmenterait les risques et les coûts d'exploitation.

### 13.2 Stack indicative

| Couche | Proposition |
|---|---|
| Frontend | Next.js, TypeScript, Tailwind CSS, shadcn/ui |
| Internationalisation | next-intl ; démarrer en français, préparer l'anglais |
| Backend | NestJS, TypeScript, REST API versionnée |
| ORM / accès aux données | Prisma |
| Base relationnelle | PostgreSQL |
| Images | Cloudinary ou stockage objet équivalent |
| Validation | DTO NestJS + class-validator ou Zod selon conventions retenues |
| Documentation API | OpenAPI / Swagger |
| Jobs / files | BullMQ + Redis si les tâches asynchrones le justifient ; ne pas ajouter Redis uniquement par habitude |
| Tests | Jest, Supertest, Playwright |
| Observabilité | Sentry, logs structurés, métriques et alertes |
| Déploiement | frontend/API séparés ou même plateforme au début ; PostgreSQL managé avec sauvegardes |

### 13.3 Modules backend

- `identity` : authentification, sessions, vérification téléphone/email ;
- `users` : profils, préférences et coordonnées ;
- `seller-onboarding` : profils vendeurs, vérification et boutiques ;
- `stores` : boutiques, zones et options de remise ;
- `catalog` : livres, éditions, auteurs, éditeurs, catégories ;
- `listings` : offres, descriptions, prix, état, photos ;
- `inventory` : stock, mouvements, réservations et alertes ;
- `search` : recherche et filtres ;
- `carts` : panier mono-vendeur ;
- `checkout` : validation, prix et réservations ;
- `orders` : commandes, lignes et transitions ;
- `payments` : adaptateurs PSP, tentatives, webhooks ;
- `ledger` : écritures financières et rapprochement ;
- `commissions` : règles tarifaires et calculs ;
- `payouts` : reversements vendeurs/bénéficiaires ;
- `delivery` : modes de remise, événements et OTP ;
- `refunds` : annulations et remboursements ;
- `disputes` : litiges et décisions ;
- `notifications` : email, SMS et notifications in-app ;
- `analytics` : événements et agrégats ;
- `admin` / `audit` : outils d'administration et journalisation.

Les modules doivent communiquer par des services applicatifs ou des événements internes explicites. Éviter les appels circulaires et l'accès direct aux tables d'un autre domaine.

### 13.4 Frontend

Une seule application web avec des espaces séparés :

- `/` : marketplace publique ;
- `/books/[slug]` et `/stores/[slug]` : pages publiques ;
- `/account/*` : compte et commandes acheteur ;
- `/seller/*` : Seller Center ;
- `/courier/*` : espace minimal de livraison, seulement si nécessaire au pilote ;
- `/admin/*` : administration.

Le backend demeure l'autorité pour les permissions, les prix, les stocks et les statuts. Masquer un bouton dans le frontend n'est jamais une mesure d'autorisation.

## 14. Modèle de données indicatif

Ce modèle est un point de départ. Les noms et relations seront ajustés pendant la conception Prisma.

### 14.1 Identité et boutiques

- `User`, `Role`, `UserRole`, `Session`, `PhoneVerification` ;
- `SellerProfile`, `SellerVerification`, `Store`, `StoreMember`, `StoreLocation` ;
- `StoreDeliveryOption`, `StoreDeliveryZone`, `StorePickupPoint`.

### 14.2 Catalogue et annonces

- `Book`, `BookEdition`, `Author`, `BookAuthor`, `Publisher`, `Category`, `BookCategory` ;
- `Listing`, `ListingImage`, `ListingCategory` ;
- `CatalogSubmission` pour proposer une référence absente ou signaler un doublon.

Un `Listing` contient notamment : `storeId`, `bookEditionId` facultatif au début si référence non résolue, `titleOverride` si nécessaire, `description`, `condition`, `price`, `currency`, `status`, `publishedAt`.

### 14.3 Inventaire

- `Inventory` : `listingId` unique, `quantityOnHand`, `lowStockThreshold`, `trackInventory` ;
- `InventoryReservation` : `listingId`, `checkoutId`, `quantity`, `status`, `expiresAt` ;
- `InventoryMovement` : delta, type, motif, acteur, commande/réservation associée, date.

`quantityReserved` peut être agrégé à partir des réservations actives ou maintenu comme compteur transactionnel avec une stratégie de cohérence documentée. `quantityAvailable` doit être calculée comme quantité en main moins réservations actives.

### 14.4 Vente et paiement

- `Cart`, `CartItem`, `Checkout`, `CheckoutItem` ;
- `Order`, `OrderItem`, `OrderStatusHistory` ;
- `Payment`, `PaymentAttempt`, `PaymentWebhook` ;
- `LedgerAccount`, `LedgerTransaction`, `LedgerEntry`, `ReconciliationRun` ;
- `CommissionRule`, `Commission`, `SellerPayout`, `PayoutAttempt` ;
- `Refund`, `RefundItem`.

### 14.5 Livraison et support

- `Delivery`, `DeliveryAssignment`, `DeliveryEvent`, `DeliveryConfirmation`, `DeliveryOtpAttempt` ;
- `Dispute`, `DisputeEvidence`, `SupportTicket`, `AuditLog` ;
- `Notification`, `NotificationPreference`, `AnalyticsEvent`, `ProductView`.

### 14.6 Contraintes importantes

- IDs UUID ;
- devise initiale `XAF` ;
- montants en entier XAF ou Decimal selon les besoins du PSP, jamais en float ;
- timestamps stockés en UTC, fuseau local utilisé seulement pour affichage ;
- index sur ISBN, titre normalisé, auteur, slug, statut et date ;
- unicité adaptée des références ISBN/édition, sans interdire plusieurs annonces vendeurs ;
- snapshots sur les lignes de commande ;
- clés d'idempotence uniques pour opérations financières et réservations critiques ;
- soft delete pour les données commerciales lorsque nécessaire, sans effacer l'historique financier/audit ;
- suppression et conservation des données personnelles selon les obligations légales et la politique de rétention.

## 15. API REST indicative

Préfixe : `/api/v1`.

- `/auth/*`, `/users/*` ;
- `/seller/onboarding/*`, `/seller/store/*` ;
- `/books`, `/book-editions`, `/authors`, `/categories` ;
- `/seller/listings`, `/seller/listings/:id/images` ;
- `/seller/inventory`, `/seller/inventory/:listingId/movements` ;
- `/stores/:slug`, `/listings/:id` ;
- `/cart`, `/cart/items` ;
- `/checkout`, `/orders`, `/orders/:id` ;
- `/payments`, `/payments/webhooks/:provider` ;
- `/delivery/:id`, `/delivery/:id/confirm` ;
- `/seller/payouts`, `/seller/statements` ;
- `/disputes`, `/support/tickets` ;
- `/admin/*`.

Les routes de création de référence, modification du stock, changement de prix, confirmation de paiement, remboursement et reversement exigent des permissions spécifiques, validation stricte et journalisation.

## 16. Sécurité, confidentialité et conformité

### 16.1 Sécurité applicative

- authentification robuste et sessions révocables ;
- RBAC et vérification de propriété sur chaque ressource ;
- protection contre brute force sur login, OTP et endpoints sensibles ;
- validation de toutes les entrées ;
- contrôle des types, tailles et contenus des fichiers ;
- secrets en variables sécurisées, jamais dans le dépôt ;
- HTTPS partout ;
- limitation de débit, protection CSRF selon architecture, en-têtes de sécurité ;
- journalisation des actions sensibles sans stocker de secrets ;
- sauvegardes testées et procédure de restauration ;
- revue des dépendances et mises à jour de sécurité.

### 16.2 Données personnelles

Le projet traite des données de clients et de vendeurs : noms, numéros, adresses de livraison/retrait, historique d'achat, éléments de vérification et références de paiement. Il faut déterminer les rôles de responsable/sous-traitant, les bases légales, les durées de conservation, les droits d'accès/correction/opposition applicables, les transferts éventuels hors Cameroun, les contrats avec les fournisseurs et les procédures en cas d'incident.

La loi camerounaise n°2024/017 du 23 décembre 2024 relative à la protection des données personnelles doit être intégrée à l'analyse de conformité. Des sources juridiques spécialisées indiquent que le délai transitoire de 18 mois a expiré le 23 juin 2026 : il ne faut donc pas traiter la conformité comme un sujet à repousser. Faire valider la situation exacte par un juriste local, notamment pour l'hébergement, les transferts de données, les cookies/analytics, les prestataires externes, les droits des personnes et les procédures d'incident.

### 16.3 Cadre des paiements

Le règlement n°04/18/CEMAC/UMAC/COBAC encadre les services de paiement dans la CEMAC. Le statut et les autorisations des entités participant à l'encaissement, à la détention, à l'affectation et au reversement doivent être vérifiés avec un professionnel compétent et le partenaire financier. La plateforme ne doit pas se présenter comme un établissement de paiement ou un service de séquestre sans fondement légal et autorisation appropriée.

## 17. Notifications

Événements à couvrir : inscription et vérification, annonce publiée/rejetée, stock faible, nouvelle commande, paiement confirmé/échoué, commande à préparer, réservation expirée, remise planifiée, code disponible côté client, livraison confirmée, litige ouvert, remboursement, payout initié/réussi/échoué.

Canaux : email, SMS ou WhatsApp Business selon consentement, disponibilité et coûts, et notifications dans l'application. Un canal externe ne doit jamais être considéré comme la source de vérité de l'état de commande ou du paiement.

## 18. Recherche et analytics

### 18.1 Recherche MVP

PostgreSQL full-text search et index adaptés peuvent suffire au lancement. Normaliser accents, espaces et variantes courantes. Prévoir recherche par titre, auteur, ISBN, éditeur et catégorie. Ajouter un moteur dédié seulement lorsque le volume ou la pertinence l'exige.

### 18.2 Analytics

Suivre au minimum :

- nombre de vendeurs inscrits, vérifiés et actifs ;
- boutiques actives ;
- annonces publiées, disponibles et en rupture ;
- recherches sans résultat ;
- vues de livres et boutiques ;
- ajouts au panier et checkouts ;
- commandes payées, remises, annulées et remboursées ;
- GMV, commission nette et valeur moyenne de commande ;
- taux de réservation expirée ;
- exactitude du stock et annulations dues à une rupture ;
- délai moyen de préparation et de remise ;
- taux de litige et délai de résolution ;
- taux de réussite des paiements et des reversements.

Ne pas collecter plus de données personnelles que nécessaire pour ces analyses. Agréger et anonymiser les rapports dès que possible.

## 19. Qualité et stratégie de tests

### 19.1 Tests unitaires

Calcul commission, total checkout, disponibilité, transition de commande, règles de remboursement, OTP, droits et calculs de payout.

### 19.2 Tests d'intégration

Transactions stock, réservation/expiration, webhook PSP, ledger, rapprochement, upload d'image, vérifications vendeur et API des commandes.

### 19.3 Scénarios critiques à automatiser

1. Deux acheteurs essaient d'acheter le dernier exemplaire ; un seul obtient la réservation.
2. Une réservation expire et le stock redevient disponible.
3. Un paiement est confirmé deux fois par webhook : le stock et le ledger ne sont impactés qu'une fois.
4. Un paiement arrive après expiration de réservation.
5. Un vendeur tente de modifier le stock ou les commandes d'une autre boutique.
6. Un vendeur change ses coordonnées de reversement.
7. Le mauvais OTP est saisi plusieurs fois ; le mécanisme se bloque ou ralentit.
8. Un OTP déjà utilisé est présenté une seconde fois.
9. Un client ouvre un litige avant le payout ; le paiement est mis en attente si la mécanique du PSP le permet.
10. Un remboursement complet ou partiel ajuste commission, ledger et payout.
11. Une annonce d'occasion ne comporte pas les photos exigées ou masque un défaut important.
12. Une nouvelle référence bibliographique entre en modération et ne crée pas de doublon silencieux.
13. Un vendeur tente d'ajouter au panier une annonce d'une autre boutique.
14. Une quantité est corrigée manuellement ; le mouvement contient un motif et un auteur.

### 19.4 Critères d'acceptation MVP

- Le vendeur peut créer une boutique, une annonce, téléverser ses propres photos et gérer un stock réel.
- Une annonce en rupture ne peut pas être achetée.
- Le stock ne devient jamais négatif en cas de concurrence.
- Le client peut commander auprès d'un seul vendeur par commande.
- Le prix, la livraison, les règles de remise et le total sont présentés avant paiement.
- Le paiement n'est confirmé qu'après validation vérifiée du PSP.
- La commande ne devient éligible au reversement qu'après confirmation de remise et contrôles associés.
- Le support peut traiter les exceptions et litiges avec historique.
- Les calculs de commission et les mouvements financiers sont explicables et réconciliables.
- L'administration dispose d'un audit des opérations sensibles.

## 20. Roadmap de livraison proposée

### Phase 0 — Validation avant développement des paiements

- entretiens avec vendeurs pilotes ;
- validation des règles commerciales et de retours ;
- demandes de propositions aux prestataires de paiement ;
- avis juridique sur le modèle d'encaissement et de reversement ;
- validation du tarif pilote.

### Phase 1 — Fondation

- monorepo/applications et environnements ;
- PostgreSQL, Prisma, authentification, rôles ;
- journalisation, observabilité, sauvegardes ;
- conventions API et tests.

### Phase 2 — Vendeurs, boutiques et catalogue

- onboarding vendeur ;
- boutiques ;
- référentiel livres/éditions/auteurs/catégories ;
- demande de création de référence ;
- annonces vendeurs et upload de photos.

### Phase 3 — Gestion de stock (livrée avant le premier test de vente)

- stock par annonce ;
- mouvements et ajustements ;
- alertes ;
- réservations temporaires ;
- tests de concurrence et d'expiration.

### Phase 4 — Marketplace et commandes

- pages publiques ;
- recherche et filtres ;
- panier mono-vendeur ;
- checkout et snapshots ;
- Seller Center commandes et préparation.

### Phase 5 — Paiement et ledger

- intégration PSP sandbox ;
- webhooks idempotents ;
- ledger et rapprochement ;
- remboursements ;
- validation de conformité et contrat avant argent réel.

### Phase 6 — Livraison, OTP et reversement

- modes de remise ;
- événements de livraison ;
- OTP et confirmation ;
- litiges ;
- payouts conditionnels selon capacités contractuelles du PSP.

### Phase 7 — Pilote et amélioration

- pilote avec un petit groupe de vendeurs à Yaoundé ;
- suivi manuel des cas limites ;
- correction des problèmes de stock, catalogue et paiement ;
- extension graduelle à Douala puis autres villes selon la capacité opérationnelle.

## 21. Hors MVP explicite

- OCR, lecture automatique de couvertures et scan ISBN ;
- application mobile native ;
- panier multi-vendeurs et paiement consolidé ;
- stock appartenant à la plateforme ;
- entrepôt ou réseau de livraison opéré par la plateforme ;
- recommandations IA ;
- abonnements vendeurs, publicité et mise en avant payante ;
- import automatique depuis Instagram/WhatsApp ;
- vente d'ebooks ou contenus numériques ;
- expansion hors Cameroun ;
- intégrations ERP/comptables lourdes.

## 22. Risques et mesures de maîtrise

| Risque | Mesure de maîtrise |
|---|---|
| Stock déclaré incorrect | Réservations atomiques, mouvements, alertes, mesure du taux d'annulation et responsabilisation du vendeur |
| Annonces en doublon | Référentiel commun, recherche avant création, modération/fusion |
| Mauvaises photos ou état trompeur | Photos de l'offre, règles de description, signalement et sanctions |
| Paiement sans livraison | Partenaire de paiement capable de gérer le modèle conditionnel, OTP, litiges et rapprochement |
| Reversement juridiquement non conforme | Avis juridique et contrat PSP avant d'encaisser de l'argent réel |
| Fraude ou usurpation de compte vendeur | Vérification, MFA ou vérification renforcée, alertes et contrôle de changement de payout |
| Frais de paiement trop élevés | Négociation, transparence et suivi du coût par commande |
| Faible adoption des vendeurs | Onboarding accompagné, publication facile, coût d'entrée nul pendant le pilote |
| Faible demande | Pilote, entretiens, données de recherche sans résultat, mesure de conversion avant extension |
| Litiges de qualité | Conditions de vente claires, photos réelles, procédure de contestation et preuves proportionnées |

## 23. Questions à fermer avant le lancement public

1. Quel PSP accepte contractuellement le modèle marketplace, la conservation conditionnelle et le reversement multi-bénéficiaire ?
2. Le règlement au vendeur peut-il se faire sur Mobile Money, compte bancaire, ou les deux ? Quels sont les plafonds et délais ?
3. Qui supporte les frais exacts de paiement durant le pilote ?
4. Quel délai d'inspection/contestation après remise est raisonnable et réalisable avec le PSP ?
5. Quel est le délai maximal accordé au vendeur pour accepter et préparer une commande ?
6. Quelles zones de livraison sont réellement couvertes par chaque vendeur pilote ?
7. Quelle politique de retour s'applique aux livres neufs, d'occasion et aux défauts non signalés ?
8. Quels justificatifs vendeur sont exigés par le partenaire financier ?
9. Quelle politique de conservation des données et quels transferts hors du Cameroun sont nécessaires ?
10. Qui répond aux demandes de support et dans quels délais pendant le pilote ?

## 24. Références et points de vigilance réglementaires

Les liens suivants sont des points de départ pour une revue juridique et commerciale ; ils ne remplacent pas un avis professionnel.

- **BEAC — Règlements de la COBAC :** le portail officiel répertorie notamment le règlement n°04/18/CEMAC/UMAC/COBAC relatif aux services de paiement dans la CEMAC.  
  https://www.beac.int/supervision-bancaire/reglements-de-cobac/
- **Texte du règlement n°04/18 :**  
  https://www.beac.int/wp-content/uploads/2019/07/REGLEMENT-N-04-18-CEMAC-UMAC-COBAC-du-21-d%C3%A9cembre-2018.pdf
- **Orange Money Cameroun — Web paiement :** page présentant une offre de paiement web dédiée aux e-marchands et marketplaces. Il faut vérifier séparément les capacités de conservation conditionnelle, split et reversement avant d'en faire le fondement du produit.  
  https://orangemoney.orange.cm/fr/om-partenaires/partenaire-webpayment.html
- **Présidence de la République du Cameroun — Loi n°2024/017 du 23 décembre 2024 relative à la protection des données personnelles :**  
  https://www.prc.cm/en/news/the-acts/laws/7602
- **Enonchong Chambers — analyse sur la protection des données au Cameroun :** indique que le délai transitoire de 18 mois est arrivé à échéance le 23 juin 2026. À faire confirmer par un conseil local selon les traitements effectivement opérés.  
  https://www.enonchongchambers.com/practice/technology-and-data-protection/

---

**Fin du dossier technique.**  
Ce document sert de base de travail ; toute fonction liée à l'argent réel, à la conformité ou aux droits des consommateurs doit être validée avant mise en production.
