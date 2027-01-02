# Déployer Binah Shelf

Story 13-01. Ce guide suffit pour mettre en ligne l'API, le site et leur base, en production
comme en préview. Les comptes, les secrets et chaque déploiement en production restent au
propriétaire : le run ne prépare que la préview.

## Architecture

| Pièce | Où | Région | Offre |
|---|---|---|---|
| API (NestJS, `apps/api`) | Render, service web `binah-api` (`render.yaml`) | Frankfurt | payante, jamais en veille (les webhooks WhatsApp arrivent à toute heure). **À choisir avant le premier déploiement** : voir « Mémoire de l'API » |
| Site (Next.js, `apps/web`) | Vercel, racine du projet `apps/web` (`apps/web/vercel.json`) | fonctions à Frankfurt (`fra1`) | selon le trafic |
| Base PostgreSQL | Neon, projet UE (Frankfurt) | Frankfurt | « Launch » en production ; branche gratuite pour la préview |
| Photos et couvertures | Cloudinary | — | compte existant |
| Emails | Resend, domaine vérifié | — | — |
| WhatsApp | Meta Cloud API (compte WhatsApp Business) | — | — |

Le navigateur n'appelle jamais l'API directement : le site réécrit `/api/v1/*` vers `API_URL`
(cookies de session sur le domaine du site). L'API n'est donc appelée que par le site et par les
webhooks (Meta).

### Mémoire de l'API : l'offre Render à choisir

Les mots de passe sont hachés avec scrypt `logN` 17 (la valeur par défaut de
`@nestjs/authentication`, le code ne la change pas) : environ 128 Mio par hachage, et jusqu'à
quatre à la fois, soit environ 512 Mio en plus de l'application (story 02-01). `render.yaml` dit
encore `plan: starter` (`0.5c-512mb`, 512 Mo, 7 $ par mois) : quelques connexions simultanées
suffiraient à faire tomber l'API, faute de mémoire. Deux choix, avant de créer le Blueprint ; la
dépense est la décision du propriétaire :

- **Recommandé : une offre d'au moins 1 Go.** La première chez Render est `1c-2g` (ancien nom
  `standard`, 2 Go, 25 $ par mois) : remplacer `plan: starter` par `plan: standard` pour
  `binah-api` dans `render.yaml`, par une PR. Le coût du hachage reste celui d'aujourd'hui.
- Rester à 512 Mo : passer d'abord à `logN` 16 dans le code (`password: { logN: 16 }` dans les
  options d'`AuthenticationModule.forRootAsync`, `apps/api/src/identity/identity.module.ts`),
  par une PR. Deux fois moins de mémoire (environ 256 Mio pour quatre), mais un mot de passe volé
  coûte aussi deux fois moins à deviner, et la marge reste mince.

Noms, mémoire et prix lus le 30/12/2026 sur render.com (*Pricing*, *Updates to Render Compute
Plans*) : les revérifier avant de payer.

Node vient de `.nvmrc` (22), pnpm de `packageManager` (`package.json`, via corepack).
Le paquet `@binah/translation` est compilé avant l'API et le site : les deux builds passent par
`turbo run build --filter=…`, qui le fait.

### Le contrôle au démarrage

- **API** : `apps/api/src/common/config/env.ts` liste chaque variable. Hors développement et
  tests (un `NODE_ENV` absent compte comme production), l'API refuse de démarrer tant qu'une
  variable obligatoire manque ou est mal formée, et les nomme toutes d'un coup (jamais leur
  valeur). Les modules gardent leurs propres contrôles (colonne « Rôle » : celui qui la lit).
  Il nomme aussi les variables qui dépendent d'une autre : `DEEPL_API_KEY` quand
  `TRANSLATION_PROVIDER=deepl`, et les ensembles « tous ou aucun » (les quatorze modèles WhatsApp,
  la paire Google, la paire Facebook). Il refuse `PAYMENT_PROVIDER=simulated` : la production
  paie toujours par MMGate, avec `MMGATE_API_TOKEN` (story 08-01), et lit les titulaires avec
  `MMGATE_V1_USER` / `MMGATE_V1_PASSWORD` (story 08-05).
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
| `WHATSAPP_TEMPLATE_REQUEST_ANSWERED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_REQUEST_FOUND` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_SHELF_PRICE_DROP` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_ORDER_ACCEPTED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_ORDER_READY` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_ORDER_HANDED_OVER` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_DISPUTE_OPENED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_DISPUTE_ANSWERED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_DISPUTE_DECIDED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_PAYOUT_SENT` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_PAYOUT_NUMBER_REFUSED` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
| `WHATSAPP_TEMPLATE_REFUND_SENT` | API | — | — | vous | messages printed in the API terminal | Approved Meta template of a WhatsApp message: all fourteen or none. |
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
| `ESCROW_RELEASE_HOURS` | API | — | — | vous | 24 | Hours after the handover before the money held is released (24–720). Below 24 the API does not start: a dispute would find its money gone. |
| `ESCROW_RELEASE_ENABLED` | API | — | — | vous | true | `false` stops the releases (the money stays held) until set back and restarted. |
| `COMMISSION_RATE_BPS` | API | — | — | vous | 1000 (10 %) | Our commission on the books, in basis points (0–3 000, steps of 50): part of the « Frais de service ». The default while no rates are saved in the guichet (`/admin/settings`). |
| `PROVIDER_FEE_BPS` | API | — | — | vous | 0 (until the real fees are read) | MMGate's fee on the books, in basis points (0–1 500, steps of 10): added to the commission in the « Frais de service ». The default while no rates are saved in the guichet. |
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
| `PAYOUT_NUMBER_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `PAYOUT_CANCEL_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite lowers it). |
| `RATING_ACCOUNT_LIMIT` | API | — | — | outil/test | the built-in limit | A per-account limit. Honoured in development and tests only (the e2e suite raises it). |
| `PAYMENT_NUMBER_LIMIT` | API | — | — | outil/test | the built-in limit | Payment requests an hour to one paying number, whatever the account. Honoured in development and tests only (the e2e suite raises it). |
| `OPEN_LIBRARY_CONTACT` | API | oui | — | vous | contact@example.org (apps/api/.env.example) | The contact Open Library asks of identified clients (in the User-Agent); unset, no cover or fact is looked up. |
| `DEEPL_API_KEY` | API | — | oui | vous | — | DeepL key of the shops' texts translation; unset, texts show as written. |
| `TRANSLATION_PROVIDER` | API | — | — | vous | none | fake (development and tests only) or deepl. |
| `PAYMENT_PROVIDER` | API | — | — | vous | simulated (no money moves); mmgate in production | simulated (development and tests only, refused in production) or mmgate. |
| `MMGATE_API_TOKEN` | API | oui | oui | vous | unused: the simulated provider pays (set PAYMENT_PROVIDER=mmgate to use it) | X-Partner-Token of the « binah-api » MMGate user (v2 API). Read by the payment adapter only, never logged. |
| `MMGATE_V1_USER` | API | oui | oui | vous | unused: the simulated provider names the holder | v1 user of « binah-api » (never the owner’s login): reads a payout number’s holder name (story 08-05). |
| `MMGATE_V1_PASSWORD` | API | oui | oui | vous | unused: the simulated provider names the holder | Its v1 password: MMGate wants it inside the URL, so it is never logged, traced nor reported. |
| `MMGATE_BASE_URL` | API | — | — | vous | https://www.mmgate.org/mmgweb | MMGate's base, if MMGate moves it (an https URL). |
| `MONEY_OUT` | API | — | — | vous | on with the simulated provider in development and tests, off in every other case | on or off: whether payouts and refunds may leave. on in production needs SENTRY_DSN. |
| `MONEY_OUT_DAILY_MAX_XAF` | API | — | — | vous | 1000000 | Francs that may leave in 24 h, all kinds together; above, everything stops. 1000000 at most, else the API does not start. |
| `RECONCILIATION_FEE_MAX_BPS` | API | — | — | vous | 300 | The most MMGate takes of an operation, in basis points (0 to 1000, else the API does not start): below that, a balance short of the ledger reads as fees not recorded. 3 % is unconfirmed: set it from the real-money test. |
| `PAYOUT_BATCH_ENABLED` | API | — | — | vous | true | true or false: false queues no new 10:00 payout (story 08-06); what is already queued still leaves. |
| `REFUND_TO_ORANGE` | API | — | — | vous | off | on or off: whether a refund to an Orange number leaves by itself (story 08-07). off: it waits for the owner, until MMGate says another SIM may pay an Orange code. |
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

### Avant de commencer

- **Publier `develop` vers `main`** par une PR. Render (`binah-api`) et Vercel mettent `main` en
  production, et au 30/12/2026 `main` ne contient encore que le commit initial : ni `render.yaml`,
  ni l'application.
- **Identité de l'éditeur** : remplir `name`, `address`, `publicationDirector` et `contact` dans
  `apps/web/lib/publisher.ts`, par une PR, avant cette publication. Tant qu'un champ manque, le
  build de **production** de Vercel s'arrête en le nommant.
- **Paiement** : voir « Paiement (epic 08) » avant de viser la production.

Dans cet ordre, une seule fois (le propriétaire) :

1. **Neon** : créer le projet (région Frankfurt) en **PostgreSQL 16**, la version du dépôt
   (`compose.yaml`, CI), et non la 18 proposée par défaut ; la version ne se change plus ensuite, et
   les sauvegardes la demandent (`PG_MAJOR=16`, [ops/backups.md](ops/backups.md)). Puis la base
   `binah` et une branche `preview`. Noter
   l'hôte de production (`ep-….eu-central-1.aws.neon.tech`, sans `-pooler`) : c'est
   `PRODUCTION_DB_HOST` sur toute machine qui lance le seed ou un script de développement contre
   une base distante, et dans la préview Render. Le seed et ces scripts refusent toute base
   distante tant qu'il n'est pas posé.
   Pour chaque `DATABASE_URL` (production et branche `preview`), copier la chaîne **directe** de
   Neon (*Connection pooling* décoché, hôte sans `-pooler`), jamais celle par défaut : les
   migrations passent par cette URL et Prisma Migrate a besoin d'un verrou de session que le
   pooler de Neon (PgBouncer en mode transaction) ne garde pas (erreur P1002).
2. **Render** : New → Blueprint → ce dépôt. Render lit `render.yaml` et crée les deux services
   d'un coup : même pour la seule préview, il demande les valeurs de production, et une carte de
   paiement pour l'offre de `binah-api` (la choisir avant : « Mémoire de l'API »). Il peut lancer un premier déploiement dès la
   création (à vérifier) ; un échec faute de variables n'abîme rien. Il demande chaque variable
   `sync: false` des deux services (`binah-api`, `binah-api-preview`). Production : les valeurs
   de production ; préview : l'URL directe de la branche Neon `preview` (sans `-pooler`), `PRODUCTION_DB_HOST`, et rien
   de Meta ni de Resend (ses clés `SECOND_FACTOR_KEY`, `PHONE_CODE_PEPPER`,
   `HANDOVER_CODE_SECRET` et `JWT_SECRET` sont générées par Render). Les dix
   `WHATSAPP_TEMPLATE_*` ne sont pas dans `render.yaml` : tant qu'ils manquent, chaque message
   WhatsApp (hors codes) est noté « SKIPPED · NOT_CONFIGURED ». Les ajouter tous les dix à la
   main dans `binah-api` quand Meta a approuvé les modèles (étape 7), jamais une partie.

   **Préview seule, sans carte** (ce qui a été fait le 01/01/2027) : un workspace Render séparé, à
   l'offre gratuite « Hobby », sans carte de paiement, et le service `binah-api-preview` créé par
   l'API de Render (`POST /v1/services`) avec les réglages de `render.yaml` (branche `develop`,
   commandes, `/v1/health`, variables). Sans Blueprint, personne ne génère les clés : les générer à
   la main, au format exact. `SECOND_FACTOR_KEY` = 32 octets en **base64**
   (`openssl rand -base64 32` ; en hexadécimal, l'API refuse de démarrer) ; `JWT_SECRET`,
   `PHONE_CODE_PEPPER` et `HANDOVER_CODE_SECRET` = `openssl rand -base64 48`.
3. **Vercel** : New Project → ce dépôt, *Root Directory* `apps/web` (le reste vient de
   `vercel.json`). **L'import déploie aussitôt, et ce premier déploiement est toujours en
   production**, même s'il échoue (documentation Vercel, *Environments*) : publier `develop` vers
   `main` avant, et ne brancher aucun domaine maintenant. Avec le CLI (`vercel deploy`), c'est
   pareil : le tout premier déploiement d'un projet part en production. Pour la préview seule,
   l'annuler aussitôt ; le suivant est une préview. Sans ses variables, le build échoue ;
   c'est normal. Puis deux réglages du projet, avant toute nouvelle fusion dans `main` :
   - *Settings* → *Environments* → *Production* → *Branch Tracking* : la branche est `main`
     (Vercel la choisit à l'import si elle existe) ;
   - au même endroit, couper **Auto-assign Custom Production Domains**. Sinon chaque fusion dans
     `main` met le site en production toute seule, peut-être avant l'API et ses migrations. Coupé,
     Vercel construit le déploiement et attend *Promote*. Ce réglage retient le **domaine
     personnalisé** seulement : l'adresse `<projet>.vercel.app` suit le dernier build de `main`.

   Variables : `API_URL` = URL Render de `binah-api` en **Production**, de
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
     `false`, il le signale seulement. La valeur se choisit à l'étape 5.

   Tant que `CSP_ENFORCE` n'est pas posé, le premier build de production est rouge : c'est normal
   jusqu'à l'étape 5.
4. **Origines** : `FRONTEND_URL` de chaque API = l'adresse du site qui l'appelle, en `https://` (le
   domaine de production ; pour la préview, une adresse courte : Vercel → *Settings* → *Domains* →
   ajouter `<nom>.vercel.app` et le lier à la branche `develop` (*Git Branch*), puis la mettre en
   **première** origine de `FRONTEND_URL`, celle des liens envoyés et des retours Google et
   Facebook). Le site a besoin
   de l'adresse de l'API (`API_URL`) et l'API de celle du site : créer d'abord le service Render
   (son adresse existe même si son premier démarrage échoue), puis le projet Vercel, puis poser
   `FRONTEND_URL`. Jusque-là l'API refuse de démarrer, c'est normal. Ensuite :
   - **préview** : redéployer `binah-api-preview` ;
   - **production** : enregistrer la variable sans déployer ; le premier déploiement de l'API est
     l'étape 6.
5. **Contrôler la préview, puis choisir `CSP_ENFORCE`** : la préview est vide à ce stade, la
   remplir d'abord avec le seed (voir « Préview »), qui ne crée aucun compte : ouvrir les
   siens sur le site (codes et liens dans les journaux Render), puis les passer vendeur ou admin
   (`seller:grant`, `admin:grant`, avec le `DATABASE_URL` de la préview).
   1. Vercel → le projet → *Settings* → *General* → *Vercel Toolbar* → *Pre-Production
      Deployments* : **Off**, *Save*, puis redéployer la préview. La barre d'outils de Vercel est
      refusée par la CSP : allumée, elle remplit la console de fausses alertes.
      Même effet avec la variable `VERCEL_PREVIEW_FEEDBACK_ENABLED` = `0`, **Preview** seulement,
      depuis un terminal (posée ainsi le 01/01/2027).
   2. Ouvrir le site de préview dans Chrome, touche F12, onglet *Console*.
   3. En français puis en anglais, ouvrir l'accueil, une recherche, la fiche d'un livre, le panier,
      la commande, la connexion, l'espace vendeur et l'admin. Regarder la console sur chaque page.
   4. Aucune ligne avec « Content Security Policy » : Vercel → *Settings* → *Environment
      Variables* → `CSP_ENFORCE` = `true`, **Production** seulement. S'il y en a une : mettre
      `false`, et envoyer la ligne à la personne qui maintient le code.

   Avant l'étape 9 : chaque sous-domaine du domaine doit répondre en HTTPS, car les navigateurs
   retiennent l'en-tête HSTS du site pendant un an (`includeSubDomains`).
6. **Premier déploiement de l'API** : Render → `binah-api` → *Manual Deploy* (aucun
   déploiement automatique). Le *pre-deploy* lance d'abord le contrôle des variables, puis les
   migrations, puis l'API démarre ; si une variable manque, les journaux du déploiement les nomment
   toutes et aucune migration n'est appliquée. N'ouvrir encore aucun compte.
7. **Webhook Meta, sur l'API de production** (l'API doit tourner : Meta appelle l'adresse au moment
   où on l'enregistre). Dans l'app Meta, produit WhatsApp, configuration du webhook :
   - adresse de rappel `https://<API de production>/webhooks/whatsapp` (sans `/v1`), jeton de
     vérification = la valeur de `WHATSAPP_VERIFY_TOKEN` sur `binah-api` ; enregistrer : Meta doit
     l'accepter (refus : jeton différent, ou API arrêtée) ;
   - s'abonner au champ **`messages`** : sans lui, ni statut des messages ni réponse « STOP »
     n'arrive.

   La préview n'a pas de webhook : sans variable WhatsApp, la route y répond 404.
8. **Sauvegardes, avant le domaine et avant tout compte** : mettre en place
   [ops/backups.md](ops/backups.md) avec les valeurs de production (`BACKUP_DEPLOYED_REF=main`),
   puis *Actions → Backup → Run workflow* : le journal finit par `backup: uploaded …`. La
   vérification mensuelle (*Backup restore test*) échoue tant que `User`, `Order` ou `Listing` est
   vide, c'est voulu : la relancer après la première commande. Le lendemain, vérifier le passage
   programmé.
9. **Domaine** (acheté avant l'étape 3, son adresse est dans `FRONTEND_URL` et
   `NEXT_PUBLIC_SITE_URL`) :
   - Vercel → le projet → *Settings* → *Domains* → ajouter le domaine, puis poser chez le
     bureau d'enregistrement les enregistrements DNS que Vercel affiche ;
   - Resend → *Domains* → ajouter le domaine de `EMAIL_FROM`, poser ses enregistrements DNS (DKIM,
     SPF) puis lancer la vérification : sans elle, les emails de confirmation ne partent pas.
10. **Site** : quand l'API répond, Vercel → *Deployments* → le build de `main` → `⋯` → *Promote*
    (un build fait avant que les variables soient posées se refait d'abord : *Redeploy*).
11. **Vérifier** : `https://<API>/v1/health?deep=1` répond `ok` (API et base), `https://<site>/api/health` aussi ;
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

   Puis un compte admin : créer son compte sur le site et confirmer l'email, puis donner le rôle
   depuis une machine à jour. Sans `DATABASE_URL` exporté, la commande prend celui de
   `apps/api/.env`, c'est-à-dire la base locale : exporter d'abord la chaîne **directe de
   production** (lue sans écho) :

   ```
   read -rsp 'URL directe de la base de production : ' DATABASE_URL; echo
   export DATABASE_URL
   pnpm --filter @binah/api run admin:grant <email>
   unset DATABASE_URL
   ```

   Jamais un seed. Ouvrir `/admin` aussitôt pour enrôler le second facteur (le premier enrôlement
   fait confiance à qui l'ouvre le premier).
12. **Surveillance** : créer les alertes Sentry et les moniteurs UptimeRobot de
    [ops/alerts.md](ops/alerts.md).

## Préview

- `binah-api-preview` suit `develop` et se redéploie à chaque commit ; le site de préview est le
  déploiement Vercel de la branche `develop`.
- Elle tourne en **mode développement** (`NODE_ENV=development`) : les codes de téléphone, liens
  d'email et messages WhatsApp s'écrivent dans les journaux Render au lieu de partir, la clé de
  double vérification de l'admin, le poivre des codes et la clé des codes de remise sont générés
  par Render (jamais les clés de développement du dépôt), les cookies sont `Secure` (site en
  HTTPS), les traductions sont factices. Elle n'a donc besoin d'aucun compte Meta ni Resend, et
  ne garde que des données de démonstration.
- **Jamais `seed:demo` ni ses comptes** sur un site public, préview ou production : le secret du
  second facteur et les codes de secours de son admin se calculent depuis ce dépôt public. Le
  script accepte pourtant une base distante avec `SEED_ALLOW=1`.
- **Jamais de copie des données de production** dans la préview, qui tourne en mode
  développement : une branche Neon copie sa base mère, ne pas recréer `preview` depuis la
  production une fois qu'elle a des données.
- Ne poser ni `RESEND_API_KEY` ni variable WhatsApp sur la préview : rien ne les refuse, et des
  messages partiraient vraiment.
- Elle n'a que `CLOUDINARY_CLOUD_NAME` : l'envoi de photos y répond « indisponible ».
- Vercel protège les adresses de préview par sa connexion (*Deployment Protection*, réglage par
  défaut d'un nouveau projet) : un testeur extérieur, les parcours automatiques et les moniteurs
  n'y accèdent pas sans un contournement (*Protection Bypass for Automation*) ou sans couper la
  protection. Décision du propriétaire (01/01/2027) : la protection est coupée, l'adresse de la
  préview est ouverte aux amis qui ont le lien, sans indexation (hors production, `robots.txt`
  interdit tout).
- Les routes de développement (`/v1/dev/whatsapp`) y restent fermées : elles ne s'ouvrent qu'avec
  `BINAH_DEV_ROUTES=1` sur une machine de développeur, jamais posé sur Render (le contrôle au
  démarrage de la préview le refuse).
- Offre gratuite : pas de *pre-deploy*, les migrations passent au démarrage, juste après le
  contrôle de la préview (qui refuse l'hôte de production) ; l'API s'endort après 15 min sans
  requête (premier appel lent), et ses tâches planifiées (expiration des commandes, rappels) ne
  tournent alors pas.
- Seed, depuis une machine qui connaît l'hôte de production :

  ```
  DATABASE_URL=<URL directe de la branche preview> SEED_ALLOW=1 PRODUCTION_DB_HOST=<hôte de production> pnpm --filter @binah/api db:seed
  ```

  Les migrations passent au démarrage de l'API sur Render. Lancées à la main depuis une machine à
  la connexion lente (`pnpm --filter @binah/api exec prisma migrate deploy`), elles peuvent
  s'arrêter en route : relancer la commande, les migrations déjà appliquées sont notées et ne sont
  pas rejouées. Le seed vient après.

  Le seed refuse l'hôte nommé par `PRODUCTION_DB_HOST` (écrit direct ou `-pooler`) quels que
  soient les autres drapeaux, toute base distante tant que `PRODUCTION_DB_HOST` n'est pas posé,
  et `NODE_ENV=production` sans `SEED_ALLOW_PRODUCTION=1`.

### Connexion Google et Facebook sur la préview

- Adresse de redirection à déclarer chez chaque fournisseur :
  `https://<site>/api/v1/auth/social/<provider>/callback`, avec `<provider>` = `google` ou
  `facebook`, et `<site>` = la première origine de `FRONTEND_URL`.
- Les deux applications restent en mode test : seuls les comptes déclarés testeurs peuvent se
  connecter.

### Les parcours automatiques contre la préview

`test:e2e:preview` (story 13-07) lance les parcours de `packages/e2e-tests` contre la préview, sans
démarrer de serveur, sans migrer ni seeder sa base. Il écrit des comptes, des commandes (payées par
le script de développement, aucun argent) et une demande de boutique : il refuse avant toute
écriture une base qui n'est pas dans `E2E_DB_HOSTS`, la base de `PRODUCTION_DB_HOST` (directe ou
`-pooler`), une chaîne avec le paramètre `options`, une adresse qui n'est pas en `https` ou qui est
celle de la production (`https://binah-api.onrender.com`, et celles que `PRODUCTION_WEB_URL` et
`PRODUCTION_API_URL` nomment quand elles sont posées : nommer le site de production dès qu'il
existe), et une API ou un site qui redirigent ou ne lisent pas cette base.

```
read -rsp 'URL directe de la branche preview : ' DATABASE_URL; echo; export DATABASE_URL
export E2E_WEB_URL=https://<site> E2E_API_URL=https://<API de préview>
export E2E_DB_HOSTS=<hôte de la branche preview> PRODUCTION_DB_HOST=<hôte de production>
pnpm --filter @binah/e2e-tests test:e2e:preview
unset DATABASE_URL
```

Après les parcours, réussis ou non, la boutique et le stock du seed reprennent leur état, la
boutique de démonstration approuvée est supprimée, les commandes non payées expirent, et les comptes
du run (`e2e.…@binah.local`) perdent mot de passe, sessions, rôle et second facteur ; les comptes,
les commandes et le journal de l'admin restent. Pour regarder à la main les pages connectées :
ajouter `E2E_KEEP_ACCOUNTS=1` (cookies dans `packages/e2e-tests/.auth/`), puis
`pnpm --filter @binah/e2e-tests test:e2e:preview:cleanup`.

**Après un arrêt brutal** (`kill -9`, terminal fermé, machine éteinte), le ménage n'a pas eu lieu :
lancer `test:e2e:preview:cleanup`, avec les mêmes variables et la même `DATABASE_URL`, **avant de
supprimer le worktree**. L'état à remettre est noté dans
`packages/e2e-tests/.auth/remote-snapshot.json`, ignoré par git : il disparaît avec le dossier. Ce
fichier nomme sa base (point d'accès et nom) ; le ménage refuse d'écrire dans une autre.

**Faire le ménage le jour même** : il remet la boutique et le stock du seed tels qu'ils étaient avant
les parcours. Une vente ou un propriétaire ajoutés entre-temps sur cette boutique seraient perdus.

**Une branche Neon copiée d'une autre** porte les mêmes annonces : le contrôle avant écriture ne les
distingue pas. Vérifier que l'API de préview et `DATABASE_URL` visent la même branche ; sinon des
comptes `e2e.` sans usage resteraient dans la base de l'API.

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
- Réglé chez Sentry le 01/01/2027 : « Prevent Storing of IP Addresses » activé sur `binah-api` et
  `binah-web`. La limite de débit de la clé DSN a été demandée par l'API de Sentry et ignorée (elle
  reste vide), sans doute absente de l'offre gratuite : à poser quand l'offre le permet.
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
3. **Point de retour, si la migration supprime ou réécrit des données** (lire son SQL) : avant
   le déploiement, *Actions → Backup → Run workflow* et attendre `backup: uploaded …`. Noter
   l'heure : l'historique de Neon permet aussi d'y revenir, sur la durée de l'offre
   ([ops/backups.md](ops/backups.md), « L'historique du fournisseur »).
4. Release `develop` → `main`, puis *Manual Deploy* de `binah-api` : le *pre-deploy* contrôle
   les variables puis lance `prisma migrate deploy` avant que la nouvelle version reçoive du trafic. Si elle échoue, le
   déploiement s'arrête et l'ancienne version continue de servir.
5. Jamais `migrate dev`, `migrate reset` ni `db push` sur la production.

### Si une migration échoue

Prisma la note comme échouée et refuse ensuite toute migration (erreur `P3009`) : les
déploiements suivants s'arrêtent, et la préview, qui migre au démarrage, ne démarre plus. Lire
l'erreur dans les journaux et regarder ce qui a été appliqué dans la base, corriger, puis le dire
à Prisma (en production : sur l'accord du propriétaire) :

```
pnpm --filter @binah/api exec prisma migrate resolve --rolled-back <migration>   # rien n'en reste dans la base : elle sera rejouée
pnpm --filter @binah/api exec prisma migrate resolve --applied <migration>       # elle a été finie à la main
```

`DATABASE_URL` doit être exporté dans le terminal (lu sans écho), sinon Prisma prend celui du
`.env`. Puis redéployer.

## Publier une nouvelle version

1. PR `develop` → `main`, fusionnée par le propriétaire.
2. **L'API d'abord** : *Manual Deploy* de `binah-api`, attendre qu'elle réponde.
3. **Puis le site** : *Promote* du build Vercel de `main`.

L'ancien site parle un moment à la nouvelle API : elle doit l'accepter. Seule exception, un
changement des conditions : le web d'abord (voir ci-dessous).

## Paiement (epic 08)

Dès que l'epic 08 est fusionnée, un démarrage de l'API en production exige `MMGATE_API_TOKEN`,
`MMGATE_V1_USER`, `MMGATE_V1_PASSWORD` (story 08-05) et
refuse `PAYMENT_PROVIDER=simulated`. Aucun interrupteur « paiement fermé » n'existe : lancer sans
MMGate demande d'abord de le coder. En préview (mode développement), le fournisseur par défaut est
le simulé : toute personne qui y accède peut « payer » sans argent. Les conditions publiées disent
que le paiement n'est pas ouvert : l'ouvrir est un changement de conditions.

L'argent qui sort (reversements, remboursements, story 08-14) a son interrupteur : `MONEY_OUT`.
**Laisser sans valeur en production** : rien ne part. Ne mettre `on` que sur décision du
propriétaire, après les essais en argent réel ; il faut alors `SENTRY_DSN`, et la règle d'alerte de
`docs/ops/alerts.md`. `MONEY_OUT_DAILY_MAX_XAF` : au plus le plafond de l'utilisateur « binah-api », jamais plus de
1 000 000 ni 0 (l'API refuse de démarrer ; pour ne plus rien envoyer, `MONEY_OUT=off`).

Le lot de 10 h (story 08-06) met en file les versements des boutiques ; `PAYOUT_BATCH_ENABLED=false`
l'arrête sans toucher à ce qui est déjà en file. Avant `MONEY_OUT=on` en production, le guichet des
versements (story 08-19) doit être là : sans lui, un versement retenu ne se relance ni ne s'annule.

Les remboursements (story 08-07) n'ont pas d'interrupteur pour naître : la tâche 20 les inscrit chaque
minute, `MONEY_OUT=off` les garde seulement de partir. `REFUND_TO_ORANGE` reste `off` tant que MMGate
n'a pas répondu à sa question 15. Avant `MONEY_OUT=on`, les stories 08-20 (remboursements à la main)
et 08-17 (envois douteux) sont fusionnées, et le modèle WhatsApp `refund_sent` est approuvé par Meta
(fr et en) : sa variable `WHATSAPP_TEMPLATE_REFUND_SENT` va avec les treize autres, ou aucune.

Avant la migration `20261231230000_ledger` (story 08-04, le grand livre) : le paiement est
fermé. La première requête répond `0` : elle compte les encaissements déjà réussis, que le grand
livre ne reprend pas.

```sql
SELECT count(*) FROM "ProviderOperation" WHERE "kind" = 'COLLECT' AND "state" = 'SUCCEEDED';
```

La deuxième répond `1` quand la migration `20261231120000_order_service_fees` (story 08-03) est
déjà appliquée. Alors seulement, la troisième répond `0` : elle compte les commandes dont les frais
ne suivent pas leurs taux. Quand 08-03 part dans le même déploiement, ses colonnes n'existent pas
encore (la troisième échouerait) et sa migration les remplit en suivant cette règle : ne pas la
lancer.

```sql
SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '20261231120000_order_service_fees' AND "finished_at" IS NOT NULL;
SELECT count(*) FROM "Order" WHERE "buyerFeeXaf"::bigint + "shopFeeXaf" <> ("booksXaf"::bigint * ("commissionRateBps" + "providerFeeBps") + 5000) / 10000;
```

Si un compte à `0` attendu ne l'est pas, ne pas déployer. Des encaissements réussis (première) :
les noter et décider pour chacun, à la main, du versement ou du remboursement, l'application ne le
fera jamais. Des frais faux (troisième) : la migration échouerait sans rien laisser ; corriger ces
commandes d'abord (`SELECT "ref"` avec la même condition les nomme).

Après le déploiement, une fois l'ancienne API arrêtée : encore en service pendant le déploiement,
elle confirme un paiement sans l'écrire au grand livre. Cette requête ne doit rien renvoyer.

```sql
SELECT o."ref", i."amountXaf", p."settledAt", p."orderOutcome"
FROM "ProviderOperation" p
JOIN "PaymentIntent" i ON i."id" = p."intentId"
JOIN "Order" o ON o."id" = i."orderId"
WHERE p."kind" = 'COLLECT' AND p."state" = 'SUCCEEDED'
  AND NOT EXISTS (SELECT 1 FROM "LedgerTransaction" t WHERE t."originKind" = 'COLLECTION' AND t."originId" = p."id");
```

Chaque ligne est un encaissement que l'application ne suivra jamais : rien n'en est retenu, reversé
ni remboursé, et le solde MMGate dépasse le grand livre d'autant. La noter, puis régler à la main :
la boutique quand `orderOutcome` vaut `PAID`, le lecteur à rembourser sinon. Ne pas remettre
l'opération en `PENDING` pour la relire : la relecture mettrait « à rembourser » l'argent d'une
commande payée.

Depuis la story 08-09, la comparaison de chaque nuit fait elle-même cette requête : sa liste « paiement
reçu sans écriture » est dite au propriétaire (`runbook.md`, « MMGate et le grand livre »).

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
  *Instant Rollback*. Aucun build n'est refait. Si les deux reculent, **le site d'abord, puis
  l'API** (l'ordre inverse d'une publication) : le nouveau site peut appeler des routes que
  l'ancienne API n'a pas. Après un *Instant Rollback*, Vercel ne met plus rien en production tout
  seul : le prochain *Promote* le rétablit, et rebrancherait la mise en production automatique
  (la recouper, voir « Premier déploiement »).
- **CSP** (une page ne marche plus et la console dit « Content Security Policy ») : Vercel →
  *Settings* → *Environment Variables* → `CSP_ENFORCE` = `false` (**Production**), puis
  *Deployments* → le déploiement en ligne → `⋯` → *Redeploy*. La nouvelle valeur ne prend effet
  qu'avec ce nouveau déploiement (*Instant Rollback* garde l'ancienne). La CSP signale alors sans
  bloquer.
- **Migration** : on n'annule pas en supprimant des tables. Soit une nouvelle migration corrige
  (en avant, par une PR), soit, si la précédente version du code ne tourne pas sur le nouveau
  schéma, on applique son `.down.sql` à la main
  (`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f …down.sql`) puis on revient au déploiement
  précédent. Sans ces deux options, psql continue après un refus et exécute la suite du fichier.
  Jamais `migrate reset`.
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
