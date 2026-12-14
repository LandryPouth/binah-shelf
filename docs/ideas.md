# Idées

Idées venues pendant les epics, pas encore planifiées. Chacune dit d'où elle vient.

- **Messagerie lecteur ↔ libraire en bulle flottante** (maquette « Messages », 27/11) : une bulle par libraire, le livre ou la commande épinglé en tête du fil, rappel du code de remise. Pas dans l'epic 01 ; à placer dans la roadmap (après la commande, epic 07+).
- **Quartier de livraison dans la barre** (maquette Nav v60) : chip « Bastos, Yaoundé » à côté de la recherche, seulement quand le lecteur l'a donné (jamais une valeur par défaut).
- **Contrôle des clés i18n** : suivre aussi un traducteur déstructuré ou passé en paramètre (limite connue de 01-04).
- **Messages next-intl filtrés par segment** pour ne pas envoyer les textes vendeur/admin aux visiteurs (01-04, P2-10).
- **Coque du drawer factorisée** si un troisième overlay la répète (01-03, P2-5).
- **Vérifier son numéro WhatsApp d'acheteur** (epic 07, décision du propriétaire du 07/12/2026) : le numéro donné au checkout est enregistré sans code ; plus tard, l'acheteur peut le vérifier avec le code WhatsApp de l'epic 03 (module `phone-verification`, `PhoneCodeSender`). Les données le prévoient déjà (`DeliveryAddress.phoneVerifiedAt`, `Order.recipientPhoneVerified`, vides dans l'epic 07).
- **Adresse canonique de la recherche et de l'accueil** (14-06, revue tour 1, P3) : `/fr/search?q=…` et ses filtres peuvent être indexés en doublons ; donner une canonical à l'accueil et à la recherche nue, et `noindex, follow` aux recherches avec requête ou filtres.
- **Prix de livraison automatique** (story 07-08, décision du propriétaire du 12/12/2026) — **Plus tard** : calculer les frais selon la distance, le poids, le devis d'un coursier ou une carte. Aujourd'hui la boutique fixe à l'avance un prix par quartier (ses zones) et livre elle-même.
- [proposed] **Empreinte (passkey) comme second facteur admin** — why: plus rapide qu'un code à 6 chiffres sur le téléphone de l'admin — source: owner:2026-12-14 (story 10-07, hors MVP) — size: story — id: admin-passkey
- [proposed] **Un autre admin valide la connexion d'un admin bloqué** — why: un admin sans téléphone ni code de secours n'attend pas le script serveur — source: owner:2026-12-14 (story 10-07, hors MVP) — size: story — id: admin-peer-approval
- [proposed] **Appareils de confiance pour le guichet** (« ne plus demander sur cet appareil pendant 30 jours ») — why: moins de codes pour l'admin au quotidien — source: owner:2026-12-14 (story 10-07, hors MVP) — size: story — id: admin-trusted-devices
