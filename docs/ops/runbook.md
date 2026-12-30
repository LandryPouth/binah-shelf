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

1. `<API>/v1/health` : sans réponse, c'est l'API (Render : état du service, journaux, dernier
   déploiement). Avec `ok`, l'API tient et c'est la base.
2. `<API>/v1/health?deep=1` en 503 : Neon (page de statut, état du projet, quota de calcul) et
   `DATABASE_URL` dans Render.
3. Après un déploiement : les journaux du démarrage (variable manquante, migration en échec).

Pendant une panne de la base, Render redémarre le service de production : son contrôle interroge
la base. Sentry regroupe les 503 en une *issue*.

En préview, une alerte isolée peut venir du réveil : l'API gratuite s'endort après 15 min et la
base met un moment à répondre. Attendre le contrôle suivant.

## Site en panne

1. `<site>/api/health` : sans réponse, c'est Vercel (déploiement, domaine, page de statut).
2. `/api/health` répond mais pas l'accueil : l'API (ci-dessus) ou le dernier déploiement du site
   (journaux Vercel).
3. Le dernier déploiement est en cause : *Instant Rollback* dans Vercel.

## Sauvegarde

1. Le journal du workflow GitHub en échec.
2. Les secrets du workflow et le stockage (jeton expiré, bucket, quota).
3. Relancer le workflow à la main ; sans sauvegarde de la nuit, le signaler au propriétaire.
