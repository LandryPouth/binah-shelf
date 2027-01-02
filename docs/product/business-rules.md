# Règles métier

> Les règles que le code doit faire respecter, chacune avec sa source ; le serveur en est toujours l'autorité

Sources : `dossier-technique.md` (§ et décisions numérotées), décisions de
l'utilisateur datées, `etude-initiale.md`. Une règle qui change ici change d'abord
dans le dossier technique.

## Produit

| # | Règle | Source |
|---|---|---|
| P1 | Marketplace de **livres physiques** neufs et d'occasion. Pas d'ebook, PDF ni abonnement de lecture. | décision 5 |
| P2 | La plateforme ne possède **aucun stock** et n'achète rien ; le vendeur est responsable de ses exemplaires, de leur état et de leur préparation. | décisions 4, 10 |
| P3 | **Le livre et l'offre sont distincts** : une référence (titre, auteur, ISBN, éditeur, édition) partagée ; prix, état, stock, photos, délai et modes de remise appartiennent à l'annonce de la boutique. | §5.1, §7.1 |
| P4 | Chaque vendeur publie **ses propres photos** ; pour l'occasion, elles montrent l'exemplaire vendu. Amendée par le propriétaire (12/12 et 13/12/2026, story 15-01) : les photos de l'exemplaire sont obligatoires, sauf si son édition a une couverture valide et que le vendeur la garde (« Utiliser cette couverture ») ; un exemplaire publié a entre 1 et 6 images, la couverture gardée comptant pour une ; une carte de livre montre d'abord la couverture de l'édition. Story 15-08 (propriétaire, 13/12) : la couverture est cherchée en arrière-plan et n'entre au catalogue qu'à la publication d'un exemplaire qui la garde, jamais depuis un brouillon ; tant qu'elle est en cours, elle prend une des 6 places mais ne suffit pas pour publier sans photo. Sources : `docs/product/data-sources.md`. | décision 2, §5.5 ; stories 15-01, 15-08 |
| P5 | La **fiche livre liste toutes les offres en stock du livre**, chacune avec sa boutique, ses photos, son état, sa description et son prix, de la moins chère à la plus chère ; une carte de livre = un livre, toutes langues confondues (story 15-11), sous le titre de la langue du site quand le lien entre les titres est sûr (story 15-12) ; la fiche dit la langue de chaque exemplaire quand elles diffèrent et propose alors d’en choisir une (`?language=`) ; un exemplaire rejoint la version de son titre dans sa langue, et changer sa langue le déplace sans toucher ceux des autres boutiques (story 15-13). Même mise en page pour chaque livre ; un exemplaire épuisé ou retiré n'y figure pas. Remplace la règle « seulement la boutique de l'annonce » et l'interdiction du comparateur (story 06-03). | décidé par le propriétaire le 05/12/2026 (stories 04-09, 04-10) ; avant : décision 11, §7.1 |
| P7 | Ajouter et modifier un livre passent par **un seul studio** dont le brouillon s'enregistre à la frappe, côté serveur (retrouvé sur un autre appareil). Un brouillon peut être incomplet ; seul un brouillon complet se publie. **Un exemplaire publié ne change que quand ses modifications sont publiées** (« Publier les modifications ») : les lecteurs ne voient jamais une saisie en cours. Changer d'édition est refusé tant que l'exemplaire est réservé. | décisions 7 et 10 de l'epic 15 (13/12/2026), story 15-06 |
| P8 | **L'ISBN d'abord** : le studio demande l'ISBN en premier. Un ISBN connu (catalogue Binah, sinon Open Library) remplit la fiche, et les faits venus de cette source (titre, auteur, éditeur, année, pages, langue) sont **verrouillés** : le serveur refuse un autre titre ou auteur pour cet ISBN (409 `ISBN_OTHER_BOOK`) et impose les détails connus. Les titres sont gardés tels que publiés, jamais traduits. Un vendeur signale une erreur (« Signaler une erreur ») ; seul l'admin corrige, pour toutes les boutiques, avec une raison journalisée (D1). **Le catalogue n'est écrit qu'à la publication** : une recherche ou un brouillon ne crée aucune édition (un cache des réponses par ISBN, à part, évite seulement un second appel). Sans ISBN, ou ISBN inconnu, la fiche se remplit à la main. **L'ISBN se complète en tapant** : dès 4 chiffres, au plus 3 livres du catalogue Binah (jamais Open Library) dont l'ISBN commence ainsi (ou 978 + ces chiffres pour un ancien ISBN-10), ceux de la boutique d'abord ; rien quand plus de 50 correspondent et qu'aucun n'est à elle ; une clé de contrôle fausse propose « Vouliez-vous dire… ». Le choix passe par la recherche ci-dessus, qui remplit et verrouille. | propriétaire, 13/12/2026 et 14/12/2026 ; stories 15-07, 15-09 |
| P6 | Pas d'OCR ni de scan au MVP ; le modèle de données le permet plus tard. | décision 3 |

## Compte

| # | Règle | Source |
|---|---|---|
| C1 | Connexion par **email + mot de passe, Google ou Facebook**, comme BeThl. | décision 13 (27/11/2026) |
| C2 | Le **numéro de téléphone** est demandé à la première commande (livraison) ; il ne sert pas à se connecter. | décision 13 |
| C3 | Rôles : lecteur, vendeur (propriétaire de boutique), admin/support. Les permissions sont vérifiées côté serveur ; masquer un bouton n'est pas une autorisation. | §4.2, §13.4 |

## Stock et panier

| # | Règle | Source |
|---|---|---|
| S1 | La gestion de stock est dans le MVP : créer, consulter, corriger, suivre ; chaque changement est un **mouvement** avec motif. | décision 1, §6 |
| S2 | Le stock disponible **ne devient jamais négatif**, même avec deux acheteurs simultanés. | §6.4, §19.4 |
| S3 | Le checkout **réserve** les exemplaires **15 min** ; la réservation expire seule et rend le stock. | §6.3 |
| S4 | Une annonce en rupture ne peut pas être achetée. | §19.4 |
| S5 | **Une boutique par panier et par commande.** Ajouter un livre d'une autre boutique propose de vider le panier ou de terminer la commande en cours. | décision 6, §7.2 |

## Argent

| # | Règle | Source |
|---|---|---|
| A1 | **Commission 10 %** du montant net des livres, **jamais sur la livraison**. Amendée par le propriétaire (14/12/2026, epic 08) : les frais MMGate s'y ajoutent en un **taux global** (commission + frais du prestataire) appliqué au prix des livres ; le calcul et les frais gardés sur la commande sont la story 08-03 (taux lus dans `COMMISSION_RATE_BPS` et `PROVIDER_FEE_BPS`, tout au client) ; le réglage des taux, des frais et de la **répartition client / boutique** dans l'admin est la story 08-12 (qui remplace 10-06) : ils se règlent dans « Guichet · Réglages » (`/admin/settings`), avec une raison gardée au journal ; `COMMISSION_RATE_BPS` et `PROVIDER_FEE_BPS` ne servent plus que de valeurs par défaut tant qu'aucun réglage n'est enregistré. | décision 12 (27/11/2026) ; propriétaire, 14/12/2026 |
| A2 | Le taux et les règles sont **copiés sur la commande** ; un changement de taux ne recalcule jamais une commande passée. Depuis l'epic 08, la copie se fait **à la création de la commande** (le client voit et paie les frais de service), plus au paiement. | §3.4 ; story 08-03 |
| A3 | Pas d'abonnement vendeur. ~~Pas de frais acheteur au MVP.~~ Amendée par le propriétaire (14/12/2026) : **au lancement, le client paie tout le taux global** (commission + frais MMGate), en une ligne « Frais de service » visible avant de payer ; la part de la boutique est réglable sans changer de code (« Guichet · Réglages », story 08-12) et les textes vendeur la suivent. | décision 12, §3.1 ; propriétaire, 14/12/2026 |
| A4 | Le client paie sur la plateforme ; le paiement n'est confirmé **que par un retour vérifié du prestataire** (webhook signé, idempotent), jamais par le navigateur. | décision 7, §9.6 |
| A5 | Tout mouvement d'argent est une **écriture de ledger** avec origine et contrepartie ; aucun solde n'est modifié à la main. Les frais pris par MMGate et les retraits du propriétaire s'écrivent de même, dans « Guichet · Argent » (`/admin/money/entries`, story 08-16) : une ligne ne change jamais, elle s'annule par une ligne inverse, et un retrait ne dépasse jamais « à vous » (revenu, moins les frais, moins les retraits, moins les dettes des boutiques). Le grand livre est comparé chaque nuit au solde MMGate, sans rien déplacer ; un écart inexpliqué est dit au propriétaire (story 08-09). | §2.1, §9.5 ; stories 08-09 et 08-16 |
| A6 | Une commande ne devient **éligible au reversement qu'après confirmation de remise**. Commande non payée ou non remise = pas de commission définitive. | §3.4, §19.4 |
| A7 | Changer les coordonnées de reversement passe par une vérification renforcée, une notification et un délai de protection. | §11 |
| A8 | **Séquestre à nous** (MMGate n'en a pas) : l'argent d'une commande payée est *retenu* ; il est **libéré 24 h après la saisie du code de remise** (ou la confirmation à la main 09-03), jamais pendant un litige ouvert. Sans remise, **jamais de libération automatique** : alerte au propriétaire 7 jours après le paiement, puis remboursement. Un remboursement dû et pas encore écrit au grand livre bloque aussi la libération. Tenu par la story 08-04 (argent retenu) et la story 08-13 (libération, alerte à 7 jours). | propriétaire, 14/12/2026 (epic 08) ; 7 jours au lieu de 14 : 15/12/2026 |
| A9 | **Versements** : un par boutique et par jour, à **10 h**, minimum **500 F** ; le nom du titulaire du numéro est vérifié avant le premier versement. Au plus 500 000 F par versement, le reste un jour suivant ; le lot de 10 h est la story 08-06. | propriétaire, 14/12/2026 |
| A10 | **Confiance à la boutique** : un client peut l'activer pour une boutique après 3 commandes remises chez elle sans litige perdu par la boutique, jamais pour une boutique approuvée depuis moins de 2 mois ; l'argent est alors libéré dès la remise du code et versé au lot de 10 h suivant. Coupée par le client à tout moment, suspendue pendant un litige ouvert avec la boutique, perdue si un litige est tranché contre elle. Interrupteur admin : Off / Partenaires / Toutes. | propriétaire, 14/12/2026 (story 08-08) |
| A11 | **Dette de la boutique** : un remboursement dû alors que l'argent est déjà libéré devient un solde négatif « à rembourser », déduit des versements suivants ; le client est remboursé quand la dette est couverte ; si la boutique ne vend plus, l'admin tranche. | propriétaire, 14/12/2026 |
| A12 | **Remboursement partiel** au MVP : un ou plusieurs livres d'une commande (ex. 1 livre abîmé sur 3), avec leur part des frais de service. Le système de retours complet est l'epic 17. | propriétaire, 14/12/2026 |

## Remise

| # | Règle | Source |
|---|---|---|
| R1 | Deux modes : livraison par la boutique elle-même, ou retrait à la boutique. Le prix de livraison est fixé par la boutique pour chaque quartier, à l'avance ; pas de prix inventé. | décision du propriétaire, 12/12/2026 (remplace la décision 9, §7.3) |
| R2 | **Code de réception à 4 chiffres**, généré par le système, donné par le client à la remise, saisi par le vendeur ou le livreur. Le vendeur ne le voit jamais avant. | décision 8, §8.2, §7.4 |
| R3 | Le code prouve une confirmation enregistrée, pas l'état du colis ; un litige reste possible après. | §8.3, §8.4 |
| R4 | **Raisons de remboursement : liste fermée.** Valables : pas reçu (sans code de remise), code saisi sans avoir eu les livres, mauvais livre ou mauvaise édition, état pire que décrit, abîmé ou pages manquantes, livre manquant. **Jamais** : changement d'avis, déjà lu, trouvé moins cher. Preuve proportionnée : rien pour « pas reçu » (le code fait foi) ni pour « livre manquant » ; une photo de la couverture ou de la page ISBN pour « mauvais livre » ; une à trois photos du défaut pour l'état. Fenêtre : 24 h après la remise (alignée sur la libération du séquestre). La boutique répond d'abord ; l'admin tranche en dernier recours. | propriétaire, 14/12/2026 ; stories 09-04, 09-05 |

## Fiabilité

| # | Règle | Source |
|---|---|---|
| F1 | Lecteurs et boutiques ont un niveau calculé à partir de faits : **Nouveau, Fiable, Très fiable, À surveiller**, avec la même règle pour les deux. Chacun ne voit que le sien. | epic 18, story 18-01 |
| F2 | Une commande remise peut compter à partir de 24 h après la remise, une fois ses litiges terminés, jamais pour la partie contre qui un litige est tranché ; une seule par lecteur et boutique sur 30 jours glissants, la plus ancienne d'abord (une commande attend tant qu'une plus ancienne de la paire, de moins de 30 jours, n'est pas jugée), à partir de 1 000 F de livres gardés ; jamais une commande remboursée en entier, ni passée par le propriétaire de la boutique, ni avec le numéro de la boutique comme numéro du destinataire ou numéro vérifié du lecteur (gardé 30 jours). | story 18-01 |
| F3 | Comptent contre : un litige tranché contre soi (1, ou 2 avec fausse déclaration cochée par le propriétaire) ; pour une boutique, une échéance d'acceptation manquée (0,5 ; une échéance de nuit est jugée à 10:00, aucune pendant une suspension) et une annonce retirée comme trompeuse (1). Tout cesse de compter après 12 mois. | story 18-01 ; échéance de nuit : propriétaire, 01/01/2027 |

## Avis

| # | Règle | Source |
|---|---|---|
| V1 | **Avis à l'aveugle après une remise.** Chaque côté a 7 jours ; un avis est public quand les deux ont noté, ou à la fin de la fenêtre ; une fois envoyé il ne change plus. Le lecteur note la boutique (1 à 5 étoiles, mentions, commentaire signé « Aïcha N. », ou « Un lecteur » quand le nom du compte ne peut pas être publié) ; la boutique ne donne que des mentions : elle revoit les siennes, et le lecteur les voit mêlées à partir de 3 boutiques. | story 18-04 ; propriétaire, 01/01/2027 |
| V2 | Les étoiles et les mentions d'une boutique s'affichent à partir de 3 lecteurs ; seul le dernier avis de chaque lecteur compte ; moyenne (somme des étoiles + 20) / (lecteurs + 5). La boutique répond une fois à un commentaire ; le propriétaire peut masquer un commentaire, les étoiles restent. | story 18-04 ; propriétaire, 01/01/2027 |

## Administration

| # | Règle | Source |
|---|---|---|
| D1 | Toute opération sensible (validation vendeur, suspension, déblocage de reversement, remboursement manuel, coordonnées sensibles) est **journalisée** : qui, quand, motif, ancienne et nouvelle valeur. | §12 |
| D2 | Le guichet (`/admin` et l'API réservée à l'admin) répond **404**, comme une page inconnue, à quiconque n'est pas un ADMIN à l'adresse confirmée, déconnecté compris. | Propriétaire, 14/12/2026 (story 10-07) |
| D3 | Un ADMIN ouvre le guichet après une **double vérification** (code TOTP d'une application, ou un des 10 codes de secours à usage unique), valable **12 h** sur sa session seulement ; 5 codes faux en 15 min bloquent 15 min, et le 3ᵉ blocage en 24 h bloque 24 h ; chaque essai est journalisé, jamais le code. | Propriétaire, 14/12/2026 (story 10-07) |

## Hors MVP

Fil social et « suivre un libraire », clips, sorties littéraires, carte des
boutiques, OCR/scan, application native, panier multi-boutiques, recommandations IA
(les suggestions du MVP sont des règles simples), publicité et mise en avant payante,
expansion hors Cameroun. Source : §21, page « Phase 2 » de la maquette.
