# Sauvegardes de la base

Story 13-04. Chaque nuit, une copie chiffrée de la base ; chaque mois, la preuve qu'elle
s'ouvre. Rien ici ne touche l'application : couper les deux workflows n'arrête aucun service.

## Ce qui tourne

| Quand | Workflow | Ce qu'il fait |
|---|---|---|
| Chaque nuit, 01:00 UTC | `.github/workflows/backup.yml` (**Backup**) | `pg_dump` (rôle en lecture seule), chiffrement `age`, envoi sous `binah/AAAA-MM-JJ.dump.age` |
| Le 2 de chaque mois, 04:00 UTC | `.github/workflows/backup-restore-test.yml` (**Backup restore test**) | prend la dernière sauvegarde, la déchiffre, la restaure dans un PostgreSQL jetable du job, vérifie |

Les deux se lancent aussi à la main (*Actions → le workflow → Run workflow*). Les passages
programmés attendent la variable de dépôt `BACKUP_ENABLED` = `true` : sans elle ils ne font rien, **le
passage reste vert**, et le job *Check BACKUP_ENABLED* le signale (avertissement et résumé, aussi sur
un lancement à la main). Une autre valeur que `true` fait échouer ce job et ouvre l'issue.

Une sauvegarde n'est jamais écrasée : un second passage le même jour s'appelle
`binah/AAAA-MM-JJTHHMMSSZ.dump.age` (heure UTC), et la vérification prend la plus récente. Après un
accident, **la bonne copie peut donc être la première du jour** : la choisir avec
`BACKUP_OBJECT_KEY`.

La vérification mensuelle échoue si : la dernière sauvegarde a plus de 2 jours, le fichier ne se
déchiffre pas, `pg_restore` signale une erreur, le nombre de tables diffère de celui de la
sauvegarde, la dernière migration restaurée n'est pas celle notée avec la sauvegarde (ou n'existe
pas dans le dépôt), ou `User`, `Order` ou `Listing` est vide. Une migration fusionnée après la
sauvegarde ne fait pas échouer : le journal dit de combien elle est en retard (un retard qui
grandit signale un déploiement arrêté). Avant la première commande réelle, `Order` vide fait donc échouer la vérification d'une
base de production : c'est voulu (rien ne prouve qu'on a la bonne base).

Un échec ouvre l'issue « Nightly backup failed » ou « Backup restore test failed » (une seule
ouverte par sujet, les échecs suivants s'y ajoutent). La fermer une fois un passage réussi.

**Le dépôt est public, les journaux des workflows aussi** : les scripts n'affichent ni adresse de
base, ni donnée, ni clé. Le message de PostgreSQL est caché (il peut citer une ligne) ; seule une
cause connue est nommée. Pour le lire, relancer le script à la main avec `BACKUP_SHOW_ERRORS=1`,
jamais dans un workflow. Pour la même raison, la vérification ferme le journal du PostgreSQL du
job avant de restaurer (GitHub l'affiche à la fin, et PostgreSQL y cite les lignes en erreur).

Deux limites de GitHub : les horaires ne partent que de la branche par défaut (`develop`), et
GitHub les coupe après 60 jours sans activité sur un dépôt public (un email prévient ; les
rallumer dans *Actions*). Aucune issue ne s'ouvre pour un horaire coupé ou désactivé à la main :
**l'arrêt est silencieux, et la règle des 30 jours vide le bucket pendant ce temps** (plus aucune
sauvegarde environ 31 jours après la dernière nuit réussie). Aucune surveillance « battement de
cœur » n'alerte quand la nuit ne passe plus (la story 13-05 n'en a pas posé) : regarder
*Actions → Backup* au moins une fois par semaine.

## Mise en place (le propriétaire)

1. **Bucket R2**, juridiction UE, privé (ni domaine public ni `r2.dev`). **Deux** jetons d'API
   limités à ce bucket : *Object Read & Write* (la nuit) et *Object Read only* (la vérification
   mensuelle). Ranger les deux dans le gestionnaire de mots de passe.
2. **Effacement à 30 jours et verrou à 29 jours** (avec votre compte, les jetons du bucket n'ont
   pas ce droit). Le verrou empêche d'effacer ou d'écraser une sauvegarde récente, même avec le
   jeton d'écriture ; il passe avant la règle d'effacement, d'où un jour de moins.

   ```
   npx wrangler r2 bucket lifecycle add <bucket> expire-30-days binah/ --expire-days 30 --jurisdiction eu
   npx wrangler r2 bucket lock add <bucket> keep-29-days binah/ --retention-days 29 --jurisdiction eu
   npx wrangler r2 bucket lifecycle list <bucket> --jurisdiction eu
   npx wrangler r2 bucket lock list <bucket> --jurisdiction eu
   ```

3. **Clés `age`** : `age-keygen -pq=false -o binah-backup.key`. `-pq=false` est nécessaire : age 1.4
   produit sinon des clés post-quantiques (`age1pq1…`) que l'age 1.1.1 des workflows ne lit pas (un
   age ancien, qui ne connaît pas `-pq`, se passe de l'option). La ligne `public key: age1…` est le
   destinataire ; le fichier est la clé privée. La ranger dans le gestionnaire de mots de passe
   **et** une copie hors ligne : sans elle, aucune sauvegarde ne s'ouvre. Puis effacer le fichier.
4. **Rôle de lecture** sur la base (en production : action de production, sur votre accord). La
   chaîne du propriétaire des tables se donne **sans mot de passe**
   (`postgresql://<rôle>@<hôte>/<base>?sslmode=require`) : les arguments d'une commande sont lisibles
   par les autres programmes de la machine. Les deux mots de passe (le sien, puis celui du nouveau
   rôle, long, **lettres et chiffres seulement**, généré par le gestionnaire et rangé dedans) se
   tapent sans écho. Dans bash, **ligne par ligne** : collé d'un bloc, `read` avale la ligne suivante.

   ```
   read -rp 'Chaîne sans mot de passe : ' OWNER_URL
   read -rsp 'Son mot de passe : ' PGPASSWORD; echo
   export PGPASSWORD
   psql "$OWNER_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/sql/backup-role.sql
   read -rsp 'Mot de passe de binah_backup : ' BACKUP_ROLE_PASSWORD; echo
   export BACKUP_ROLE_PASSWORD
   printf '%s\n' '\getenv pw BACKUP_ROLE_PASSWORD' "ALTER ROLE binah_backup PASSWORD :'pw';" |
     psql "$OWNER_URL" -X -v ON_ERROR_STOP=1
   unset BACKUP_ROLE_PASSWORD PGPASSWORD
   ```

   Pas de `\password` : il envoie un mot de passe déjà haché, que Neon refuserait (un seul
   témoignage, d'où l'essai sur la préview d'abord). Créer le rôle avec ce fichier, pas dans la
   console Neon (ses rôles sont administrateurs) : le fichier refuse un rôle qui a des droits
   d'administration, qui appartient à un autre rôle, qui possède un objet ou qui peut écrire.

   Chez Neon, une fois ce rôle créé la base a deux rôles : `neonctl connection-string` exige alors
   `--role-name` (`neonctl connection-string <branche> --role-name <rôle> --database-name <base>`,
   sans `--pooled` : la chaîne directe).
5. **Environnement GitHub `backup`** (*Settings → Environments*), à créer **avant** les secrets :
   *Deployment branches and tags → Selected branches* : `develop` et `main`. Ses secrets ne sont
   donnés à aucune autre branche poussée. Ne pas les mettre dans les secrets du dépôt.

   **Avant de rendre le dépôt privé** : sur un dépôt privé d'un compte gratuit, GitHub ne donne plus
   les environnements ni leurs secrets, et les deux workflows échouent (variables manquantes). Choisir
   alors : passer à GitHub Pro, ou recréer les mêmes secrets dans ceux du dépôt (toute branche poussée
   peut alors les lire ; retirer la ligne `environment: backup` des deux workflows n'est pas
   nécessaire). Dans les deux cas, relancer les deux workflows à la main et vérifier qu'ils passent.

   | Secret de l'environnement | Valeur |
   |---|---|
   | `BACKUP_DATABASE_URL` | la chaîne **directe** (hôte sans `-pooler`) avec le rôle `binah_backup` ; son mot de passe en lettres et chiffres seulement (`/`, `@`, `?` ou `%` casseraient la chaîne, le script la refuse) |
   | `BACKUP_AGE_RECIPIENT` | `age1…` |
   | `BACKUP_AGE_IDENTITY` | la ligne `AGE-SECRET-KEY-1…` |
   | `R2_ENDPOINT` | `https://<identifiant de compte>.eu.r2.cloudflarestorage.com` |
   | `R2_BUCKET` | nom du bucket |
   | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | le jeton *Read & Write* |
   | `R2_READ_ACCESS_KEY_ID`, `R2_READ_SECRET_ACCESS_KEY` | le jeton *Read only* |

6. **Variables du dépôt**, pas de l'environnement `backup` : là, les horaires ne les voient pas
   (*Settings → Secrets and variables → Actions → Variables*) :
   - `BACKUP_ENABLED` = `true`, une fois les secrets en place : les horaires partent ;
   - `PG_MAJOR` = la version majeure **de la base elle-même** (17 par défaut ; **16 pour la préview**
     chez Neon). La vérification
     restaure dans PostgreSQL 17, image figée par son empreinte : pour une base plus récente,
     changer l'image dans `backup-restore-test.yml` ;
   - `BACKUP_DEPLOYED_REF` = branche dont la base est déployée (`develop` par défaut : la
     préview ; **`main` pour la production**).

D'abord avec les valeurs de la **préview** (bucket, rôle et base de préview), puis les mêmes noms
avec les valeurs de production. **Le lendemain de chaque mise en place**, vérifier dans *Actions →
Backup* qu'un passage **programmé** (*Scheduled*) a exécuté le job *Dump, encrypt, upload* : un
lancement à la main qui passe ne le prouve pas.

## Vérifier à la main

1. *Backup → Run workflow* : le journal finit par `backup: uploaded binah/….dump.age`.
2. *Backup restore test → Run workflow* : il finit par `backup: restore checked`.
3. Objet abîmé : envoyer une **sauvegarde tronquée** (par exemple `head -c 100000` d'un fichier
   `.dump.age` téléchargé) sous `test/abime` (hors de `binah/`), relancer la vérification avec
   `object_key` = `test/abime` : le job échoue (« failed to decrypt ») et une issue s'ouvre. Effacer
   l'objet, fermer l'issue.

## Restaurer à la main

Toujours dans une **base neuve et vide**, jamais par-dessus la base qui sert. Le script refuse une
base qui a déjà des tables.

Il faut `psql` et `pg_restore` (version de la base ou plus récente), `age`, la CLI `aws`, ce dépôt
(à la branche déployée) et la clé privée. Le jeton R2 *Read only* suffit.

**L'argent qui sort, avant tout le reste (story 08-14).** Une base restaurée ne connaît pas les
envois partis depuis la sauvegarde : elle les croit à faire et les **renverrait**. Avant de
restaurer quoi que ce soit (la sauvegarde ci-dessous, ou un retour à un instant passé chez Neon),
retirer `MONEY_OUT` du service de l'API sur Render, y poser `ESCROW_RELEASE_ENABLED=false` et
`PAYOUT_BATCH_ENABLED=false`, et attendre le redéploiement. Les trois ne reviennent qu'à l'étape 7.

**Les libérations du séquestre (story 08-13) ne s'arrêtent pas avec `MONEY_OUT`.** Une base restaurée
ne connaît pas les litiges ouverts depuis la sauvegarde : 24 h après la remise, elle libérerait leur
argent, et une libération ne se reprend pas. `ESCROW_RELEASE_ENABLED=false` laisse l'argent retenu
(l'alerte des 7 jours continue).

1. Créer une base vide et copier sa chaîne directe.
   - Le projet Neon existe encore : *Databases → New database*.
   - **Le projet (ou le compte) Neon est perdu** : créer un nouveau projet (région Frankfurt, même
     version majeure que l'ancienne base), une base `binah` vide, et noter le nouvel hôte.
2. Restaurer la dernière sauvegarde. La chaîne de la base neuve se donne **sans mot de passe**, les
   secrets se tapent sans écho. Dans bash, **ligne par ligne** : collé d'un bloc, `read` avale la
   ligne suivante.

   ```
   read -rp 'Chaîne de la base neuve, sans mot de passe : ' RESTORE_DATABASE_URL
   read -rsp 'Son mot de passe : ' PGPASSWORD; echo
   export PGPASSWORD
   read -rsp 'Clé privée age : ' BACKUP_AGE_IDENTITY; echo
   read -rsp 'Secret R2 : ' R2_SECRET_ACCESS_KEY; echo
   export RESTORE_DATABASE_URL BACKUP_AGE_IDENTITY R2_SECRET_ACCESS_KEY
   export R2_ENDPOINT=https://<compte>.eu.r2.cloudflarestorage.com R2_BUCKET=<bucket> R2_ACCESS_KEY_ID=<id>
   scripts/backup/restore-check.sh
   ```

   Une autre copie : `export BACKUP_OBJECT_KEY=binah/AAAA-MM-JJ.dump.age`. Si la dernière
   sauvegarde est jugée trop ancienne (plus de 2 jours, la nuit s'est arrêtée), le message donne
   son nom : le mettre dans `BACKUP_OBJECT_KEY` la restaure quand même. Un fichier déjà téléchargé
   (sans R2) : `export BACKUP_FILE=<fichier> EXPECTED_TABLES=<n>`, `n` étant la métadonnée `tables`
   de l'objet (aussi écrite dans le journal de la nuit), et si possible `EXPECTED_MIGRATION`, sa
   métadonnée `migration`.

   Pour lire ces métadonnées (avec le jeton *Read only* et les variables ci-dessus) :

   ```
   AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto \
     aws --endpoint-url "$R2_ENDPOINT" s3api head-object --bucket "$R2_BUCKET" --key binah/AAAA-MM-JJ.dump.age --query Metadata
   ```

   Sans l'objet (le fichier seul), compter les tables sur la base **source**, tant qu'elle répond et
   n'a pas été migrée depuis la sauvegarde :

   ```
   psql "<chaîne de la base source>" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
   ```

   Si le journal dit que la sauvegarde a des migrations de retard, les passer sur la base **neuve**
   avant de basculer. Prisma lit `DATABASE_URL` : la donner sur la ligne, sinon il migre la base du
   `.env`, c'est-à-dire l'ancienne. La chaîne reste sans mot de passe la ligne lui ajoute le mot de
   passe dans l'environnement de la commande seulement, pas dans ses arguments :

   ```
   DATABASE_URL="${RESTORE_DATABASE_URL/@/:$PGPASSWORD@}" pnpm --filter @binah/api exec prisma migrate deploy
   ```
3. **Obligatoire avant de basculer** : arrêter l'envoi d'argent dans la base **neuve** (même
   terminal, migrations passées). La réponse doit être `UPDATE 1` :

   ```
   psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
   UPDATE "MoneyOutGate" SET "stoppedAt" = coalesce("stoppedAt", now() AT TIME ZONE 'UTC'),
     "stopCode" = 'RESTORE', "stopId" = gen_random_uuid(), "stopDisbursementId" = NULL, "alertedAt" = NULL;
   SQL
   ```
4. Remettre le rôle de sauvegarde (même terminal) : `psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/sql/backup-role.sql`.
   Sur un nouveau serveur, le rôle recréé **n'a pas de mot de passe** : lui en donner un (commandes
   du « Rôle de lecture » ci-dessus, avec la chaîne de la base neuve). Puis
   `unset PGPASSWORD BACKUP_AGE_IDENTITY R2_SECRET_ACCESS_KEY`.
5. Basculer : poser la nouvelle chaîne dans `DATABASE_URL` (Render), redéployer, vérifier
   `/v1/health`. Mettre à jour `BACKUP_DATABASE_URL` vers la nouvelle base.
6. Nouvel hôte (projet perdu) : remplacer `PRODUCTION_DB_HOST` (hôte sans `-pooler`) dans le
   service de préview sur Render et sur chaque machine qui lance un seed ou un script de
   développement contre une base distante. Sinon la garde protège l'ancien hôte, mort, et plus la
   production.
7. **Obligatoire avant toute relance** : relever chez MMGate tous les envois (versements et
   remboursements) partis depuis la date et l'heure de la sauvegarde, et les comparer à la base
   restaurée : chaque `Disbursement` qui n'est ni `SUCCEEDED` ni `FAILED`, et chaque versement ou
   remboursement que le site pourrait remettre en file. Tant qu'un envoi déjà parti chez MMGate
   peut repartir, **ne pas remettre `MONEY_OUT` et ne pas relancer** (inscrire un résultat à la
   main arrive avec la story 08-09). Une fois chaque envoi expliqué : remettre `MONEY_OUT=on` (s'il
   l'était avant), puis relancer ([runbook.md](runbook.md), « L'argent ne sort plus »).
   `PAYOUT_BATCH_ENABLED` : **le lot de 10 h** (story 08-06) voit encore disponible l'argent d'un
   versement parti depuis la sauvegarde et le **paierait une deuxième fois**. Ne le remettre à
   `true` (ou le retirer) qu'une fois chacun de ces versements inscrit au grand livre : la story 08-18
   donne l'écriture, un versement payé à la main (`SHOP_PAID_BY_HAND`).
   `ESCROW_RELEASE_ENABLED` : ne le remettre à `true` (ou le retirer) qu'une fois vérifiés les
   litiges ouverts depuis la sauvegarde (dans l'ancienne base si elle répond, sinon auprès des
   lecteurs et des boutiques) ; tant que l'un d'eux manque à la base restaurée et n'est pas réglé,
   le laisser à `false`.
8. **Obligatoire avant tout retrait** : ne rien retirer chez MMGate avant d'avoir relevé les retraits et les
   commissions depuis la sauvegarde et de les avoir ressaisis dans « Frais et retraits ». Un retrait
   refusé (les ventes perdues manquent aussi) : ne rien retirer tant que l'écart n'est pas expliqué.
9. Garder l'ancienne base tant que tout n'est pas vérifié. Ce qui a été écrit depuis la
   sauvegarde n'est pas dans la nouvelle : au pire une journée.

## Conservation et vie privée

Les sauvegardes sont gardées **30 jours**, et l'effacement peut prendre un jour de plus. Une donnée effacée de la base (compte supprimé, par
exemple) reste donc dans les sauvegardes environ 31 jours, chiffrée ; la politique de
confidentialité (story 13-03) doit le dire. Après une restauration, refaire les effacements
demandés depuis la date de la sauvegarde.

## L'historique du fournisseur

Neon sait aussi revenir à un instant passé (*Restore* / branche à une date), sur une durée qui
dépend de l'offre : la vérifier dans la console. C'est le premier recours après une erreur
récente ; la sauvegarde chiffrée sert quand le compte ou le projet lui-même est perdu.

Un retour à un instant passé oublie lui aussi les envois d'argent faits depuis, et les litiges
ouverts depuis : retirer `MONEY_OUT` et poser `ESCROW_RELEASE_ENABLED=false` et
`PAYOUT_BATCH_ENABLED=false` **avant**, puis, avant de les remettre, l'arrêt de l'étape 3 sur la base
revenue, et la comparaison et la vérification des litiges de l'étape 7.

**Obligatoire avant tout retrait**, ici aussi : ne rien retirer chez MMGate avant d'avoir relevé les retraits et les
commissions depuis la sauvegarde et de les avoir ressaisis dans « Frais et retraits ». Un retrait
refusé (les ventes perdues manquent aussi) : ne rien retirer tant que l'écart n'est pas expliqué.

L'étape 3 se sert de deux variables que seule l'autre voie avait posées. Ici, dans bash, donner
d'abord la chaîne de la base revenue, sans mot de passe, et son mot de passe, ligne par ligne :

```
read -rp 'Chaîne de la base revenue, sans mot de passe : ' RESTORE_DATABASE_URL
read -rsp 'Son mot de passe : ' PGPASSWORD; echo
export PGPASSWORD
```

Puis la commande de l'étape 3, et `unset PGPASSWORD`.
