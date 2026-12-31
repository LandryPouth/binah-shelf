# Clés et comptes

Le propriétaire détient chaque compte. Les secrets vivent dans son gestionnaire de mots de passe et
dans Render ou Vercel, jamais dans le dépôt, un message ou une capture d'écran.

## Les comptes

Double vérification partout, avec une clé FIDO2 là où le service l'accepte, et une seconde clé
rangée ailleurs. Garder les codes de secours dans le gestionnaire de mots de passe.

| Compte | Ce qu'un voleur obtiendrait |
|---|---|
| Boîte email du propriétaire | la réinitialisation de tous les autres comptes : à protéger en premier |
| Gestionnaire de mots de passe | tous les secrets |
| GitHub | le code, et ce qui part en production |
| Render | l'API et tous ses secrets |
| Vercel | le site et ses secrets |
| Neon (base de données) | toutes les données personnelles |
| Registraire du domaine | le site et les emails |
| Cloudinary | les photos |
| Resend | l'envoi d'emails au nom de Binah Shelf |
| Meta (WhatsApp, connexion Facebook) | les messages au nom de Binah Shelf |
| Google Cloud (connexion Google) | la connexion par Google |
| Sentry | les rapports d'erreur |
| DeepL | le quota de traduction |
| UptimeRobot | les alertes |

Tenir la liste des personnes qui ont accès à chacun, et la relire tous les six mois.

## Les secrets

| Secret | Où | Obtenu |
|---|---|---|
| `DATABASE_URL` | Render | Neon |
| `JWT_SECRET` | Render | généré |
| `EDGE_PROXY_SECRET` | Render et Vercel, même valeur | généré |
| `SECOND_FACTOR_KEY` | Render | généré (32 octets en base64) |
| `PHONE_CODE_PEPPER` | Render | généré |
| `HANDOVER_CODE_SECRET` | Render | généré |
| `RESEND_API_KEY` | Render | Resend |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET` | Render | Meta |
| `WHATSAPP_VERIFY_TOKEN` | Render et l'app Meta | généré |
| `CLOUDINARY_API_SECRET` | Render | Cloudinary |
| `GOOGLE_CLIENT_SECRET`, `FACEBOOK_APP_SECRET` | Render | Google Cloud, Meta |
| `DEEPL_API_KEY` | Render | DeepL |
| `SENTRY_AUTH_TOKEN` | Vercel | Sentry |

Générer : `openssl rand -base64 48` (`-base64 32` pour `SECOND_FACTOR_KEY`). La production et la
préview n'ont jamais la même valeur.

## Changer un secret

Quand : tout de suite après une fuite ou le départ d'une personne qui y avait accès, sinon une fois
par an pour les clés des fournisseurs. `SECOND_FACTOR_KEY` et `HANDOVER_CODE_SECRET` ne se changent
que s'ils ont fui.

La marche à suivre et ce que chaque changement casse sont dans
[deployment.md, « Changer un secret »](../deployment.md#changer-un-secret). Révoquer l'ancienne clé
chez le fournisseur une fois la nouvelle déployée ; après une fuite, la révoquer d'abord.

## GitHub

- Alertes Dependabot allumées ; ses PR passent par la CI comme les autres.
- Réglages → Actions : exiger que les actions soient fixées à un SHA complet.
- Tant que le dépôt est public, un secret poussé est perdu, même effacé ensuite. Le changer.
