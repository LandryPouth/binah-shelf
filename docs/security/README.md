# Sécurité de Binah Shelf

Story 13-02. Ce dossier dit au propriétaire ce qui protège la plateforme, quelles clés garder et
quoi faire si quelque chose fuit.

| Guide | Pour |
|---|---|
| [platform-security.md](platform-security.md) | Ce que le code protège, et comment le vérifier |
| [keys-and-accounts.md](keys-and-accounts.md) | Chaque compte et chaque secret : où il vit, comment le changer |
| [incident.md](incident.md) | Une fuite, un compte volé : les gestes, dans l'ordre |

## Qui protège quoi

| Menace | Protection |
|---|---|
| Un autre site affiche Binah dans un cadre et fait cliquer le visiteur | `frame-ancestors 'none'` et `X-Frame-Options: DENY`, API et site |
| Un script glissé dans une page | CSP : seuls les scripts portant le nonce de la réponse s'exécutent |
| Un autre site appelle l'API avec les cookies du visiteur | CORS limité à `FRONTEND_URL`, contrôle de l'origine (CSRF), cookies `SameSite=Lax` |
| Le vol d'un jeton par une page | Cookies `HttpOnly` ; aucun jeton dans le stockage du navigateur |
| L'écoute du réseau | HTTPS, HSTS un an, cookies `Secure` |
| Un mot de passe essayé en boucle | Limites par adresse et par email ; double vérification des admins |
| Une boutique qui devine le code de remise | 15 essais au plus par code, puis blocage |
| Une action GitHub remplacée par du code malveillant | Actions fixées à un SHA complet, vérifié par un test |
| Une dépendance vulnérable | Dependabot chaque semaine ; `pnpm audit` en avertissement dans la CI |

## Signaler une faille

Le site publie `/.well-known/security.txt`. Son contact est `SECURITY_CONTACT` (Vercel), obligatoire
en production ; une adresse d'exemple y est refusée. Le fichier est écrit à chaque mise en ligne et
expire 180 jours après : un site qu'on ne met plus à jour cesse d'annoncer un contact. Sans mise en
ligne pendant six mois, redéployez.
