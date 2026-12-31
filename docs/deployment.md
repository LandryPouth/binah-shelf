# Déployer Binah Shelf

Story 13-01. Ce guide suffit pour mettre en ligne l'API, le site et leur base, en production
comme en préview. Les comptes, les secrets et chaque déploiement en production restent au
propriétaire : le run ne prépare que la préview.

## Architecture

| Pièce | Où | Région | Offre |
|---|---|---|---|
| API (NestJS, `apps/api`) | Render, service web `binah-api` (`render.yaml`) | Frankfurt | Starter (pas de mise en veille : les webhooks WhatsApp arrivent à toute heure) |
| Site (Next.js, `apps/web`) | Vercel, racine du projet `apps/web` (`apps/web/vercel.json`) | fonctions à Frankfurt (`fra1`) | selon le trafic |
| Base PostgreSQL | Neon, projet UE (Frankfurt) | Frankfurt | « Launch » en production ; branche gratuite pour la préview |
| Photos et couvertures | Cloudinary | — | compte existant |
| Emails | Resend, domaine vérifié | — | — |
| WhatsApp | Meta Cloud API (compte WhatsApp Business) | — | — |

Le navigateur n'appelle jamais l'API directement : le site réécrit `/api/v1/*` vers `API_URL`
(cookies de session sur le domaine du site). L'API n'est donc appelée que par le site et par les
webhooks (Meta).

Node vient de `.nvmrc` (22), pnpm de `packageManager` (`package.json`, via corepack).
Le paquet `@binah/translation` est compilé avant l'API et le site : les deux builds passent par
`turbo run build --filter=…`, qui le fait.

### Le contrôle au démarrage

- **API** : `apps/api/src/common/config/env.ts` liste chaque variable. Hors développement et
  tests (un `NODE_ENV` absent compte comme production), l'API refuse de démarrer tant qu'une
  variable obligatoire manque ou est mal formée, et les nomme toutes d'un coup (jamais leur
  valeur). Les modules gardent leurs propres contrôles (colonne « Rôle » : celui qui la lit).
  Il nomme aussi les variables qui dépendent d'une autre : `DEEPL_API_KEY` quand
  `TRANSLATION_PROVIDER=deepl`, et les ensembles « tous ou aucun » (les dix modèles WhatsApp,
  la paire Google, la paire Facebook). Il refuse `PAYMENT_PROVIDER=simulated` : la production
  paie toujours par MMGate, avec `MMGATE_API_TOKEN` (story 08-01).
- **Préview** (`SENTRY_ENVIRONMENT=preview`, quel que soit `NODE_ENV`) : le même contrôle exige
  `FRONTEND_URL` et `PRODUCTION_DB_HOST`, refuse un `DATABASE_URL` sur l'hôte de production
  (direct ou `-pooler`) et refuse `BINAH_DEV_ROUTES`. Il passe avant les migrations de la préview.
- **Site** : `apps/web/lib/env.ts`. Sur Vercel, le build s'arrête si `API_URL` ou
  `EDGE_PROXY_SECRET` manque (toute préview comprise), et en production `NEXT_PUBLIC_SITE_URL`,
  `CSP_ENFORCE` ou `SECURITY_CONTACT`. Les `NEXT_PUBLIC_*` sont écrites dans le code du navigateur au build : les changer
  demande un nouveau build.
- Un test échoue quand le code lit une variable absente des listes, quand un `.env.example`
  ou ce tableau les contredit.

## Les variables

Une ligne par variable, tirée des deux listes (le rôle est celui écrit dans le code, en anglais).
« Qui » : *vous* la posez (Render, Vercel, `.env`) ; *plateforme* : Render, Vercel ou Next la posent ;
*outil/test* : scripts et tests seulement, jamais en production.

| Variable | Service | Obligatoire en production | Secret | Qui | En développement | Rôle |
|---|---|---|---|---|---|---|
| `NODE_ENV` | API + Web | oui | — | vous | development (apps/api/.env) | development, test or production. Unset counts as production everywhere in the API. |
| `PORT` | API | — | — | plateforme | 8000 | The port the API listens on (Render sets it). |
| `DATABASE_URL` | API | oui | oui | vous | none: copy apps/api/.env.example (local compose base, port 5433) | PostgreSQL connection string. On Neon, the direct one (host without -pooler): the migrations run through it and need a session lock the pooler drops. |
| `FRONTEND_URL` | API | oui | — | vous | http://localhost:3000 | Every origin of the web site, comma-separated (CORS, CSRF); the first is the one emailed links point to. |
| `TRUST_PROXY_HOPS` | API | — | — | vous | 0 (the socket address) | Proxies of the API platform appending X-Forwarded-For (Render: 1), for direct calls. |
| `LOG_FORMAT` | API | — | — | vous | pretty in development, json elsewhere | pretty or json logs. |
| `NO_COLOR` | API | — | — | outil/test | — | Turns colours off in pretty logs (the convention of no-color.org). |
| `RENDER_GIT_COMMIT` | API | — | — | plateforme | — | The deployed commit (Render sets it): Sentry's release. |
| `OPENAPI_OUT` | API | — | — | outil/test | packages/openapi-client/openapi.json | Where `generate:openapi` writes openapi.json. |
| `JWT_SECRET` | API | oui | oui | vous | none: required everywhere | HS256 secret of the access tokens, 32 bytes or more (openssl rand -base64 48). Rotating it voids the access tokens in flight (refreshed at once) and social sign-ins under way. |
| `EDGE_PROXY_SECRET` | API + Web | oui (API et Vercel) | oui | vous | unset: every visitor through the site shares one limit | Shared with the web server: proves the visitor address it names (per-visitor limits). Same value in the web. |
| `SECOND_FACTOR_KEY` | API | oui | oui | vous | a fixed test key | AES-256-GCM key of the admins' second-factor secrets, 32 bytes in base64. Losing it means resetting every admin. |
| `GOOGLE_CLIENT_ID` | API | — | — | vous | — | Google sign-in; with GOOGLE_CLIENT_SECRET, or neither (no button). |
| `GOOGLE_CLIENT_SECRET` | API | — | oui | vous | — | Google sign-in secret. |
| `FACEBOOK_APP_ID` | API | — | — | vous | — | Facebook sign-in; with FACEBOOK_APP_SECRET, or neither (no button). |
| `FACEBOOK_APP_SECRET` | API | — | oui | vous | — | Facebook sign-in secret. |
| `THROTTLE_LIMIT` | API | — | — | vous | 120 | Requests per minute and client on /v1. |
| `LOGIN_IP_LIMIT` | API | — | — | vous | 30 | Sign-ins per minute and address. |
| `ORDER_IP_LIMIT` | API | — | — | vous | the built-in limit | Orders per minute and address. |
| `RESEND_API_KEY` | API | oui | oui | vous | links printed in the API terminal | Resend key of the account emails. |
| `EMAIL_FROM` | API | oui | — | vous | Binah Shelf <onboarding@resend.dev> | Sender of the emails, on a domain verified at Resend. |
| `WHATSAPP_ACCESS_TOKEN` | API | oui | oui | vous | codes and messages printed in the API terminal | Permanent token of a Meta system user. |
| `WHATSAPP_PHONE_NUMBER_ID` | API | oui | — | vous | — | The WhatsApp Business number id. |
| `WHATSAPP_TEMPLATE_NAME` | API | oui | — | vous | — | Approved authentication template of the phone codes. |
| `WHATSAPP_TEMPLATE_REQUEST_ANSWERED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_REQUEST_FOUND` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_SHELF_PRICE_DROP` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_ORDER_ACCEPTED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_ORDER_READY` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_ORDER_HANDED_OVER` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_DISPUTE_OPENED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_DISPUTE_ANSWERED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_TEMPLATE_DISPUTE_DECIDED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all ten or none. |
| `WHATSAPP_APP_SECRET` | API | oui | oui | vous | — | Meta app secret: the signature key of the WhatsApp webhook. |
| `WHATSAPP_VERIFY_TOKEN` | API | oui | oui | vous | — | Verify token of the WhatsApp webhook, the same in the Meta app. |
| `PHONE_CODE_PEPPER` | API | oui | oui | vous | a fixed development pepper | Pepper of the phone-code hashes, 32+ characters. Rotating it voids the codes in flight. |
| `PHONE_CODE_IP_LIMIT_ISSUE` | API | — | — | outil/test | the built-in limit | Phone codes asked per minute and address (10). Honoured in development and tests only (the e2e suite raises it). |
| `PHONE_CODE_IP_LIMIT_CHECK` | API | — | — | outil/test | the built-in limit | Phone codes typed per minute and address (30). Honoured in development and tests only (the e2e suite raises it). |
| `PHONE_CODE_IP_LIMIT_CALLBACK` | API | — | — | outil/test | the built-in limit | Phone-code callbacks per minute and address (10). Honoured in development and tests only (the e2e suite raises it). |
| `WHATSAPP_WEBHOOK_FAILURE_LIMIT` | API | — | — | outil/test | the built-in limit | Failed webhook signatures per minute (60). Honoured in development and tests only (the e2e suite raises it). |
| `CLOUDINARY_CLOUD_NAME` | API | oui | — | vous | photos « unavailable » | Cloudinary cloud of the photos and covers. |
| `CLOUDINARY_API_KEY` | API | oui | — | vous | — | Cloudinary API key. |
| `CLOUDINARY_API_SECRET` | API | oui | oui | vous | — | Cloudinary API secret: signs the uploads, never leaves the API. |
| `CLOUDINARY_LISTING_PRESET` | API | oui | — | vous | — | Signed upload preset of the listing photos. |
| `CLOUDINARY_FOLDER` | API | oui | — | vous | — | Root folder of the photos and covers. |
| `HANDOVER_CODE_SECRET` | API | oui | oui | vous | a random key per process | Key of the 4-digit handover codes, 32+ characters. Rotating it changes the codes of every order waiting. |
| `ORDER_ACCEPT_HOURS` | API | — | — | vous | 2 | Hours a shop has to accept a paid order (1–48). |
| `COMMISSION_RATE_BPS` | API | — | — | vous | 1000 (10 %) | Platform commission in basis points (0–10 000). |
| `STOCK_HOLD_MINUTES` | API | — | — | vous | 15 | Minutes a stock hold lasts during a payment (1–60). |
| `CART_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `ORDER_ACCOUNT_LIMIT_MINUTE` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `ORDER_ACCOUNT_LIMIT_HOUR` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `LISTING_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `REQUEST_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `REQUEST_REPORT_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `REQUEST_SUPPORT_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `IDEA_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `REPORT_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `COVER_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `COVER_STATE_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `SECOND_FACTOR_SETUP_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `HANDOVER_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `HANDOVER_RENEW_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `DRAFT_SAVE_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `TASTES_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `VIEW_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `ISBN_LOOKUP_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `ISBN_PREFIX_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `FACTS_REPORT_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `DISPUTE_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `PAYMENT_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `PAYMENT_NUMBER_LIMIT` | API | — | — | outil/test | the built-in limit | Payment requests an hour to one paying number, whatever the account. Honoured in development and tests only (the e2e suite raises it). |
| `OPEN_LIBRARY_CONTACT` | API | oui | — | vous | contact@example.org (apps/api/.env.example) | The contact Open Library asks of identified clients (in the User-Agent); unset, no cover or fact is looked up. |
| `DEEPL_API_KEY` | API | — | oui | vous | — | DeepL key of the shops' texts translation; unset, texts show as written. |
| `TRANSLATION_PROVIDER` | API | — | — | vous | none | fake (development and tests only) or deepl. |
| `PAYMENT_PROVIDER` | API | — | — | vous | simulated (no money moves); mmgate in production | simulated (development and tests only, refused in production) or mmgate. |
| `MMGATE_API_TOKEN` | API | oui | oui | vous | unused: the simulated provider pays (set PAYMENT_PROVIDER=mmgate to use it) | X-Partner-Token of the « binah-api » MMGate user (v2 API). Read by the payment adapter only, never logged. |
| `MMGATE_BASE_URL` | API | — | — | vous | https://www.mmgate.org/mmgweb | MMGate's base, if MMGate moves it (an https URL). |
| `TRANSLATION_DAILY_CHARACTERS` | API | — | — | vous | 200000 | Billed characters a day for the app. |
| `TRANSLATION_SHOP_DAILY_CHARACTERS` | API | — | — | vous | 20000 | Billed characters a day for one shop. |
| `TRANSLATION_MONTHLY_CHARACTERS` | API | — | — | vous | 500000 | The month shown on /admin/translation. |
| `SENTRY_DSN` | API | — | — | vous | — | Sentry project of the API; unset, nothing is sent. |
| `SENTRY_ENVIRONMENT` | API | — | — | vous | NODE_ENV | Sentry's environment name (preview, production). |
| `SENTRY_RELEASE` | API | — | — | vous | RENDER_GIT_COMMIT | Sentry's release. |
| `SENTRY_TRACES_SAMPLE_RATE` | API | — | — | vous | 0 | Share of traced requests, 0 to 1. |
| `BINAH_DEV_SCRIPT_ALLOW_REMOTE_DB` | API | — | — | outil/test | — | Lets a development script reach a non-local, non-production database. |
| `SEED_ALLOW` | API | — | — | outil/test | — | Lets the seed write to a non-local database (the preview). |
| `SEED_ALLOW_PRODUCTION` | API | — | — | outil/test | — | Lets the seed run under NODE_ENV=production; never against PRODUCTION_DB_HOST. |
| `PRODUCTION_DB_HOST` | API | — | — | outil/test | — | The production database's host (direct or pooled spelling; a host, host:port or a whole connection string, anything else is refused): the seed and the development scripts refuse it whatever else is set, need it to reach any remote database, and the preview refuses to start on it. |
| `BINAH_DEV_ROUTES` | API | — | — | outil/test | off (tests open them on their own) | Set to 1 on a developer machine to open the dev pages' API routes (/v1/dev/whatsapp). Off unless set; never set on Render. |
| `NEXT_RUNTIME` | Web | — | — | plateforme | — | nodejs or edge, set by Next per runtime. |
| `VERCEL` | Web | — | — | plateforme | — | Set to 1 by Vercel: its headers name the visitor. (lu au build) |
| `VERCEL_ENV` | Web | — | — | plateforme | — | production, preview or development, set by Vercel: only production is indexed; Sentry's environment when NEXT_PUBLIC_SENTRY_ENVIRONMENT is unset. (lu au build) |
| `NEXT_PUBLIC_VERCEL_ENV` | Web | — | — | plateforme | — | VERCEL_ENV in the browser (Vercel): Sentry's environment when NEXT_PUBLIC_SENTRY_ENVIRONMENT is unset. (lu au build) |
| `VERCEL_GIT_COMMIT_SHA` | Web | — | — | plateforme | — | The deployed commit (Vercel): Sentry's release on the server and the edge. (lu au build) |
| `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` | Web | — | — | plateforme | — | The deployed commit in the browser (Vercel): Sentry's release. (lu au build) |
| `CI` | Web | — | — | outil/test | — | Set by CI: Sentry's build output and the test workers. (lu au build) |
| `API_URL` | Web | oui (Vercel) | — | vous | http://localhost:8000 | Where the API listens, read by the server and baked into the /api/v1 rewrite at build. A preview points at the preview API, never production. (lu au build) |
| `PRODUCTION_API_URL` | Web | — | — | vous | — | The production API's address, set on Vercel Preview: a preview build whose API_URL reaches it is refused. (lu au build) |
| `NEXT_PUBLIC_SITE_URL` | Web | oui (Vercel prod.) | — | vous | http://localhost:3000 | Public address of the site, without a final « / »: canonical, sitemap, hreflang. (lu au build) |
| `NEXT_PUBLIC_SENTRY_DSN` | Web | — | — | vous | — | Sentry project of the web (browser, server, edge); unset, nothing is sent. (lu au build) |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | Web | — | — | vous | NODE_ENV | Sentry's environment name; unset on Vercel: VERCEL_ENV. (lu au build) |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | Web | — | — | vous | 0 | Share of traced navigations, 0 to 1. (lu au build) |
| `SENTRY_AUTH_TOKEN` | Web | — | oui | vous | — | Uploads source maps to Sentry at build; never needed for a build. (lu au build) |
| `SENTRY_ORG` | Web | — | — | vous | — | Sentry organisation of the source maps. (lu au build) |
| `SENTRY_PROJECT` | Web | — | — | vous | — | Sentry project of the source maps (binah-web). (lu au build) |
| `SUPPORT_WHATSAPP` | Web | — | — | vous | « Contact bientôt disponible » | Support WhatsApp number on /help, international format. |
| `SUPPORT_PHONE` | Web | — | — | vous | — | Support phone number on /help. |
| `SUPPORT_HOURS` | Web | — | — | vous | — | Support hours on /help, as 8-20. |
| `CSP_ENFORCE` | Web | oui (Vercel prod.) | — | vous | non défini : report-only | true enforces the pages' Content-Security-Policy, false sends it report-only (a rollback); a production build refuses anything else. Production: true once the preview shows no violation. |
| `SECURITY_CONTACT` | Web | oui (Vercel prod.) | — | vous | formulaire de signalement du dépôt | Contact of /.well-known/security.txt: a mailto:, tel: or https: URI (security@<domain>), never a placeholder address. |

Production : chaque variable « oui » de l'API va dans le service `binah-api` de Render, chaque
variable du site dans Vercel, environnement **Production** seulement. Les secrets se génèrent au
hasard (`openssl rand -base64 48`, ou `-base64 32` pour `SECOND_FACTOR_KEY`) et sont copiés dans
le gestionnaire de mots de passe avant d'être collés. `EDGE_PROXY_SECRET` a la même valeur des
deux côtés.

## Premier déploiement

Dans cet ordre, une seule fois (le propriétaire) :

1. **Neon** : créer le projet (région Frankfurt), la base `binah`, et une branche `preview`. Noter
   l'hôte de production (`ep-….eu-central-1.aws.neon.tech`, sans `-pooler`) : c'est
   `PRODUCTION_DB_HOST` sur toute machine qui lance le seed ou un script de développement contre
   une base distante, et dans la préview Render. Le seed et ces scripts refusent toute base
   distante tant qu'il n'est pas posé.
   Pour chaque `DATABASE_URL` (production et branche `preview`), copier la chaîne **directe** de
   Neon (*Connection pooling* décoché, hôte sans `-pooler`), jamais celle par défaut : les
   migrations passent par cette URL et Prisma Migrate a besoin d'un verrou de session que le
   pooler de Neon (PgBouncer en mode transaction) ne garde pas (erreur P1002).
2. **Render** : New → Blueprint → ce dépôt. Render lit `render.yaml` et demande chaque variable
   `sync: false` des deux services (`binah-api`, `binah-api-preview`). Production : les valeurs
   de production ; préview : l'URL directe de la branche Neon `preview` (sans `-pooler`), `PRODUCTION_DB_HOST`, et rien
   de Meta ni de Resend (ses clés `SECOND_FACTOR_KEY`, `PHONE_CODE_PEPPER`,
   `HANDOVER_CODE_SECRET` et `JWT_SECRET` sont générées par Render). Les dix
   `WHATSAPP_TEMPLATE_*` ne sont pas dans `render.yaml` : tant qu'ils manquent, chaque message
   WhatsApp (hors codes) est noté « SKIPPED · NOT_CONFIGURED ». Les ajouter tous les dix à la
   main dans `binah-api` quand Meta a approuvé les modèles (étape 5), jamais une partie.
3. **Vercel** : New Project → ce dépôt, *Root Directory* `apps/web` (le reste vient de
   `vercel.json`). Variables : `API_URL` = URL Render de `binah-api` en **Production**, de
   `binah-api-preview` en **Preview** ; `EDGE_PROXY_SECRET` pareil ; `NEXT_PUBLIC_SITE_URL` en
   Production seulement ; `PRODUCTION_API_URL` = URL de `binah-api` en **Preview** seulement : le
   build d'une préview dont `API_URL` y mène s'arrête. Une préview ne pointe jamais vers l'API de production.
   Pour Sentry (DSN, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, source maps) : voir « Surveillance ».
   Deux variables de plus, en **Production** seulement (sans elles, le build de production
   s'arrête) ; ne les poser ni l'une ni l'autre en Preview :
   - `SECURITY_CONTACT` : là où une personne signale une faille de sécurité. Le site la publie à
     `https://<site>/.well-known/security.txt`, tout le monde peut la lire. Écrire
     `mailto:security@<votre domaine>`, une boîte que quelqu'un lit. Une adresse d'exemple est
     refusée.
   - `CSP_ENFORCE` : avec `true`, le navigateur bloque tout ce que les pages n'ont pas prévu ; avec
     `false`, il le signale seulement. La valeur se choisit à l'étape 6.

   Tant que `CSP_ENFORCE` n'est pas posé, le premier build de production est rouge : c'est normal
   jusqu'à l'étape 6.
4. **Origines** : `FRONTEND_URL` de chaque API = l'adresse du site qui l'appelle, en `https://` (le
   domaine de production ; l'URL Vercel de la branche `develop` pour la préview).
5. **Webhooks Meta** : URL `https://<API de production>/webhooks/whatsapp`, jeton =
   `WHATSAPP_VERIFY_TOKEN`.
6. **Contrôler la préview, puis choisir `CSP_ENFORCE`** : la préview est vide à ce stade, la
   remplir d'abord avec le seed (voir « Préview »), puis se connecter avec les comptes de
   démonstration.
   1. Vercel → le projet → *Settings* → *General* → *Vercel Toolbar* → *Pre-Production
      Deployments* : **Off**, *Save*, puis redéployer la préview. La barre d'outils de Vercel est
      refusée par la CSP : allumée, elle remplit la console de fausses alertes.
   2. Ouvrir le site de préview dans Chrome, touche F12, onglet *Console*.
   3. En français puis en anglais, ouvrir l'accueil, une recherche, la fiche d'un livre, le panier,
      la commande, la connexion, l'espace vendeur et l'admin. Regarder la console sur chaque page.
   4. Aucune ligne avec « Content Security Policy » : Vercel → *Settings* → *Environment
      Variables* → `CSP_ENFORCE` = `true`, **Production** seulement. S'il y en a une : mettre
      `false`, et envoyer la ligne à la personne qui maintient le code.

   Avant l'étape 7 : chaque sous-domaine du domaine doit répondre en HTTPS, car les navigateurs
   retiennent l'en-tête HSTS du site pendant un an (`includeSubDomains`).
7. **Premier déploiement de production** : Render → `binah-api` → *Manual Deploy* (aucun
   déploiement automatique). Le *pre-deploy* lance d'abord le contrôle des variables, puis les
   migrations, puis l'API démarre ; si une variable manque, les journaux du déploiement les nomment
   toutes et aucune migration n'est appliquée. Ensuite Vercel → *Promote to Production*.
8. **Vérifier** : `https://<API>/v1/health?deep=1` répond `ok` (API et base), `https://<site>/api/health` aussi ;
   le site s'ouvre en HTTPS.
   Puis les protections, dans un terminal (remplacer `<site>` et `<API>`) :

   ```
   curl -sI https://<site>/fr | grep -i '^content-security-policy:.*nonce-' || echo 'CSP NON APPLIQUÉE'
   curl -sI https://<site>/fr | grep -iE '^(strict-transport|x-frame|permissions-policy|x-powered)'
   curl -sI https://<API>/v1/health | grep -iE 'strict-transport|nosniff|x-powered'
   curl -s https://<site>/.well-known/security.txt
   ```

   Ce qu'il faut lire :
   - 1re commande : une ligne `content-security-policy:` avec `'nonce-…'`. La lancer deux fois : le
     code après `nonce-` doit changer. « CSP NON APPLIQUÉE » alors que `CSP_ENFORCE=true` :
     redéployer le site.
   - 2e : `strict-transport-security`, `x-frame-options: DENY` et `permissions-policy`. Jamais
     `x-powered-by`.
   - 3e : `strict-transport-security` et `x-content-type-options: nosniff`. Jamais `x-powered-by`.
   - 4e : une ligne `Contact:` avec votre adresse.

   Puis un compte admin : `pnpm --filter @binah/api run admin:grant <email>` lancé depuis une
   machine avec le `DATABASE_URL` de production (jamais un seed).

## Préview

- `binah-api-preview` suit `develop` et se redéploie à chaque commit ; le site de préview est le
  déploiement Vercel de la branche `develop`.
- Elle tourne en **mode développement** (`NODE_ENV=development`) : les codes de téléphone, liens
  d'email et messages WhatsApp s'écrivent dans les journaux Render au lieu de partir, la clé de
  double vérification de l'admin, le poivre des codes et la clé des codes de remise sont générés
  par Render (jamais les clés de développement du dépôt), les cookies sont `Secure` (site en
  HTTPS), les traductions sont factices. Elle n'a donc besoin d'aucun compte Meta ni Resend, et
  ne garde que des données de démonstration.
- Les routes de développement (`/v1/dev/whatsapp`) y restent fermées : elles ne s'ouvrent qu'avec
  `BINAH_DEV_ROUTES=1` sur une machine de développeur, jamais posé sur Render (le contrôle au
  démarrage de la préview le refuse).
- Offre gratuite : pas de *pre-deploy*, les migrations passent au démarrage, juste après le
  contrôle de la préview (qui refuse l'hôte de production) ; l'API s'endort après 15 min sans
  requête (premier appel lent).
- Seed, depuis une machine qui connaît l'hôte de production :

  ```
  DATABASE_URL=<URL directe de la branche preview> SEED_ALLOW=1 PRODUCTION_DB_HOST=<hôte de production> pnpm --filter @binah/api db:seed
  ```

  Le seed refuse l'hôte nommé par `PRODUCTION_DB_HOST` (écrit direct ou `-pooler`) quels que
  soient les autres drapeaux, toute base distante tant que `PRODUCTION_DB_HOST` n'est pas posé,
  et `NODE_ENV=production` sans `SEED_ALLOW_PRODUCTION=1`.

## Surveillance

Story 13-05. Alertes et moniteurs : `docs/ops/alerts.md` ; quoi faire : `docs/ops/runbook.md`.

| Où | Préview | Production |
|---|---|---|
| Render, API | `SENTRY_DSN` : la clé « préview » du projet `binah-api` (`SENTRY_ENVIRONMENT=preview` est dans `render.yaml`) | la clé par défaut de `binah-api` (`production` est dans `render.yaml`) |
| Vercel, site | `NEXT_PUBLIC_SENTRY_DSN` : la clé « préview » de `binah-web`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT=preview` | la clé par défaut de `binah-web`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT=production` |
| Vercel, source maps | `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT=binah-web` | pareil |

- La `release` est le SHA du commit : `RENDER_GIT_COMMIT` sur Render, les variables `VERCEL_GIT_*`
  sur Vercel (laisser *Automatically expose System Environment Variables* coché).
- Sans `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, le site prend `VERCEL_ENV` (que Vercel expose avec la
  même case). La sonde du site répond toujours 404 sur le déploiement de production.
- La préview a sa propre clé DSN dans chaque projet, avec une limite de débit (Sentry → projet →
  *Settings* → *Client Keys (DSN)* → *Configure*) : la préview et la production partagent un
  quota, et la sonde du site, publique sur la préview, n'a pas de limite de requêtes.
- Source maps : le site les envoie à Sentry au build et n'en garde aucune en ligne. L'API n'envoie
  rien : elle lit les siennes au démarrage (`--enable-source-maps`), ses piles nomment déjà les
  fichiers TypeScript. `SENTRY_AUTH_TOKEN` n'est donc pas à poser sur Render.
- Vérifier sur la préview : ouvrir `<API de préview>/v1/health/sentry-probe` et
  `<site de préview>/api/sentry-probe` (erreur voulue ; 404 ailleurs), puis lire dans Sentry
  l'environnement `preview`, la `release` et la pile.

## Une migration

1. Elle naît dans une story : `prisma migrate dev` sur une base de test privée, jamais sur la
   base de dev partagée ni sur une base distante. Son retour en arrière s'écrit à côté
   (`apps/api/prisma/rollbacks/<migration>.down.sql`).
2. PR vers `develop` : la CI la joue sur sa base de test ; à la fusion, la préview l'applique à
   son démarrage.
3. Release `develop` → `main`, puis *Manual Deploy* de `binah-api` : le *pre-deploy* contrôle
   les variables puis lance `prisma migrate deploy` avant que la nouvelle version reçoive du trafic. Si elle échoue, le
   déploiement s'arrête et l'ancienne version continue de servir.
4. Jamais `migrate dev`, `migrate reset` ni `db push` sur la production.

## Changer les conditions (nouvelle version)

Les quatre pages légales et la case portent un numéro de version (story 13-03). Un changement de
leur texte demande à tous les comptes de l'accepter de nouveau.

1. Dans la même PR : les textes (`legal.*` dans `apps/web/messages/fr.json` et `en.json`),
   `TERMS_VERSION` (le nombre suivant, jamais un numéro déjà servi) et `TERMS_DATE`
   (`packages/shared/src/terms.ts`), la copie de `TERMS_VERSION` dans
   `apps/api/src/identity/terms.ts`, puis l'empreinte de `apps/web/__tests__/legal-version.test.ts`
   (le test donne la valeur).
2. Déployer le **web d'abord, puis l'API**, à quelques minutes l'un de l'autre. Entre les deux,
   une inscription est refusée (« les conditions ont changé, rechargez la page ») : rien de faux
   n'est enregistré, et les comptes existants ne voient rien. L'API d'abord, ils verraient en plus
   l'ancien texte sans pouvoir l'accepter.
3. Une page restée ouverte pendant le changement demande à être rechargée : ce qui y était tapé
   et non envoyé est perdu. Tant qu'il n'a pas accepté, un compte ne peut ni commander, ni voir ou
   saisir un code de remise, ni ouvrir un litige : publier un changement loin des heures de remise.

Revenir en arrière après une nouvelle version : les comptes qui l'ont acceptée restent acceptés
(une version plus récente compte), et leur acceptation n'est jamais écrasée par une plus ancienne.

## Revenir en arrière

- **Code** : Render → `binah-api` → *Rollback* vers le déploiement précédent ; Vercel →
  *Instant Rollback*. Aucun build n'est refait.
- **CSP** (une page ne marche plus et la console dit « Content Security Policy ») : Vercel →
  *Settings* → *Environment Variables* → `CSP_ENFORCE` = `false` (**Production**), puis
  *Deployments* → le déploiement en ligne → `⋯` → *Redeploy*. La nouvelle valeur ne prend effet
  qu'avec ce nouveau déploiement (*Instant Rollback* garde l'ancienne). La CSP signale alors sans
  bloquer.
- **Migration** : on n'annule pas en supprimant des tables. Soit une nouvelle migration corrige
  (en avant, par une PR), soit, si la précédente version du code ne tourne pas sur le nouveau
  schéma, on applique son `.down.sql` à la main (`psql "$DATABASE_URL" -f …down.sql`) puis on
  revient au déploiement précédent. Jamais `migrate reset`.
- **Données** : Neon garde l'historique (restauration à un instant, offre « Launch ») ; la
  sauvegarde chiffrée de chaque nuit et sa restauration : [ops/backups.md](ops/backups.md).

## Changer un secret

Nouvelle valeur dans le gestionnaire de mots de passe, puis dans Render (ou Vercel), puis
redéployer. Ce que chaque changement casse :

| Secret | Ce qui casse |
|---|---|
| **JWT_SECRET** | les jetons d'accès en cours (chaque appareil en reprend un au rafraîchissement suivant, sans se reconnecter) et les connexions Google ou Facebook commencées à ce moment-là |
| **EDGE_PROXY_SECRET** | à changer des deux côtés en même temps ; entre les deux, tous les visiteurs partagent une limite de requêtes |
| **SECOND_FACTOR_KEY** | toutes les doubles vérifications admin : chaque admin est à réinitialiser (`admin:reset-second-factor`) |
| **HANDOVER_CODE_SECRET** | les codes de remise des commandes en attente changent (story 09-01) : à faire quand aucune commande n'attend sa remise |
| **PHONE_CODE_PEPPER** | les codes de téléphone envoyés et pas encore tapés ne marchent plus |
| **WHATSAPP_APP_SECRET**, **WHATSAPP_VERIFY_TOKEN** | à changer aussi dans l'app Meta, sinon les webhooks sont refusés |
| **RESEND_API_KEY**, **CLOUDINARY_API_SECRET**, **WHATSAPP_ACCESS_TOKEN**, **DEEPL_API_KEY** | rien, si l'ancienne clé est révoquée après le redéploiement |
| **DATABASE_URL** | changer le mot de passe dans Neon, puis la variable, puis redéployer ; les connexions ouvertes tombent |
