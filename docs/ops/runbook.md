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
2. Sentry : une seule *issue* ou plusieurs ? Une seule, née avec la dernière `release` : retour en
   arrière.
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

1. La pile dans Sentry et les lignes `cron-…` de même `requestId` dans Render.
2. La base répond-elle (`?deep=1`) ? Une coupure fait échouer plusieurs tâches à la fois.
3. Est-ce répété à l'exécution suivante ? Une tâche reprend d'elle-même à son prochain passage ;
   si elle échoue encore, vérifier ce qu'elle laisse en retard (commandes non expirées, stock
   réservé, messages non partis).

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

1. **Chaque lundi** : « Enregistrer des frais », avec les « Commissions » lues dans le tableau de bord
   MMGate pour les jours terminés qui ne sont pas encore enregistrés. Un jour sans frais s'inclut dans
   la période voisine ; sinon annuler la voisine et la ressaisir plus large.
2. **Un retrait** : l'enregistrer d'abord ici (« Enregistrer un retrait »), puis le faire chez MMGate,
   du même montant. Un montant refusé ne se retire pas.
3. **Une ligne fausse** : « Détail », puis « Annuler cette ligne », et saisir la bonne.
4. **« Il manque … »** : ne rien retirer. Si l'argent est déjà sorti, le remettre chez MMGate.
