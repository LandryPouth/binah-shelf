# Ce qui protège la plateforme

## En-têtes

**API** (`apps/api/src/app.setup.ts`), sur chaque réponse, erreurs comprises : HSTS un an
(sous-domaines en production), `nosniff`, une CSP qui n'autorise rien (`default-src 'none'`,
`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `Referrer-Policy:
strict-origin-when-cross-origin`, pas de `X-Powered-By`.

**Site** (`apps/web/lib/security-headers.ts`) : les mêmes en-têtes fixes, plus `Permissions-Policy`
(caméra permise au site lui-même, jamais à un tiers ; ni micro ni position). La caméra est permise sur
toutes les pages : le navigateur garde l'en-tête de la première page ouverte, et un vendeur entré par
l'accueil arrive au studio sans recharger. Le navigateur demande toujours son accord à la personne.

Une réponse sans page (les fichiers de Next et de `public/`, `robots.txt`, `security.txt`, `/api/`,
`/webhooks/`) porte une CSP minimale : `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`.
Toute autre adresse est une page avec sa propre CSP, même avec un point. Un nouveau fichier servi par
son nom s'ajoute à la liste de `proxy.ts` et de `security-headers.ts` (un test le réclame pour
`public/`). En mode report-only, les pages n'ont que la CSP qui signale : `X-Frame-Options: DENY`
interdit toujours de les encadrer.

**CSP des pages** (`apps/web/proxy.ts`), avec un nonce neuf à chaque requête :

| Directive | Autorisé |
|---|---|
| Scripts | ceux qui portent le nonce, et ce qu'ils chargent ; jamais `unsafe-inline` ni `unsafe-eval` |
| Styles | le site, et les styles en ligne (React en écrit dans le HTML ; un style n'exécute rien) |
| Images | le site, Cloudinary, les aperçus locaux (`blob:`, `data:`) |
| Appels | le site, l'envoi de photos à Cloudinary, Sentry quand son DSN est posé |

Trois modes :

- **développement** : aucune CSP (les outils de Next en ont besoin) ;
- **préview** : `Content-Security-Policy-Report-Only`, les violations s'affichent dans la console ;
- **production** : appliquée avec `CSP_ENFORCE=true`. La mise en ligne refuse une variable absente ou
  mal écrite (`True`, `1`). Remettre `false` et redéployer revient au mode précédent sans changer le code.

Sur la préview, éteindre la barre d'outils de Vercel avant de lire la console (*Settings* → *General*
→ *Vercel Toolbar* → *Pre-Production Deployments* : **Off**) : la CSP la refuse, et ses violations ne
disent rien du site.

Un nouveau service appelé par le navigateur s'ajoute dans `contentSecurityPolicy()`, avec son test.
`pnpm --filter @binah/e2e-tests test:e2e:csp` ouvre les pages du site compilé, CSP appliquée, en
390 et 1440 px, en français et en anglais ; il tourne aussi chaque nuit dans la CI.

## CORS et CSRF

L'API n'accepte que les origines de `FRONTEND_URL`, lues comme un navigateur les écrit (casse, port
par défaut, chemin ignorés) puis comparées exactement ; en production et en préview, en `https`
seulement. Une requête qui modifie
quelque chose depuis une autre origine est refusée. Le webhook WhatsApp n'a pas d'origine : il est
prouvé par sa signature.

## Sessions

| Cookie | Durée | Portée |
|---|---|---|
| `access_token` | 15 min | tout le site |
| `refresh_token` | 30 jours | `/api/v1/auth` seulement |
| `signed_in` | 30 jours | tout le site ; ne contient aucun secret |

Tous `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS, sans domaine. Une session révoquée en base
est refusée dès la requête suivante. Le stockage du navigateur ne garde que des préférences ; un
test tient la liste des fichiers qui l'utilisent.

## Limites de débit

Par adresse, sauf mention contraire :

| Action | Limite |
|---|---|
| Toute l'API | 120 par minute |
| Connexion | 30 par minute, et 5 échecs par minute pour une adresse et un email |
| Commande | 20 par minute ; par compte, 5 par minute et 20 par heure |
| Annonces, par compte | 30 par minute |
| Signalements, par compte | 10 par jour |

La liste complète par compte est dans `apps/api/src/common/throttler/per-user-limits.ts`. Les
compteurs vivent en mémoire : ils supposent **une seule instance** de l'API et repartent de zéro à
chaque redémarrage. `EDGE_PROXY_SECRET` doit être le même des deux côtés, sinon tous les visiteurs
partagent une limite.

## Coordonnées dans les textes

Un texte publié par un vendeur ne peut contenir ni téléphone, ni email, ni lien, ni HTML
(`apps/api/src/common/text-guard`). L'API décide ; le site prévient pendant la saisie. Le nom d'une
boutique est contrôlé pour les téléphones et les emails.

## Code de remise

Quatre chiffres, calculés à partir de `HANDOVER_CODE_SECRET` et montrés à l'acheteur seul. Cinq codes
faux en 15 minutes verrouillent la remise ; 15 codes faux, ou trois verrous, bloquent le code
jusqu'à ce que l'acheteur en demande un autre (trois fois au plus par commande).

## Photos

Le navigateur envoie la photo à Cloudinary avec un ticket signé par l'API, qui choisit le nom et le
dossier. L'API vérifie ensuite la signature de la réponse, puis relit chez Cloudinary la taille, le
format et le dossier. Le secret Cloudinary ne quitte jamais l'API.

## Routes admin

Pour toute personne qui n'est pas admin, elles répondent 404. Un admin doit en plus avoir saisi
son code de double vérification, valable 12 heures sur sa session. Cinq codes faux en 15 minutes
bloquent le compte 15 minutes ; le troisième blocage en 24 heures dure 24 heures.

## Vérifier en ligne

```
curl -sI https://<site>/fr | grep -i '^content-security-policy:.*nonce-' || echo 'CSP NON APPLIQUÉE'
curl -sI https://<site>/fr | grep -iE '^(strict-transport|x-frame|permissions-policy|x-powered)'
curl -sI https://<API>/v1/health | grep -iE 'strict-transport|nosniff|x-powered'
curl -s https://<site>/.well-known/security.txt
```

La première ligne doit montrer la CSP. « CSP NON APPLIQUÉE » veut dire que le site n'envoie que
`content-security-policy-report-only`, qui ne bloque rien : vérifiez `CSP_ENFORCE`. `x-powered-by`
ne doit jamais apparaître.
