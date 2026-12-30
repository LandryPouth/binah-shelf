# En cas d'incident

Une clé publiée, un compte volé, des données lues par quelqu'un d'autre : suivre ces étapes dans
l'ordre. Noter l'heure de chaque geste.

## 1. Arrêter la fuite

| Ce qui a fui | Premier geste |
|---|---|
| Une clé de fournisseur | la révoquer chez lui, puis poser la nouvelle dans Render ou Vercel |
| `DATABASE_URL` | changer le mot de passe dans Neon, puis la variable, puis redéployer |
| `JWT_SECRET` | le changer et redéployer, puis révoquer toutes les sessions (étape 2) |
| `SECOND_FACTOR_KEY` | la changer, puis réinitialiser chaque admin |
| `HANDOVER_CODE_SECRET` | le changer : le code de chaque commande en attente change |
| Un compte (GitHub, Render…) | changer son mot de passe, fermer ses sessions, puis changer les secrets qu'il montrait |
| Un compte admin de Binah | révoquer ses sessions, réinitialiser sa double vérification, relire `/admin/journal` |

Si le code lui-même laisse passer : revenir au déploiement précédent
([deployment.md](../deployment.md#revenir-en-arrière)), ou suspendre le service dans Render.

Ne rien effacer : les journaux de Render, Vercel, Neon et Sentry servent de preuves. Les exporter,
car leur durée de conservation est courte.

## 2. Révoquer les sessions

Le propriétaire lance ces commandes contre la base de production. Tout le monde devra se
reconnecter :

```sql
UPDATE "Session" SET "revokedAt" = now() WHERE "revokedAt" IS NULL;
```

Un seul compte : ajouter `AND "userId" = '<id>'`. L'effet est immédiat.

Double vérification d'un admin : `pnpm --filter @binah/api run admin:reset-second-factor <email>`.

## 3. Mesurer

- Quelles données : noms, emails, numéros, adresses, commandes ? De combien de personnes ?
- Depuis quand, et jusqu'à quand ?
- Par où ? Relire le journal admin, les journaux de l'API et les connexions des comptes.

## 4. Prévenir

La loi n° 2024/017 du 23 décembre 2024 (article 22, d'après les analyses publiées) demande de
notifier une violation de données à l'autorité de protection **et** aux personnes concernées, sans
seuil de gravité. Le délai exact n'a pas été vérifié dans le texte et le décret d'application est
encore attendu : **appeler l'avocat le jour même** et ne pas attendre d'avoir tout compris.

Le message aux personnes, en français et en anglais, dit : ce qui s'est passé et quand, quelles
données, ce qui a été fait, ce qu'elles doivent faire (changer un mot de passe, se méfier d'un
message), et à qui écrire. Ne rien minimiser ni supposer.

Prévenir aussi les fournisseurs concernés, et les boutiques si leurs clients sont touchés.

## 5. Corriger et noter

- Corriger la cause, avec un test qui échoue sans la correction.
- Garder une fiche : dates, cause, données et nombre de personnes, gestes, notifications envoyées.
- Mettre à jour ces guides.

## Une faille signalée par un chercheur

Répondre sous 72 heures, remercier, reproduire, corriger, puis le prévenir. Ne jamais menacer
quelqu'un qui signale de bonne foi.
