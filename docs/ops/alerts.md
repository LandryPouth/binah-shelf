# Alertes et surveillance

Story 13-05. Ce fichier dit quoi créer chez Sentry et UptimeRobot ; rien n'y est créé tant que le
propriétaire n'a pas donné son go (ou ne l'a pas fait lui-même). Que faire quand une alerte
arrive : `docs/ops/runbook.md`.

## Sentry (région UE)

Deux projets : `binah-api` et `binah-web`. Sans DSN, rien n'est envoyé. Les variables sont dans
`docs/deployment.md`, « Surveillance ». La préview a sa propre clé DSN dans chaque projet, avec une
limite de débit, pour ne pas vider le quota de la production. Destinataire de chaque règle : le propriétaire, par email.

| Alerte | Projet | Règle | Premiers contrôles |
|---|---|---|---|
| Nouvelle erreur en production | `binah-api` et `binah-web` | alerte sur les *issues* : une *issue* nouvelle ou redevenue ouverte, filtre `environment:production` | `runbook.md`, « Nouvelle erreur » |
| Pic d'erreurs | les deux | alerte sur les métriques : nombre d'erreurs, `environment:production`, en 10 min : plus de 5 pour `binah-api`, plus de 20 pour `binah-web` | `runbook.md`, « Pic d'erreurs » |
| Tâche planifiée en échec | `binah-api` | alerte sur les *issues* : tag `source:cron`, `environment:production`, à chaque événement (au plus un email par heure) | `runbook.md`, « Tâche planifiée » |
| L'argent qui sort (stories 08-14 et 08-13) | `binah-api` | alerte sur les *issues* : tag `source:payment`, `errorCode` commençant par `MONEY_OUT_`, `DISBURSEMENT_`, `ESCROW_` ou `REFUND_`, ou valant `PAYMENT_ANSWER_LOST` ou `PAYMENT_IDOPER_TAKEN` (réponse perdue ou numéro d'opération déjà pris, d'un envoi comme d'un paiement), `environment:production`, **à chaque événement** (un deuxième arrêt n'est pas une *issue* « nouvelle » ; chaque versement a la sienne, par son empreinte type, code, `disbursementId`) | `runbook.md`, « L'argent ne sort plus » ; pour `ESCROW_`, « Le séquestre n'est pas libéré » ; pour `REFUND_`, « Un remboursement attend ou a échoué » |
| MMGate et le grand livre (story 08-09) | `binah-api` | alerte sur les *issues* : tag `source:payment`, `errorCode` commençant par `RECONCILIATION_`, `environment:production`, **à chaque événement** | `runbook.md`, « MMGate et le grand livre » |
| Messages WhatsApp en échec | `binah-api` | alerte sur les métriques : erreurs avec `source:notification`, `environment:production`, plus de 2 en 1 h | `runbook.md`, « WhatsApp » |

Les seuils (5 et 20 en 10 min, 2 en 1 h) sont un point de départ pour un faible trafic : à revoir après
le premier mois. L'alerte WhatsApp ne compte que les messages de notification refusés à l'envoi :
ni les codes de vérification du téléphone, ni les échecs que Meta annonce plus tard par son
webhook.

L'API n'envoie la même panne qu'une fois par quart d'heure et par instance (story 08-14) ; les
alertes d'argent, elles, partent toutes. Les seuils en nombre d'événements de `binah-api` comptent
donc ce que cette limite laisse passer : une panne qui dure donne environ 4 événements par heure
(« plus de 2 en 1 h » sonne pour un jeton WhatsApp expiré après une demi-heure d'échecs), et « plus
de 5 en 10 min » veut dire six pannes différentes, ou la même sur six routes. `binah-web` n'a pas
cette limite.

## Sauvegardes (story 13-04)

Les workflows de la story 13-04 sont en place ; les passages programmés ne font rien tant que
`BACKUP_ENABLED` n'est pas posé ([backups.md](backups.md)). Tout échec de la sauvegarde ou du test
de restauration ouvre une *issue* GitHub. Aucun moniteur « battement de cœur » ne signale un
horaire qui ne passe plus : regarder *Actions → Backup* une fois par semaine.

| Alerte | Règle | Premiers contrôles |
|---|---|---|
| Sauvegarde ou restauration en échec | *issue* GitHub ouverte par le workflow ; le dépôt suivi par email (*Watch* → *Custom* → *Issues*) | `runbook.md`, « Sauvegarde » |

## UptimeRobot

Contact d'alerte : l'email du propriétaire (`uptimerobot getAlertContacts` donne son identifiant).
Trois moniteurs par environnement :

| Moniteur | Adresse | Type | Intervalle production / préview | Alerte | Premiers contrôles |
|---|---|---|---|---|---|
| API et base | `<API>/v1/health?deep=1` | HTTP | 5 min / 15 min | pas de réponse 2xx | `runbook.md`, « API ou base en panne » |
| Site | `<site>/api/health` | HTTP | 5 min / 15 min | pas de réponse 2xx | `runbook.md`, « Site en panne » |
| Page d'accueil | `<site>/fr` | mot-clé `Binah Shelf` | 5 min / 15 min | le mot-clé manque | `runbook.md`, « Site en panne » |

Création avec le CLI (`interval` en secondes : `300` en production, `900` en préview ;
`keyword_type=2` alerte quand le mot-clé est absent) :

```
uptimerobot newMonitor friendly_name="Binah production - API et base" type=1 url="<API>/v1/health?deep=1" interval=300 alert_contacts="<id>_0_0"
uptimerobot newMonitor friendly_name="Binah production - Site" type=1 url="<site>/api/health" interval=300 alert_contacts="<id>_0_0"
uptimerobot newMonitor friendly_name="Binah production - Accueil" type=2 url="<site>/fr" keyword_type=2 keyword_value="Binah Shelf" interval=300 alert_contacts="<id>_0_0"
```

Les moniteurs de préview peuvent être créés par le run ; ceux de production seulement sur go.
Tant que Vercel protège la préview par sa connexion (réglage par défaut), les deux moniteurs du
site de préview ne voient que cette protection (`deployment.md`, « Préview »).

### Préview : les trois moniteurs en place (01/01/2027)

Les intervalles du tableau (15 min) ne valent pour la préview que sur le site :

| Moniteur | Identifiant | Adresse | Intervalle |
|---|---|---|---|
| Site | 805240092 | `https://<site de préview>/api/health` | 15 min |
| API et base | 805240093 | `https://binah-api-preview.onrender.com/v1/health?deep=1` | une fois par jour |
| Page d'accueil | 805240094 | `https://<site de préview>/fr` (mot-clé) | une fois par jour |

Une visite toutes les 15 min de l'API, ou de l'accueil qui l'appelle, la garderait éveillée et, par
ses tâches planifiées, la base Neon gratuite aussi : le quota du mois y passerait. Une panne de
l'API de préview peut donc n'être signalée qu'au bout d'un jour. En production, les intervalles du
tableau s'appliquent.

## Ce que voit chaque point de santé

- `<API>/v1/health` : l'API répond. La base n'est pas interrogée.
- `<API>/v1/health?deep=1` : la base répond aussi, en 1 s au plus, sinon 503.
- `<site>/api/health` : le site répond. Ni l'API ni la base ne sont interrogées.

Le 503 du contrôle de santé est journalisé mais jamais envoyé à Sentry : c'est UptimeRobot qui
signale la panne.

Aucun ne dit de version ni la cause d'une panne. Ils ne comptent pas dans les limites de requêtes
(le site n'en a pas) et une réponse réussie de l'API n'écrit pas de ligne dans ses journaux.

Render interroge `?deep=1` en production et le contrôle simple en préview, pour ne pas réveiller
la base gratuite. Une base interrogée en continu ne se met pas en veille : à regarder sur la
facture Neon de production.
