# Sauvegardes de la base

Story 13-04. Chaque nuit, une copie chiffrée de la base ; chaque mois, la preuve qu'elle
s'ouvre. Rien ici ne touche l'application : couper les deux workflows n'arrête aucun service.

## Ce qui tourne

| Quand | Workflow | Ce qu'il fait |
|---|---|---|
| Chaque nuit, 01:00 UTC | `.github/workflows/backup.yml` (**Backup**) | `pg_dump` (rôle en lecture seule), chiffrement `age`, envoi sous `binah/AAAA-MM-JJ.dump.age` |
| Le 2 de chaque mois, 04:00 UTC | `.github/workflows/backup-restore-test.yml` (**Backup restore test**) | prend la dernière sauvegarde, la déchiffre, la restaure dans un PostgreSQL jetable du job, vérifie |

Les deux se lancent aussi à la main (*Actions → le workflow → Run workflow*).

La vérification mensuelle échoue si : la dernière sauvegarde a plus de 2 jours, le fichier ne se
déchiffre pas, `pg_restore` signale une erreur, le nombre de tables diffère de celui de la
sauvegarde, la dernière migration n'est pas la dernière du dépôt, ou `User`, `Order` ou `Listing`
est vide. Avant la première commande réelle, `Order` vide fait donc échouer la vérification d'une
base de production : c'est voulu (rien ne prouve qu'on a la bonne base).

Un échec ouvre l'issue « Nightly backup failed » ou « Backup restore test failed » (une seule
ouverte par sujet, les échecs suivants s'y ajoutent). La fermer une fois un passage réussi.

**Le dépôt est public, les journaux des workflows aussi** : les scripts n'affichent ni adresse de
base, ni donnée, ni clé. Le message de PostgreSQL est caché (il peut citer une ligne) ; seule une
cause connue est nommée. Pour le lire, relancer le script à la main avec `BACKUP_SHOW_ERRORS=1`,
jamais dans un workflow.

Deux limites de GitHub : les horaires ne partent que de la branche par défaut (`develop`), et
GitHub les coupe après 60 jours sans activité sur un dépôt public (un email prévient ; les
rallumer dans *Actions*). Aucune issue ne s'ouvre pour un horaire coupé.

## Mise en place (le propriétaire)

1. **Bucket R2**, juridiction UE, privé (ni domaine public ni `r2.dev`). Un jeton d'API limité à
   ce bucket, droits *Object Read & Write*.
2. **Effacement à 30 jours** (avec votre compte, le jeton du bucket n'a pas ce droit) :

   ```
   npx wrangler r2 bucket lifecycle add <bucket> expire-30-days binah/ --expire-days 30 --jurisdiction eu
   npx wrangler r2 bucket lifecycle list <bucket> --jurisdiction eu
   ```

3. **Clés `age`** : `age-keygen -o binah-backup.key`. La ligne `public key: age1…` est le
   destinataire ; le fichier est la clé privée. La ranger dans le gestionnaire de mots de passe
   **et** une copie hors ligne : sans elle, aucune sauvegarde ne s'ouvre. Puis effacer le fichier.
4. **Rôle de lecture** sur la base (en production : action de production, sur votre accord) :

   ```
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/sql/backup-role.sql
   psql "$DATABASE_URL" -c '\password binah_backup'
   ```

   Le créer avec ce fichier, pas dans la console Neon (ses rôles sont administrateurs).
5. **Secrets GitHub** (*Settings → Secrets and variables → Actions*) :

   | Secret | Valeur |
   |---|---|
   | `BACKUP_DATABASE_URL` | la chaîne **directe** (hôte sans `-pooler`) avec le rôle `binah_backup` |
   | `BACKUP_AGE_RECIPIENT` | `age1…` |
   | `BACKUP_AGE_IDENTITY` | la ligne `AGE-SECRET-KEY-1…` |
   | `R2_ENDPOINT` | `https://<identifiant de compte>.eu.r2.cloudflarestorage.com` |
   | `R2_BUCKET` | nom du bucket |
   | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | le jeton du bucket |

   Variables (onglet *Variables*, facultatives) : `PG_MAJOR` = version majeure de la base
   (17 par défaut ; `pg_dump` refuse une base plus récente que lui) ; `BACKUP_DEPLOYED_REF` =
   branche dont la base est déployée (`develop` par défaut : la préview ; **`main` pour la
   production**).

D'abord avec les valeurs de la **préview** (bucket, rôle et base de préview), puis les mêmes noms
avec les valeurs de production. Tant que les secrets manquent, chaque nuit échoue et le dit.

## Vérifier à la main

1. *Backup → Run workflow* : le journal finit par `backup: uploaded binah/….dump.age`.
2. *Backup restore test → Run workflow* : il finit par `backup: restore checked`.
3. Objet abîmé : envoyer n'importe quel fichier sous `test/abime` (hors de `binah/`), relancer la
   vérification avec `object_key` = `test/abime` : le job échoue et une issue s'ouvre. Effacer
   l'objet, fermer l'issue.

## Restaurer à la main

Toujours dans une **base neuve et vide**, jamais par-dessus la base qui sert. Le script refuse une
base qui a déjà des tables.

Il faut `psql` et `pg_restore` (version de la base ou plus récente), `age`, la CLI `aws`, ce dépôt
(à la branche déployée) et la clé privée.

1. Créer une base vide (Neon : *Databases → New database*) et copier sa chaîne directe.
2. Restaurer la dernière sauvegarde. Les secrets se tapent sans écho, pas dans la commande :

   ```
   read -rsp 'Base neuve : ' RESTORE_DATABASE_URL; echo
   read -rsp 'Clé privée age : ' BACKUP_AGE_IDENTITY; echo
   read -rsp 'Secret R2 : ' R2_SECRET_ACCESS_KEY; echo
   export RESTORE_DATABASE_URL BACKUP_AGE_IDENTITY R2_SECRET_ACCESS_KEY
   export R2_ENDPOINT=https://<compte>.eu.r2.cloudflarestorage.com R2_BUCKET=<bucket> R2_ACCESS_KEY_ID=<id>
   scripts/backup/restore-check.sh
   ```

   Une autre nuit : `export BACKUP_OBJECT_KEY=binah/AAAA-MM-JJ.dump.age`. Un fichier déjà
   téléchargé (sans R2) : `export BACKUP_FILE=<fichier> EXPECTED_TABLES=<n>`, `n` étant la
   métadonnée `tables` de l'objet (aussi écrite dans le journal de la nuit).

   Une sauvegarde prise avant une migration fait échouer la vérification de la dernière
   migration **après** la restauration : les données sont là ; utiliser
   `MIGRATIONS_DIR` d'un dépôt à la bonne version, ou passer les migrations manquantes
   (`prisma migrate deploy`, sur la base neuve).
3. Remettre le rôle de sauvegarde : `psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/sql/backup-role.sql`.
4. Basculer : poser la nouvelle chaîne dans `DATABASE_URL` (Render), redéployer, vérifier
   `/v1/health`. Mettre à jour `BACKUP_DATABASE_URL` vers la nouvelle base.
5. Garder l'ancienne base tant que tout n'est pas vérifié. Ce qui a été écrit depuis la
   sauvegarde n'est pas dans la nouvelle : au pire une journée.

## Conservation et vie privée

Les sauvegardes sont gardées **30 jours**. Une donnée effacée de la base (compte supprimé, par
exemple) reste donc dans les sauvegardes jusqu'à 30 jours, chiffrée ; la politique de
confidentialité (story 13-03) doit le dire. Après une restauration, refaire les effacements
demandés depuis la date de la sauvegarde.

## L'historique du fournisseur

Neon sait aussi revenir à un instant passé (*Restore* / branche à une date), sur une durée qui
dépend de l'offre : la vérifier dans la console. C'est le premier recours après une erreur
récente ; la sauvegarde chiffrée sert quand le compte ou le projet lui-même est perdu.
