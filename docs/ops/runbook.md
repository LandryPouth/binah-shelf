# Runbook : que faire quand une alerte arrive

Story 13-05. Les règles sont dans `docs/ops/alerts.md`. Revenir en arrière, changer un secret :
`docs/deployment.md`. Aucune commande sur la base de production sans décision du propriétaire.

## Nouvelle erreur

1. Sentry : l'*issue*, son `environment`, sa `release` (le SHA du commit) et la pile.
2. Le tag `requestId` : chercher la même valeur dans les journaux Render pour voir la requête.
3. Cette `release` vient-elle d'être déployée ? Si oui et que des utilisateurs sont bloqués :
   retour au déploiement précédent (`docs/deployment.md`, « Revenir en arrière »).

L'API envoie ses erreurs sans leur message (il peut contenir des données personnelles) : le type,
le code et la pile suffisent à trouver la ligne.

## Pic d'erreurs

1. Les moniteurs UptimeRobot : la base répond-elle (`?deep=1`) ? Sinon, « API ou base en panne ».
2. Sentry : une seule *issue* ou plusieurs ? L'API n'envoie la même panne qu'une fois par quart
   d'heure : le nombre d'événements d'une *issue* ne dit pas combien de fois elle s'est produite (chaque
   fois est dans les journaux Render). Une *issue* née avec la dernière `release` : retour en arrière.
3. Les pages de statut de Render, Vercel, Neon et Meta.

## Tâche planifiée

Le tag `job` donne la tâche :

| `job` | Tâche |
|---|---|
| 1 | libération des réservations de stock expirées |
| 2 | purge des sessions |
| 3 | purge des photos |
| 4 | purge des codes de téléphone |
| 5 | expiration des commandes |
| 6 | envoi des notifications |
| 7 | liens entre titres |
| 8 | expiration des demandes |
| 9 | demandes « trouvé » |
| 10 | purge des webhooks Meta |
| 11 | alertes de l'étagère |
| 12 | purge des vues de livres |
| 13 | récupération des couvertures |
| 14 | relance des litiges |
| 15 | lecture des opérations chez MMGate (la seule voie par laquelle une commande devient payée) |
| 16 | nouvelle demande du nom du titulaire d'un numéro de versement |
| 17 | libération du séquestre et alerte des 7 jours ([« Le séquestre n'est pas libéré »](#le-séquestre-nest-pas-libéré)) |
| 18 | envoi de l'argent (versements et remboursements) |
| 23 | faits de fiabilité des lecteurs et des boutiques, chaque heure (story 18-01) ; une commande, un litige ou une annonce qui échoue est repris au passage suivant |

1. La pile dans Sentry et les lignes `cron-…` de même `requestId` dans Render.
2. La base répond-elle (`?deep=1`) ? Une coupure fait échouer plusieurs tâches à la fois.
3. Est-ce répété à l'exécution suivante ? Une tâche reprend d'elle-même à son prochain passage ;
   si elle échoue encore, vérifier ce qu'elle laisse en retard (commandes non expirées, stock
   réservé, messages non partis).

## Le séquestre n'est pas libéré

Alerte Sentry `source:payment`, `errorCode` en `ESCROW_…` (story 08-13). La tâche 17 passe toutes les
10 min et l'alerte revient à chaque passage tant que la cause reste. L'argent reste retenu, les
autres commandes sont libérées. Ne corriger aucun solde à la main : l'argent ne bouge que par des
écritures du grand livre.

| Code | Ce qui s'est passé | Quoi faire |
|---|---|---|
| `ESCROW_MISMATCH` | l'argent retenu d'une commande due n'est pas celui attendu (son total, moins les livres remboursés et leur part des frais) : rien n'est libéré pour elle | Render, ligne `Nothing released: … order(s) …` : elle nomme toutes les commandes en cause (le tag `operationId` de l'alerte ne désigne que la première). Comparer pour chacune ses écritures du grand livre à son total et à ses remboursements, et faire corriger la cause dans le code ; la tâche libère d'elle-même une fois le montant juste |
| `ESCROW_RELEASE_FAILED` | la libération d'une commande a échoué (souvent la base) ; rien n'est écrit pour elle, le passage suivant réessaie | la pile dans Sentry ; la commande est nommée dans Render, ligne `Escrow of order <id> not released: …`. Si l'échec revient à chaque passage, corriger la cause ; la page de la commande dit la libération arrêtée après 1 h |

## L'argent ne sort plus

Alerte Sentry `source:payment`, `errorCode` en `MONEY_OUT_STOPPED_…` ou `DISBURSEMENT_…`, redite une
fois par jour tant que rien ne change. Ne rien relancer avant d'avoir compris : un envoi parti deux
fois ne se reprend pas. Ne jamais refaire un envoi à la main chez MMGate sans avoir lu son état.

Le versement en cause est nommé par le tag `disbursementId` de l'alerte, et par `disbursementId`
dans la ligne du « Journal » quand c'est un envoi qui a arrêté tout le monde (un arrêt venu de la
lecture du solde n'en nomme aucun). Les versements partent du plus ancien au plus récent : après une
relance, celui qui a arrêté tout le monde repart le premier.

| Code | Ce qui s'est passé | Quoi faire |
|---|---|---|
| `MONEY_OUT_STOPPED_CEILING` | plafond MMGate atteint (305) | demander à MMGate de le relever. Si l'arrêt revient après une relance avec le même `disbursementId`, ce versement dépasse le plafond : **annuler ce versement-là** (story 08-19), puis relancer ; sinon il arrête tout à chaque relance |
| `MONEY_OUT_STOPPED_BALANCE` | solde insuffisant (307) | avant de recharger, enregistrer les frais en retard et vérifier qu'aucun retrait ne dépasse « à vous » (la recharge elle-même n'a pas encore de ligne au grand livre, story 08-18). Puis recharger le compte MMGate d'au moins le montant du versement nommé et relancer ; sinon annuler ce versement (story 08-19) |
| `MONEY_OUT_STOPPED_AUTH` | jeton refusé, ou la lecture du solde a répondu 500 ou 501 (problème partenaire chez MMGate) | vérifier `MMGATE_API_TOKEN` chez l'hébergeur ; s'il est bon, voir avec MMGate avant de relancer |
| `MONEY_OUT_STOPPED_IDENTIFICATION` | MMGate ne reconnaît pas le partenaire ou le compte | voir avec MMGate |
| `MONEY_OUT_STOPPED_UNKNOWN_ANSWER` | on ne sait pas si un envoi est parti | lire chez MMGate, puis l'inscrire (story 08-17) |
| `MONEY_OUT_STOPPED_DAILY_LIMIT` | plafond de 24 h du site atteint | vérifier les demandes ; relever `MONEY_OUT_DAILY_MAX_XAF` seulement si elles sont justes. La variable ne remonte que jusqu’à 1 000 000 F (au-dessus, l’API ne démarre pas) ; au-delà, c’est `DAILY_MAX_XAF` qui change dans le code, sur décision du propriétaire. Une relance avant que les 24 h soient passées arrête de nouveau, tant que le même versement attend : relancer quand elles sont passées, ou annuler ce versement |
| `MONEY_OUT_STOPPED_MISMATCH`, `DISBURSEMENT_MISMATCH` | MMGate a répondu un autre montant ou un autre numéro que demandé. L'envoi est suivi, puis reste « inconnu » même si MMGate le dit réussi : rien n'est compté payé, aucun morceau ni nouvel essai de ce versement ne part, même après une relance | lire l'opération chez MMGate et comparer avec la demande ; ne relancer (pour les autres) qu'une fois l'écart compris ; inscrire le résultat (story 08-17) |
| `MONEY_OUT_STOPPED_RESTORE` | la base a été restaurée : l'arrêt a été posé à la main | [backups.md](backups.md), « Restaurer à la main », étape 7, avant de relancer. Un arrêt arrivé depuis ne remplace pas celui-ci : « Versements aux boutiques » le nomme en dessous, à régler aussi |
| `MONEY_OUT_STOPPED_GATE_MISSING` | la ligne `MoneyOutGate` manque : tout est arrêté | la base a été modifiée à la main : comprendre avant de la recréer |
| `DISBURSEMENT_HELD` | un versement attend une décision ; les autres continuent | le relancer ou l'annuler : pour une boutique, « Versements aux boutiques » (story 08-19 ; un remboursement : story 08-20). « Relancer » n'est pas proposé non plus tant que ce qui reste ne tient pas dans les 24 h (il arrêterait toutes les sorties) : la page dit à partir de quand. Retenu pour `ABOVE_DAILY_LIMIT` (dit dans la ligne de log Render `Disbursement <id>: DISBURSEMENT_HELD (ABOVE_DAILY_LIMIT)`) : il dépasse à lui seul le plafond de 24 h ; « Relancer » n'est pas proposé tant que ce qui reste dépasse le plafond (l'annuler, ou, si le montant est juste, relever `MONEY_OUT_DAILY_MAX_XAF`, jamais au-dessus de 1 000 000 F : au-delà, `DAILY_MAX_XAF` change dans le code, sur décision du propriétaire). Retenu pour `NOT_SENT` : après une réponse restée douteuse, rien ne repart seul, même une fois une partie payée ; lire chez MMGate, puis le relancer (le reste part une fois) ou l'annuler |
| `DISBURSEMENT_UNKNOWN` | un envoi dont on ne connaît pas le résultat | lire chez MMGate (story 08-17), ne jamais le renvoyer |
| `DISBURSEMENT_LATE` | en file depuis plus de 2 h | MMGate répond-il ? la tâche 18 tourne-t-elle ? `MONEY_OUT` est-il à `on` ? |
| `DISBURSEMENT_MORE_WAITING` | plus de 100 versements à signaler d'un coup : les plus anciens sont nommés, les autres au passage suivant | chercher la cause commune (arrêt, MMGate muet) |
| `PAYMENT_ANSWER_LOST` | la réponse de MMGate n'a pas pu être écrite : plus rien ne part, puis tout s'arrête | noter le `providerRef` (`IDOPER-…`), lire chez MMGate |
| `PAYMENT_IDOPER_TAKEN` | MMGate a rendu un numéro d'opération déjà suivi : on ne sait pas si l'envoi est parti | lire chez MMGate, ne jamais renvoyer |
| `DISBURSEMENT_HOOK_FAILED` | la suite d'un versement n'a pas pu s'écrire | la pile dans Sentry ; reprise seule toutes les 5 min, rien n'est renvoyé |
| `DISBURSEMENT_SEND_FAILED`, `DISBURSEMENT_END_FAILED`, `DISBURSEMENT_JOB_FAILED` | une étape de la tâche 18 a échoué (souvent la base) ; l'étape est dans le tag `step` | la pile dans Sentry ; la tâche reprend seule, rien n'est renvoyé. La même panne n'est renvoyée à Sentry qu'au bout d'un quart d'heure : chaque fois est dans les journaux Render |

Un versement que la base refuse à la fois d'envoyer et de mettre de côté (Render : `Disbursement <id>:
could not be set aside`) retient tous ceux qui le suivent, signalés `DISBURSEMENT_LATE` : réparer la
base, tout repart ensuite de soi.

La relance est manuelle : Guichet · Argent, « Versements aux boutiques » (`/admin/money/payouts`),
la cause dite en haut, bouton « Relancer les sorties » avec un motif (journalisé, story 08-19). Elle
ne lève que l'arrêt qu'on a sous les yeux : si une autre cause est arrivée entre-temps (un deuxième
clic, une page ancienne), elle est refusée et il faut relire. Avec `MONEY_OUT` à `off`, la relance
lève l'arrêt mais rien ne part. Après `DAILY_LIMIT`, la page dit à partir de quand il y aura de la
place. Chaque cause d'arrêt est
au journal, et « inconnu » ou « autre montant ou numéro » remplacent à l'écran une cause bénigne ;
« autre montant ou numéro » remplace aussi « inconnu ».

Pour ne plus rien envoyer tout de suite : retirer `MONEY_OUT` et redémarrer l'API ; les envois déjà
partis restent suivis. Une ligne `PAYMENT_ANSWER_LOST` porte le numéro d'opération
(`providerRef`, `IDOPER-…`) : le noter avant que les journaux ne tournent.

## Un remboursement attend ou a échoué

Alerte Sentry `source:payment`, `errorCode` `REFUND_WAITING` (story 08-07), nommée par le tag
`refundId` ; le tag `step` dit l'état et sa raison. Redite toutes les 24 h tant que rien ne change.
L'argent reste dû au lecteur (`REFUNDS_PENDING`) : la boutique n'est pas touchée. Les gestes
(envoyer, autre numéro, solder à la main) arrivent avec la story 08-20 ; d'ici là, ne rien corriger à
la main dans la base.

| `step` | Cause |
|---|---|
| `WAITING_OWNER:ORANGE_NUMBER` | le numéro qui a payé est Orange et `REFUND_TO_ORANGE` est `off` ; à `on`, il part à la minute suivante |
| `WAITING_OWNER:NUMBER_UNKNOWN` | le numéro gardé n'est peut-être pas celui qui a payé (un essai plus récent), ou il est masqué |
| `WAITING_OWNER:ABOVE_MAX` | plus de 500 000 F, le maximum d'un envoi |
| `WAITING_OWNER:DAILY_LIMIT` | plus que ce qui reste sous le plafond de 24 h (`MONEY_OUT_DAILY_MAX_XAF`) : rien n'est arrêté, il est retenté chaque minute et part seul dès qu'il y a la place ; le plus ancien d'abord : tant qu'il attend, aucun plus récent ne part (ils disent aussi `DAILY_LIMIT`) ; plus grand que le plafond lui-même, il n'y aura jamais la place, et il ne retient personne |
| `FAILED:…` | l'opérateur a refusé l'envoi ; une partie a pu partir (`paidXaf`) |

`REFUND_FAILED_TO_START` (tags `orderId`, `operationId`) : un remboursement dû n'a pas pu être inscrit ;
rien n'est écrit, la minute suivante réessaie. Si cela revient, la pile dans Sentry et les journaux
Render (`Refund of order <id> not started: …`) ; `RefundRefused` : le grand livre ne retient pas ce
que la commande dit (comparer ses écritures à son total).
La même alerte peut porter sur un remboursement déjà inscrit qui attend (`DAILY_LIMIT` ou
`ORANGE_NUMBER`) et dont l'envoi échoue à chaque essai : il reste dû et signalé, il est retenté en
premier chaque minute, et il ne retient plus les plus récents tant que son dernier essai a échoué.

## Un versement à une boutique

Les versements de 10 h (story 08-06) : un par boutique et par jour. Ce qui arrive est au journal
(`PAYOUT_SENT`, `PAYOUT_FAILED`, `PAYOUT_HELD`, avec `payoutId`), sans numéro.

| Ce qu'on voit | Ce qui s'est passé | Quoi faire |
|---|---|---|
| `PAYOUT_HELD`, `cause` `ORIGIN_REFUSED` | la boutique a été suspendue, son numéro changé ou bloqué, ou son compte supprimé après la mise en file : ce qui n'était pas parti reste « en cours » | « Versements aux boutiques » : rétablir la cause puis « Relancer » (seul le reste part), ou « Annuler » : l'argent redevient disponible et repart au lot suivant (pour l'empêcher, bloquer le numéro ou suspendre la boutique). « Relancer » est refusé tant que la boutique ne peut pas être payée sur ce numéro. Un administrateur n'agit pas sur sa propre boutique |
| `PAYOUT_HELD`, autre `cause` | celle du versement retenu, table ci-dessus | idem |
| `PAYOUT_FAILED`, `cause` `BAD_NUMBER` | l'opérateur refuse le numéro (310) : plus rien ne lui est envoyé, la boutique est prévenue | la boutique change son numéro ; si le numéro est bon, « Versements aux boutiques », bouton « Le numéro est bon » : rien ne part, le lot suivant paie ce numéro |
| `PAYOUT_FAILED`, `cause` `REFUSED` | envoi refusé (403) : l'argent est redevenu disponible | rien : le lot suivant paie. Répété sur une boutique, voir avec MMGate |
| Sentry `PAYOUT_BATCH_FAILED` (tag `storeId`) | la mise en file d'une boutique a échoué, sans rien laisser | la pile dans Sentry ; le passage suivant (10 min) la reprend, jusqu'à 11 h 50, puis le lendemain |
| Sentry `PAYOUT_BATCH_WAITING` (tag `storeId`) | le versement de cette boutique n'a pas tenu dans le plafond du jour (dit une fois par jour, au passage de 11 h 50, ou au passage suivant si celui-là n'a pas tourné ; un redémarrage peut le redire) | une fois : rien, elle garde son tour le lendemain. Répété : le plafond est trop bas pour les versements et remboursements du jour ; relever `MONEY_OUT_DAILY_MAX_XAF` (et le plafond chez MMGate). La variable ne remonte que jusqu’à 1 000 000 F (au-dessus, l’API ne démarre pas) ; au-delà, c’est `DAILY_MAX_XAF` qui change dans le code, sur décision du propriétaire. D’autres boutiques peuvent attendre derrière celle-ci sans alerte à leur nom : chercher dans la base celles qui ont 500 F ou plus disponibles et aucune ligne `Payout` du jour |
| Sentry `PAYOUT_BATCH_LIMIT_TOO_LOW` | `MONEY_OUT_DAILY_MAX_XAF` est sous 556 F : aucun versement ne peut être mis en file, les boutiques lisent « en pause » | relever la variable et redémarrer l'API ; pour ne plus rien verser, `PAYOUT_BATCH_ENABLED=false` |

Une boutique qui n'est pas payée et n'a aucune de ces lignes : solde sous 500 F, pas de numéro
payable, boutique suspendue, versement précédent non terminé, plafond du jour atteint (10 % gardés
pour les remboursements), envoi arrêté ou `PAYOUT_BATCH_ENABLED=false`. L'ordre est celui de
l'attente depuis le dernier versement, réussi ou non (jamais payée : depuis son premier numéro).
Quand le versement d'une boutique ne tient pas dans le plafond alors que son argent était déjà dû la
veille, le passage s'arrête là tant que les envois de la veille n'ont pas quitté les 24 h : la place
qui se libère est la sienne. Si attendre n'apporte plus rien ce jour-là, elle prend ce qui reste
(la moitié au moins de ce qu'elle aurait seule) et les suivantes passent ; le reste part un autre jour.
Un jour sans aucun versement peut donc arriver quand le plafond est plein chaque jour ; deux de
suite, c’est rare (vu seulement avec des versements échoués ou retenus, ou un envoi arrêté) :
regarder alors l’envoi arrêté, les versements échoués ou retenus, puis `PAYOUT_BATCH_WAITING`.
Un versement ne dépasse pas 500 000 F, ni 90 % de `MONEY_OUT_DAILY_MAX_XAF` :
le reste part un jour suivant.

## MMGate et le grand livre

Chaque nuit à 02:00 (Douala), la tâche 21 compare le solde MMGate à `PROVIDER_CASH` du grand livre
(story 08-09). Elle ne déplace aucun argent et ne corrige rien. L'email, l'alerte Sentry
`source:payment` (`errorCode` en `RECONCILIATION_…`) et la ligne du « Journal » partent quand le
problème commence ou change, puis tous les 7 jours tant qu'il reste le même ; « Argent » du guichet
le dit chaque jour. « Change » : d'autres identifiants, une autre raison de silence, ou un autre
écart. L'écart est le même tant que ce qui manquait à coup sûr à la dernière alerte (l'écart, moins
les frais possibles et les sorties en cours) reste entre le moins et le plus qui peuvent manquer
cette nuit : les frais pas encore enregistrés ne le rendent pas nouveau, et un manque de plus n'est
tu que s'il tient dans la marge de la nuit. Tout ce qui réduit la marge peut faire redire une fois
le même manque : des frais enregistrés (à chaque fois, même chaque jour), un envoi ou un paiement en
cours qui se termine ou passe 48 h. Une comparaison à la main faite depuis la dernière alerte et qui
ne trouve rien (`MATCH`, `IN_FLIGHT` ou `FEES`, aucun trou) clôt le problème : le suivant est dit
tout de suite. Limite connue : une nuit `FEES` ou `IN_FLIGHT` sans trou le clôt aussi, donc chaque
retour à `DRIFT` est redit (un manque proche de la marge ; votre propre argent ajouté sur MMGate, les
nuits où assez de paiements sont en cours puis ne le sont plus). La règle est gardée : taire de
l'argent est pire qu'un email de trop. Une nuit sans réponse garde le dernier écart vu, dans
« À traiter » et sous la nuit dans « Argent » ; une comparaison à la main qui obtient une réponse,
avant ou après cette nuit muette, prend leur place. La comparaison n'est « dite » qu'une fois un email parti :
aucun, et la nuit suivante la redit. Quand la comparaison de la nuit ne se fait plus, « À traiter » le dit : vérifier
que l'API tournait entre 02:00 et 08:00. Avec le fournisseur simulé, la tâche ne tourne pas.

**Ne jamais corriger un solde ni une écriture à la main** (règle A5). Comparer d'abord avec le relevé
MMGate, puis faire corriger la cause dans le code.

| Ce que dit la comparaison | Ce que c'est | Quoi faire |
|---|---|---|
| `MATCH` | les deux disent la même chose | rien |
| `IN_FLIGHT` | l'écart tient dans les opérations en cours, entrées et sorties, de moins de 48 h | rien ; revoir le lendemain |
| `FEES` | MMGate a moins, d'au plus `RECONCILIATION_FEE_MAX_BPS` de chaque opération réussie, envois en cours mis à part : sans doute ses frais, pas encore enregistrés | rien d'urgent (« À traiter », sans email) ; n'enregistrer que le montant dit comme frais, pas les envois en cours ; les relever chez MMGate et les enregistrer dans « Argent » → « Frais et retraits » (`/admin/money/entries`). La marge ne couvre que les jours dont les frais ne sont pas enregistrés ; sur ces jours-là elle couvre aussi une perte plus petite qu'elle |
| `DRIFT` (`RECONCILIATION_DRIFT`) | rien n'explique l'écart | d'abord les envois en cours, que « Argent » nomme sous l'écart : attendre qu'ils se terminent avant d'enregistrer quoi que ce soit. Puis votre propre argent. Un retrait fait chez MMGate, ou des frais, s'enregistrent dans « Argent » → « Frais et retraits » : l'écart disparaît. Un ajout ou un retour ne peut pas encore être enregistré (story 08-18) et se lit comme un écart, du même montant, chaque nuit. Sinon, relevé MMGate contre les écritures : un paiement reçu que le site ne connaît pas, un envoi fait à la main, des frais au-dessus de la marge |
| `RECONCILIATION_GAP` | une écriture manque ou est fausse, même quand les sommes tombent juste | les identifiants sont dans la ligne `ReconciliationRun` (colonne `gaps`) : `unbooked`, paiements reçus sans écriture (`ProviderOperation`) ; `stray`, écritures sans le paiement qu'elles disent (`originId`) ; `payouts`, envois terminés mal écrits (`Disbursement`) |
| `RECONCILIATION_NO_ANSWER` | pas de solde lu à 02:00 ni à aucun essai jusqu'à 08:00 (`failure` : `UNREACHABLE`, pas de réponse ; `REFUSED`, MMGate refuse notre jeton ; `NOT_A_BALANCE`, une réponse sans solde, ou une lecture qui échoue d'une autre façon (alerte `PROVIDER_ERROR`) ; ou `MOVING` quand l'argent bougeait à chaque lecture) | MMGate répond-il ? sur `REFUSED`, le jeton (`MMGATE_API_TOKEN`) ; « Comparer maintenant » dans « Argent » quand il répond |

La liste `old` (opérations pas terminées après 24 h) n'alerte pas seule. Les comparaisons sont
gardées 400 jours, la dernière toujours.

## WhatsApp

1. Meta Business : le compte, le modèle (toujours approuvé ?), la qualité du numéro et les limites
   d'envoi.
2. Render : les lignes `WhatsApp … not sent` disent quel modèle.
3. Le jeton `WHATSAPP_ACCESS_TOKEN` a-t-il expiré ou été révoqué ?

## API ou base en panne

1. Neon d'abord (page de statut, état du projet, quota de calcul), puis `DATABASE_URL` dans
   Render. En production, Render interroge la base : quand elle tombe, il cesse d'envoyer le
   trafic au service puis le redémarre, et `<API>/v1/health` ne répond plus non plus.
2. La base va bien : c'est l'API (Render : état du service, journaux, dernier déploiement).
   `<API>/v1/health` avec `ok` et `?deep=1` en 503 : l'API tient mais n'atteint pas la base.
3. Après un déploiement : les journaux du démarrage (variable manquante, migration en échec).

Les 503 du contrôle de santé ne sont pas envoyés à Sentry (ils restent dans les journaux Render) :
ce sont les moniteurs UptimeRobot qui signalent la panne.

En préview, une alerte isolée peut venir du réveil : l'API gratuite s'endort après 15 min et la
base met un moment à répondre. Attendre le contrôle suivant.

## Site en panne

1. `<site>/api/health` : sans réponse, c'est Vercel (déploiement, domaine, page de statut).
2. `/api/health` répond mais pas l'accueil : le dernier déploiement du site (journaux Vercel).
   L'accueil répond même sans l'API : une panne de l'API se voit au moniteur « API et base »
   (« API ou base en panne »), pas à ceux du site.
3. Le dernier déploiement est en cause : *Instant Rollback* dans Vercel.

## Sauvegarde

1. Le journal du workflow GitHub en échec.
2. Les secrets du workflow et le stockage (jeton expiré, bucket, quota).
3. Relancer le workflow à la main ; sans sauvegarde de la nuit, le signaler au propriétaire.

## L'argent de la plateforme (Guichet · Argent)

Rien ici ne vient d'une alerte : ce sont les gestes du propriétaire pour que « à vous » reste juste
(`/admin/money/entries`, story 08-16). La page écrit au grand livre et n'envoie rien.

1. **Chaque lundi** : « Enregistrer des frais », avec les « Frais lus dans le tableau de bord
   MMGate » pour les jours terminés qui ne sont pas encore enregistrés. Un jour sans frais s'inclut dans
   la période voisine ; sinon annuler la voisine et la ressaisir plus large.
2. **Un retrait** : l'enregistrer d'abord ici (« Enregistrer un retrait »), puis le faire chez MMGate,
   du même montant. Un montant refusé ne se retire pas.
3. **Une ligne fausse** : « Détail », puis « Annuler cette ligne », et saisir la bonne.
4. **« Il manque … »** : ne rien retirer. Si l'argent est déjà sorti, le remettre chez MMGate.
