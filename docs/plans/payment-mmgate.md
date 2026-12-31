# MMGate : le prestataire Mobile Money de Binah Shelf

Étude du 14/12/2026, avant l'epic 08 (paiement). MMGate est la seule option au
lancement (propriétaire, 14/12/2026). Sources :
- la documentation partenaire `https://www.mmgate.org/app/api-docs`, guide complet compris ;
- le tableau de bord partenaire, lu sans rien modifier ;
- les pages publiques et les conditions générales ;
- des appels d'essai sans mouvement d'argent.

Décision du propriétaire : **la v2 de l'API partout où elle existe.** Les décisions du 14/12/2026 sur le paiement (séquestre, versements, frais, confiance à la boutique, raisons de remboursement) sont au §9 ; elles font foi sur tout ce qui suit.

## 1. Ce qu'est MMGate

- **Éditeur :** DSS SAS. MMGate se présente comme « opérateur d'infrastructure » Mobile Money, MTN MoMo et Orange Money au Cameroun.
- **Comment l'argent circule :** il passe par des **modems** (puces) MMGate de chaque opérateur. Un dépôt est payé par un seul modem de l'opérateur du bénéficiaire, ce qui explique le refus 311 (§4.2).
- **Opérateurs :** le tableau de bord filtre aussi Moov et Airtel, avec une colonne « Pays ». La page publique annonce « Envoyer vers l'étranger (8 pays) ». Notre compte et la doc ne parlent que de MTN et d'Orange au Cameroun.
- **Notre compte partenaire :**
  - code `DND886`, utilisateur `landry`, rôle ADMIN ;
  - **solde 0 FCFA, plafond utilisateur 0** au 14/12/2026 ;
  - aucune transaction.

  Un plafond à 0 refusera vraisemblablement tout dépôt (code 305 « Plafond utilisateur insuffisant »). C'est à faire relever par MMGate.
- **Tarifs :** aucun tarif partenaire publié, ni dans la doc ni dans le tableau de bord. Le tableau de bord affiche une colonne « Commission » par transaction et un total « Comm. » par période. Le seul chiffre public concerne le transfert grand public : 64 FCFA TTC pour 1 000 FCFA (6,4 %).
- **Conditions générales** (`/terms_uses.html`) : un texte générique sur l'usage du site, les cookies et les liens. **Rien sur les fonds, les remboursements, les litiges, la responsabilité financière, les délais ou l'agrément.**

## 2. Séquestre : MMGate n'en offre pas (observé)

J'ai cherché, dans la doc, le guide complet, le tableau de bord (toutes les pages), les pages publiques et les CGU :
- un séquestre, des fonds bloqués ou un règlement différé ;
- des sous-comptes ou un portefeuille par marchand ;
- un split de paiement ;
- un remboursement natif.

**Aucune de ces fonctions n'existe.** Il y a un seul solde par partenaire (`GET /v2/balance` → `SOLDE`) et quatre routes v2. Une route inventée comme `/v2/refunds` répond « Route v2 inconnue » (§4.2).

Conséquence : l'argent d'une commande payée arrive sur **notre** solde partenaire, et c'est nous qui le reversons à la boutique par un dépôt. Le séquestre, s'il existe, est donc **le nôtre** (épic 08, « Combler les lacunes »).

Le dossier technique (§9.1, §16.3) demande justement d'éviter de détenir les fonds des vendeurs sans analyse juridique : **avis juridique obligatoire avant l'argent réel.**

## 3. Authentification

| Famille | Authentification |
|---|---|
| v2 (`/v2/collections`, `/v2/disbursements`, `/v2/transactions/{IDOPER}`, `/v2/balance`) | En-tête `X-Partner-Token: <token>` **ou** `Authorization: Bearer <token>` (même valeur ; les deux vérifiés le 14/12). Le code partenaire est déduit du token. |
| v1 (`INSERIDENTITE`, `SMS`, anciennes `PAIEMENTP`/`DEPOTP`/`ETATO`/`SOLDE`) | Code partenaire, utilisateur et **mot de passe dans l'URL** (`/{CDPRT}/{USR}/{PWD}`) |
| `VERIFIDENTITE`, `RECUPSMS` | Rien, hors l'identifiant d'opération ou le code partenaire dans l'URL |

- **Token :** 48 caractères, affiché masqué dans le tableau de bord (bouton « Afficher le token »). Il est rangé dans `apps/api/.env` sous `MMGATE_API_TOKEN` (non versionné), jamais dans le code ni dans le front.
- **Pas d'environnement de test :** le guide dit de « tester sur montants faibles agréés ».

## 4. Les routes

Base : `https://www.mmgate.org/mmgweb`. Forme équivalente : `index.php?path=v2/balance` (vérifiée le 14/12). Toutes les réponses sont en JSON UTF-8.

### 4.1 v2 — celles que Binah utilisera

**`POST /v2/collections` — encaisser le lecteur**
- Corps : `{ msisdn, amount, partner_ref?, metadata? }` (`msisdn` sans indicatif, ex. `671731432`). L'ancien nom `expo` est aussi accepté.
- Succès : `ETAT 200` avec `{ IDOPER, CDPRT, EXPO, MONT, ETAT, partner_ref, api: "v2" }`. 200 veut dire « opération insérée », **pas** « payée » : il faut ensuite suivre l'opération.
- Codes : 201 échec d'envoi, 202–205 identification, 500/501 partenaire, 900 montant nul, 600 doublon probable.
- **Orange en mode passif** (`CLIENT_INITIE`) : la réponse 200 ajoute `MODE_ORANGE`, `USSD_CLIENT`, `TEL_URI`, `MONTANT_A_COMPOSER` et `CLIENT_VALIDATION_SEC: 180`.
  - C'est le payeur qui compose le code USSD, dans les 3 min.
  - Avant l'appel, la doc demande une case « J'ai lu et j'accepte » et l'avertissement des 3 min.
  - Après la réponse, on ouvre `TEL_URI`, qui pré-remplit le clavier.
  - Le suivi reste à 402 pendant l'attente, puis passe à 400 à la confirmation SMS.
  - Sur le tableau de bord, « Versement » (Orange) est grisé sur ordinateur : il est « réservé au téléphone ou à la tablette ».

**`POST /v2/disbursements` — payer une boutique, rembourser un lecteur**
- Corps : `{ msisdn, amount, partner_ref?, metadata? }`. L'ancien nom `beno` est aussi accepté.
- Succès : `ETAT 300` avec `{ IDOPER, CDPRT, BENO, MONT, ETAT, partner_ref, api }`.
- Codes :
  - 301 échec d'envoi ;
  - 302–304, 306 identification ;
  - **305 plafond utilisateur insuffisant** ;
  - **307 solde partenaire insuffisant** ;
  - **310 numéro invalide ou opérateur inconnu** ;
  - **311 solde modem insuffisant** : pas d'IDOPER, rien n'est débité, la réponse donne `capaciteMaxUneOperation` ; il faut scinder ou réessayer plus tard, jamais en boucle ;
  - 600 doublon probable ;
  - 500/501 partenaire, 900 montant nul.
- Dans le tableau de bord, un retrait du portefeuille demande en plus le mot de passe et un **minimum de 500 FCFA**. L'API ne documente aucun minimum.

**`GET /v2/transactions/{IDOPER}` — suivre une opération**
- Réponse `{ IDOPER, ETATO }`. Le code de suivi est dans `ETATO` :
  - 400 réussie ;
  - 401 en cours de paiement ;
  - 402 en attente de validation ;
  - 403 annulée ;
  - 404 inexistante.
- On interroge jusqu'à 400 ou 403. La doc conseille le backoff et d'enregistrer l'IDOPER **avant** le premier appel de suivi.

**`GET /v2/balance` — notre solde**
- Réponse `{ ETAT: 200, CDPRT, SOLDE, api }`. `SOLDE` peut avoir des décimales (exemple de la doc : 125000.50).

**Doublon (`ETAT 600`, encaissement comme dépôt)**
- Il est déclenché par le même opérateur, le même numéro, le même montant et le même partenaire en moins d'environ 10 min.
- Aucune opération n'est créée. La réponse porte `codeInterpretation: DOUBLON_OPERATION_PROBABLE` et `requiresConfirmDuplicate: true`.
- Pour passer outre, on renvoie le même appel avec `X-MMGate-Confirm-Duplicate: 1`.
- `partner_ref` ne sert **pas** de clé d'idempotence : MMGate ne s'en sert pas pour dédoublonner.

### 4.2 Appels d'essai du 14/12/2026 (sans mouvement d'argent)

| Appel | HTTP | Latence | Réponse |
|---|---|---|---|
| `GET /v2/balance`, X-Partner-Token | 200 | 8,8 s (premier appel), puis ~0,3 s | `{"ETAT":200,"CDPRT":"DND886","SOLDE":0,"api":"v2"}` |
| idem, `Authorization: Bearer` | 200 | 0,9 s | identique |
| `index.php?path=v2/balance` | 200 | 0,3 s | identique |
| sans token | 200 | 0,3 s | `ETAT 308` `V2_TOKEN_REQUIRED` |
| mauvais token | 200 | 0,3 s | `ETAT 309` `V2_TOKEN_INVALID` |
| `GET /v2/transactions/<id inexistant>` | 200 | 0,3 s | `{"ETAT":404,"message":"Transaction inexistante"}` (dans `ETAT`, pas `ETATO`) |
| id avec quotes | 200 | 4,1 s | `ETAT 404` (pas d'erreur SQL visible) |
| `GET /v2/transactions` sans id | 200 | 0,3 s | `ETAT 400` `V2_IDOPER_REQUIRED` |
| `POST /v2/collections` montant 0 | 200 | 0,3 s | `ETAT 400` `V2_BODY_INVALID` « Champs requis : msisdn (ou expo) et amount » (pas le 900 documenté) |
| `POST /v2/disbursements` montant 0 | 200 | 0,3 s | `ETAT 400` `V2_BODY_INVALID` |
| `GET /v2/collections` | 200 | 1,0 s | `ETAT 404` `V2_ROUTE_UNKNOWN`, avec la liste des 4 routes |
| `GET /v2/refunds` | 200 | 0,3 s | `ETAT 404` `V2_ROUTE_UNKNOWN` |

Ce qu'on en retient :
- **Le statut HTTP vaut toujours 200** : seul le JSON dit le résultat.
- **Les codes se chevauchent d'une route à l'autre :**
  - `ETAT 400` veut dire « corps invalide » à l'encaissement, alors que `ETATO 400` veut dire « transaction réussie » au suivi ;
  - `ETAT 404` au suivi, mais `ETATO` dans la réponse normale ;
  - `ETAT 309` veut dire « token invalide » en v2, et « solde insuffisant » pour un SMS.

  On lit donc toujours **la route, le champ (`ETAT` ou `ETATO`) et le `codeInterpretation`**, jamais un nombre seul.
- `ETAT` est arrivé en nombre partout. La doc prévient qu'il peut arriver en chaîne : on le normalise.
- Le premier appel de la journée a pris 8,8 s. Il faut des timeouts larges (30 s) sur l'encaissement.

### 4.3 v1 et routes annexes — décision route par route

| Route | Version | Binah | Pourquoi |
|---|---|---|---|
| `POST /v2/collections` | v2 | **Oui** | Encaissement du lecteur |
| `POST /v2/disbursements` | v2 | **Oui** | Reversement aux boutiques, remboursement aux lecteurs |
| `GET /v2/transactions/{IDOPER}` | v2 | **Oui** | Seul moyen de connaître le résultat (pas de webhook) |
| `GET /v2/balance` | v2 | **Oui** | Rapprochement quotidien, garde avant reversement |
| `PAIEMENTP`, `DEPOTP`, `ETATO`, `SOLDE` | v1 | Non | Remplacées par la v2 ; mot de passe dans l'URL |
| `INSERIDENTITE` + `VERIFIDENTITE` | v1 seulement | **Oui** (propriétaire, 14/12) | Lit le nom du titulaire d'un numéro Mobile Money, **avant le premier versement** d'une boutique (story 08-05). Le mot de passe passe dans l'URL : il reste côté serveur (variable d'environnement de l'utilisateur dédié « binah-api »), l'URL est masquée dans tous les journaux, Sentry compris. Passer à une v2 dès que MMGate en offre une. |
| `SMS` | v1 seulement | Non | 5 FCFA par SMS, mot de passe dans l'URL, ASCII conseillé ; Binah écrit déjà sur WhatsApp (epic 11) |
| `RECUPSMS` | interne | Non | Réservée au serveur d'envoi de MMGate |
| `RETRAIT`, `PAIEMENT`, `IDENTITE` (annexes) | — | Non | Grilles et consultations « sur activation », chemins non garantis |

## 5. Tableau de bord partenaire (lu le 14/12/2026)

- **Tableau de bord :**
  - solde partenaire ;
  - transactions de la période, avec montant et commission ;
  - filtres par opérateur (MTN, Orange, Moov, Airtel) et par période ;
  - graphiques de volume et de répartition par opérateur ;
  - liste « Dernières transactions » : date et heure, opération, processus, opérateur, code partenaire, pays, téléphone, montant, commission, état.
  - On peut rapprocher à la main, mais **il n'y a aucun export** visible.
- **Boutons :**
  - « Retrait » : retrait du portefeuille vers un numéro, minimum 500 FCFA, confirmé par mot de passe ;
  - « Versement » : PAIEMENTP Orange, seulement sur mobile.
- **Utilisateurs :** création d'utilisateurs avec rôle, **plafond** et état. On pourra créer un utilisateur « serveur » à plafond borné.
- **Parrainage :** codes ambassadeur et chefs de zone. Sans intérêt pour Binah.
- **Rien sur :** remboursement, annulation, séquestre, règlement, KYC, contrat, frais partenaire.

## 6. Risques

1. **Juridique :** Binah détient l'argent des boutiques sur son solde partenaire (règlement CEMAC 04/18, dossier §9.1 et §16.3), et MMGate ne publie ni agrément ni statut. **Décision du propriétaire (14/12) : l'avis juridique vient après le lancement, non bloquant** (« la plateforme doit d'abord fonctionner, même si on paie des amendes plus tard »). Risque accepté, à faire tôt après le lancement.
2. **Fiabilité des reversements :** ils dépendent de la liquidité des modems (311), du plafond utilisateur (305) et du solde (307).
3. **Pas de webhook :** tout repose sur notre suivi par interrogation. Un encaissement réussi peut nous arriver tard, après l'expiration de la réservation de stock de 15 min.
4. **Pas de remboursement natif :** un remboursement est un dépôt vers le payeur, il coûte vraisemblablement une commission, et il peut échouer (311).
5. **Doublon 600 :** deux commandes légitimes au même montant depuis le même numéro, en moins de 10 min, sont refusées sans confirmation explicite.
6. **Pas de bac à sable :** les premiers essais se font en argent réel (environ 1 000 F en tout, avec le propriétaire).
7. **Token unique, tout-puissant :** sa fuite permet des dépôts depuis notre solde. Décision : un utilisateur MMGate dédié **« binah-api »** avec son propre jeton, côté serveur seulement, plafond borné au besoin quotidien des versements ; rotation décrite dans un guide.
8. **Conditions générales vides sur l'argent :** aucun engagement de MMGate sur les délais, les erreurs ou les litiges.

## 7. Questions à poser à MMGate

1. Frais d'encaissement et de dépôt par opérateur, et frais d'un « remboursement ».
2. Plafonds : par opération, par jour, par utilisateur (le nôtre est à 0).
3. Délai de disponibilité d'un encaissement sur le solde, et retrait vers une banque.
4. Webhook ou callback prévu ? Sinon, la cadence de suivi conseillée, et la durée maximale avant 403.
5. Une v2 de l'identité (`INSERIDENTITE`) avec le token, sans mot de passe dans l'URL ?
6. Un compte ou des montants de test.
7. Statut réglementaire (COBAC, agrément), contrat écrit, et responsabilité sur un dépôt envoyé au mauvais numéro.
8. Pourquoi `partner_ref` ne déduplique pas, et peut-on désactiver le contrôle 600 pour nos commandes ?
9. Orange en mode passif : est-ce le mode par défaut de notre compte (`MMGATE_ORANGE_RET_MODE`) ?
10. Moov et Airtel : couverts au Cameroun pour nous ?
11. `ETAT 201` à l'encaissement : un IDOPER est-il parfois donné, et l'opération peut-elle encore aboutir ? La lecture d'une opération renvoie-t-elle toujours son IDOPER ? (08-01 suit l'IDOPER s'il existe, et n'accepte pas la réponse d'un autre.)
12. `ETAT 500` ou `501` à l'encaissement : la demande a-t-elle pu partir vers le téléphone ? (08-01 ne dit ni payé ni échoué, et n'en renvoie pas une autre.)
13. Un IDOPER à côté d'un code d'erreur (202 à 205, 500, 600) est-il possible, et désigne-t-il alors l'opération demandée ou, pour 600, la précédente ? (08-01 le suit et le signale, sauf à côté d’un 600 : jamais suivi, seulement signalé.)
14. Orange en mode passif : un code que personne n'a composé finit-il par répondre 403, et au bout de combien de temps ? (08-02 continue de suivre l'opération, puis la remet au propriétaire après 24 h.)
15. Un code Orange peut-il encore être payé après les 180 s, après qu'un autre code a été donné, depuis un autre téléphone ou une autre puce que `msisdn`, ou pour un autre montant ? Le suivi ne renvoie aucun montant. (08-02 ne donne jamais deux codes pour une commande, et nomme le numéro et le montant.)
16. Forme exacte de `MODE_ORANGE`, `USSD_CLIENT`, `TEL_URI` (le `#` est-il encodé ?), `MONTANT_A_COMPOSER` (frais compris ? à taper par le payeur ?) et `CLIENT_VALIDATION_SEC`. (08-02 n'affiche aucun code si le code est illisible ou si le montant n'est pas celui de la commande.)
17. Contrôle 600 : durée exacte, et compte-t-il les demandes refusées, sans réponse, ou les dépôts ? Une réponse 600 prolonge-t-elle le délai ? (08-11 attend 5 minutes puis demande confirmation.)
18. Comment MMGate trouve-t-il l'opérateur d'un numéro, l'appel n'en portant aucun ? À qui sont les 62, 66 et 685 ? (08-02 suit les préfixes connus, puis ce que dit la réponse.)
19. `MMGATE_ORANGE_RET_MODE` (suite de la question 9) : est-ce un réglage de notre compte, et qui le change ? S’il n’est pas en mode passif, comment l’activer, et que répond alors un encaissement Orange ? (Notre code ne lit ni n’envoie ce réglage ; sans code dans la réponse, 08-02 n’en affiche aucun.)

## 8. Essais en argent réel (avec le propriétaire, petits montants)

Préalables :
- solde rechargé ;
- plafond de l'utilisateur relevé ;
- deux numéros à nous, un MTN et un Orange.

| # | Essai | Attendu |
|---|---|---|
| 1 | Encaissement 100 F MTN | 200 + IDOPER, puis 401/402, puis 400 ; noter les durées |
| 2 | Encaissement 100 F Orange (mode passif) | 200 + `TEL_URI`, composer l'USSD dans les 3 min, puis 400 |
| 3 | Encaissement Orange laissé sans validation | 402, puis 403 ? Noter au bout de combien de temps |
| 4 | Même encaissement relancé dans les 10 min | 600 ; puis avec `X-MMGate-Confirm-Duplicate: 1` |
| 5 | Refus sur le téléphone (MTN) | 403 |
| 6 | Dépôt 100 F vers MTN, puis vers Orange | 300, puis 400 ; noter la commission dans le tableau de bord |
| 7 | Dépôt plus grand que le solde | 307, rien de créé |
| 8 | Dépôt vers un numéro invalide | 310 |
| 9 | Solde avant et après | Les écarts expliquent montants et commissions |
| 10 | Frais réels | Lire la colonne « Commission » de chaque ligne |
| 11 | Orange (08-02), sur un iPhone puis un Android | Le code affiché se compose ; « Composer » remplit le clavier sur Android ; un code composé après 3 min, et un depuis une autre puce : noter la réponse |

## 9. Décisions du propriétaire (14/12/2026)

Elles remplacent les recommandations de la proposition de l'epic 08.

| # | Sujet | Décision | Story |
|---|---|---|---|
| 1 | Avis juridique CEMAC | **Après le lancement, non bloquant.** À faire tôt, listé dans les actions du propriétaire `(before: later)`. | index de l'epic 08 |
| 2 | Opérateurs | **MTN et Orange.** Moov et Airtel cachés. | 08-01, 08-02 |
| 3 | Libération du séquestre | **24 h après la saisie du code de remise** (ou la confirmation à la main de 09-03), si aucun litige n'est ouvert. **Sans remise : jamais de libération automatique** ; alerte au propriétaire à 7 jours (propriétaire, 15/12 : 7 jours au lieu de 14), puis remboursement. | 08-04, 08-07 |
| 4 | Confiance à la boutique | Le client l'active pour une boutique après **3 commandes remises chez elle sans litige perdu par la boutique** ; indisponible si la boutique est approuvée depuis **moins de 2 mois**. Effet : argent libéré **dès la remise du code**, versé au **lot de 10 h suivant** (jamais de versement immédiat). Coupée par le client quand il veut, suspendue pendant un litige ouvert avec la boutique, perdue si un litige est tranché contre elle. Message à l'activation : le paiement part tout de suite, un litige reste possible, le remboursement vient alors de la boutique. **Interrupteur admin à 3 positions** dès le lancement : Off / Partenaires (boutiques marquées « partenaire ») / Toutes (visée : environ 6 mois après le lancement). | 08-08 |
| 5 | Litige gagné après libération | **Dette de la boutique**, déduite de ses versements suivants (solde négatif « à rembourser » visible). Le client est remboursé quand la dette est couverte ; si la boutique ne vend plus, l'admin tranche. | 08-07, 08-06, 08-10 |
| 6 | Versements | **1 par boutique et par jour à 10 h, minimum 500 F.** | 08-06 |
| 7 | Nom du titulaire | **Vérifié avant le premier versement** d'une boutique (v1 `INSERIDENTITE`, mot de passe côté serveur seulement). | 08-05 |
| 8 | Frais MMGate | **Ajoutés à nos 10 % en un taux global.** Au début, **le client paie tout** (frais de service inclus dans ce qu'il paie). Taux et répartition client / boutique **modifiables dans l'admin** (remplace 10-06). | 08-03 |
| 9 | Remboursement | **Partiel** au MVP (un ou plusieurs livres d'une commande). Le système de retours complet est l'epic 17. | 08-07 |
| 10 | Doublon 600 | **Bloquer 5 min**, demander au client de réessayer après, et renvoyer avec la confirmation seulement s'il confirme. | 08-11 |
| 11 | Utilisateur MMGate | **« binah-api »**, dédié au serveur, avec son propre jeton. | index (action humaine) |
| 12 | Raisons de remboursement | Liste fermée, preuve proportionnée (§10). | 09-04, 09-05, 08-07 |

### Comment se calcule ce que paie le client (décision 8)

- Taux global `G` = commission (10 %) + frais du prestataire (taux réglé par l'admin d'après les frais réels lus dans le tableau de bord MMGate après les essais).
- `G` s'applique **au prix des livres seulement**, jamais à la livraison (règle A1). Les frais MMGate sur la part « livraison » restent à notre charge.
- Part du client `p` (0–100 %, **100 % au lancement**) : le client paie `livres + livraison + arrondi(G × livres × p)` en une ligne « Frais de service ». La boutique reçoit `livres + livraison − (arrondi(G × livres) − part du client)`, soit au lancement le prix entier de ses livres et la livraison.
- Les taux et la part sont **copiés sur la commande à sa création** (le client voit le total avant de payer) ; un changement ne recalcule jamais une commande existante (règle A2).

Exemple, `G` = 13 % (10 % + 3 % supposés), livres 13 000 F, livraison 1 000 F : le client paie 13 000 + 1 000 + 1 690 = **15 690 F** ; la boutique reçoit **14 000 F** ; Binah garde 1 690 F moins ce que MMGate prélève.

## 10. Raisons de remboursement : recherche et conception (décision 12)

### Ce que font les autres (recherche du 14/12/2026)

| Place de marché | Raisons acceptées | Preuve | Fenêtre | Qui tranche |
|---|---|---|---|---|
| Vinted | Article non reçu ; **significativement** différent de l'annonce ; une petite différence qui ne change ni l'aspect ni l'usage n'ouvre rien | Preuves des deux côtés | **2 jours** après la livraison prévue, sinon l'argent part au vendeur | Le vendeur d'abord (2 jours pour accepter un retour ou rembourser), Vinted s'il conteste ; le retour est le plus souvent aux frais de l'acheteur |
| Leboncoin | Non reçu, non conforme | Photos ou vidéos demandées ; paiement bloqué pendant le litige | quelques jours (3 jours cités pour confirmer un non-reçu) | Leboncoin, enquête longue |
| eBay | Non reçu, non conforme ; le regret n'est couvert que si le vendeur accepte les retours | Photos | 30 jours | Le vendeur a **3 jours ouvrés**, puis l'acheteur peut « demander à eBay d'intervenir » ; retour payé par le vendeur si non conforme |
| Amazon (A-à-z) | Non reçu, non conforme | — | — | Contacter le vendeur d'abord (48 h), puis Amazon ; un taux de défauts > 1 % menace le vendeur |
| Jumia (autres pays ; Jumia a quitté le Cameroun) | Mauvais article, endommagé, défectueux, contrefait | — | **7 jours** | Jumia |
| Back Market | Tout, y compris le changement d'avis (30 jours) | — | 30 jours | Le vendeur rembourse sous 3 jours ouvrés après réception du retour |

Sources : vinted.com/help/1356, vinted.co.uk/help/272, vinted.com/help/465 ; forum.quechoisir.org (Leboncoin, témoignages 2024–2026, pas une page officielle) ; ebay.com/help/policies/ebay-money-back-guarantee-policy (id 4210) ; sellercentral.amazon.com/gp/help/external/G27951 et G200285170 ; vendor.jumia.com (?p=405), standardmedia.co.ke (sortie du Cameroun) ; help.backmarket.com (360026820453). Consultées le 14/12/2026.

Ce qu'on en retient : **tout le monde ferme la liste** (non reçu, non conforme) ; le regret n'est couvert que par le vendeur qui l'accepte (eBay, Back Market, et chez nous l'epic 17) ; **le vendeur répond d'abord**, la plateforme ensuite ; la fenêtre est **courte** (2 jours chez Vinted, qui vend surtout de l'occasion entre particuliers, comme nous) ; et la preuve est **une photo**, pas un dossier.

### La conception retenue pour le MVP

1. **Liste fermée**, six raisons, chacune avec sa preuve :

   | Raison (texte du client) | Quand | Preuve demandée |
   |---|---|---|
   | « Je n'ai pas reçu ma commande » | sans code saisi, 3 jours après « Acceptée » ou « Prête » | **aucune** : l'absence de code fait foi |
   | « Le code a été saisi, mais je n'ai pas eu mes livres » | après la remise | **aucune** ; va droit au propriétaire (rare, signal de fraude) |
   | « Ce n'est pas le bon livre ou la bonne édition » | après la remise | **une photo** de la couverture ou de la page ISBN |
   | « L'état est pire que ce qui était décrit » | après la remise | **une à trois photos** du défaut, mises à côté des photos de l'annonce |
   | « Il est abîmé ou il manque des pages » | après la remise | **une à trois photos** |
   | « Il manque un livre » | après la remise | **aucune** (on ne photographie pas une absence) ; la boutique voit son propre pointage du colis (07-07) |

   Jamais : « J'ai changé d'avis », « Je l'ai déjà lu », « Trouvé moins cher ». Elles ne sont pas dans la liste ; l'aide (10-01) explique pourquoi en une phrase et renvoie à l'epic 17 quand elle existera (retours acceptés par certaines boutiques).
2. **Fenêtre : 24 h après la remise**, alignée sur la libération du séquestre (décision 3) : la remise se fait déjà « après avoir vérifié vos livres », 24 h suffisent pour un défaut caché, et l'argent est encore retenu, sans dette. Recommandation à confirmer (alternative : 48 h et libération à 48 h).
3. **Photo prise d'un geste** : l'appareil photo s'ouvre directement sur le téléphone ; une seule photo suffit ; le texte dit « Une photo aide la boutique à comprendre », jamais « Prouvez ».
4. **La boutique répond d'abord** (48 h) : « Rembourser » (tout ou les livres choisis), « Proposer autre chose » (sur WhatsApp, 11-08), ou « Je ne suis pas d'accord » avec une raison d'une liste courte. Si elle rembourse, l'argent part sans le propriétaire.
5. **Le propriétaire en dernier recours** : désaccord, silence de la boutique 48 h, ou demande d'une partie après 24 h. Il voit les photos du client à côté de celles de l'annonce.
6. **Ton jamais accusateur**, des deux côtés : « Dites-nous ce qui ne va pas », « La boutique vous répond sous 48 h ».
7. **Garde-fous sans punition** (les points et sanctions sont l'epic 18) :
   - côté client : un seul litige ouvert par commande ; au-delà de 3 demandes de remboursement en 90 jours, la suivante va directement au propriétaire (jamais refusée) ; les photos sont prises après la remise (date du serveur) ;
   - côté boutique : silence 48 h = escalade automatique ; un refus exige une raison ; chaque litige perdu est compté (confiance à la boutique, epic 18) ;
   - le propriétaire voit l'historique des deux parties sur la fiche du litige (nombre de litiges ouverts et perdus sur 12 mois), sans note ni étiquette.
8. **Pas de retour physique exigé au MVP** pour un défaut avéré : les livres valent peu, et le retour est l'epic 17. La boutique peut proposer de reprendre le livre à ses frais sur WhatsApp.

