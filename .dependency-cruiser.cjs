/** Frontières approuvées (docs/architecture.md). Toute violation fait échouer `pnpm lint:deps`. */
// Database clients and SQL drivers: what apps/web and the shared packages never import.
const DRIVERS =
  '@prisma|@neondatabase|@supabase|@vercel/postgres|@libsql|prisma|pg|postgres|drizzle-orm|kysely|knex|typeorm|sequelize|mysql|mysql2|better-sqlite3|mongodb|mongoose';
const DATABASE_CLIENTS = [
  // the API's generated Prisma client, wherever it is reached from
  '(^|/)generated/prisma(/|$)',
  // resolved in node_modules…
  `(^|/)node_modules/(${DRIVERS})/`,
  '(^|/)node_modules/pg-[a-z-]+/',
  // …or unresolved (a bare name the importer does not depend on)
  `^(${DRIVERS})($|/)`,
  '^pg-[a-z-]+$',
];

module.exports = {
  forbidden: [
    {
      name: 'web-no-database',
      comment: 'apps/web lit les données uniquement via l\'API.',
      severity: 'error',
      from: { path: '^apps/web' },
      // Resolved (node_modules/…) or not (a bare package name when the app does not
      // depend on it): either way the import itself is the violation.
      to: { path: DATABASE_CLIENTS },
    },
    {
      name: 'packages-no-database',
      comment: 'Les packages partagés ne parlent jamais à une base : sinon apps/web y accéderait par eux.',
      severity: 'error',
      // packages/e2e-tests est un banc de test (story 14-07) : il prépare sa base binah_e2e, et aucune app ne l'importe (règle suivante).
      from: { path: '^packages/', pathNot: '^packages/e2e-tests/' },
      to: { path: DATABASE_CLIENTS },
    },
    {
      name: 'nothing-imports-e2e-tests',
      comment: 'Story 14-07 : le banc E2E parle à sa base ; ni les apps ni les packages ne l\'importent.',
      severity: 'error',
      from: { pathNot: '^packages/e2e-tests/' },
      to: { path: '^packages/e2e-tests/' },
    },
    {
      name: 'auth-library-in-identity-only',
      comment: 'Epic 02 : seuls les internes de identity parlent à @nestjs/authentication ; les autres modules passent par identity/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/(src|test)/identity/' },
      to: { path: ['(^|/)node_modules/@nestjs/authentication/', '^@nestjs/authentication($|/)'] },
    },
    {
      name: 'web-no-api',
      severity: 'error',
      from: { path: '^apps/web' },
      to: { path: '^apps/api' },
    },
    {
      name: 'api-no-web',
      severity: 'error',
      from: { path: '^apps/api' },
      to: { path: '^apps/web' },
    },
    {
      name: 'shared-and-client-are-leaves',
      comment: 'packages/shared et openapi-client ne dépendent ni d\'une app ni de packages/ui.',
      severity: 'error',
      from: { path: '^packages/(shared|openapi-client)' },
      to: { path: '^(apps|packages/ui)' },
    },
    {
      name: 'ui-isolated',
      comment: 'packages/ui ne dépend ni des apps ni du client API.',
      severity: 'error',
      from: { path: '^packages/ui' },
      to: { path: '^(apps|packages/openapi-client)' },
    },
    {
      name: 'api-no-ui',
      severity: 'error',
      from: { path: '^apps/api' },
      to: { path: '^packages/ui' },
    },
    {
      name: 'identity-public-only',
      comment: 'Les autres modules de l\'API n\'utilisent que identity/public (gardes, @CurrentUser, SessionUser) — epic 02.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/(src/identity/|src/app\\.module|test/identity/)' },
      to: { path: '^apps/api/src/identity/', pathNot: '^apps/api/src/identity/public/' },
    },
    {
      name: 'identity-no-domain',
      comment: 'identity ne dépend que de prisma, common, audit/public (le journal, story 10-07) et packages/shared — jamais du catalogue ni d\'un autre domaine.',
      severity: 'error',
      from: { path: '^apps/api/src/identity/' },
      to: { path: '^apps/api/src/', pathNot: '^apps/api/src/(identity|prisma|common|generated|audit/public)/' },
    },
    {
      name: 'privileged-spaces-separate',
      comment: 'Story 02-03 : les espaces admin et vendeur ne dépendent pas l\'un de l\'autre ; ce qu\'ils partagent passe par identity/public ou common.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/(admin|seller)/' },
      to: { path: '^apps/api/src/(admin|seller)/', pathNot: '^apps/api/src/$2/' },
    },
    {
      name: 'shelf-boundaries',
      comment: 'Epics 06 et 11 : shelf n\'utilise que identity/public, le service exporté du catalogue (CatalogCopiesService, son DTO, et CatalogModule qui le fournit) ou catalog/public, notifications/public (story 11-06), prisma et common ; du client Prisma généré, seulement client et enums (jamais les modèles User ou Session). Jamais listings ni inventory.',
      severity: 'error',
      from: { path: '^apps/api/src/shelf/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(shelf/|identity/public/|catalog/public/|notifications/public/|catalog/(catalog-copies\\.(service|dto)|catalog\\.module)\\.ts$|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'shelf-public-only',
      comment: 'Epic 11 (story 11-06) : les autres modules de l\'API n\'utilisent que shelf/public (le module, et l\'étagère en bref pour l\'accueil connecté, 11-07).',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/shelf/' },
      to: { path: '^apps/api/src/shelf/', pathNot: '^apps/api/src/shelf/public/' },
    },
    {
      name: 'support-boundaries',
      comment: 'Epic 10 (story 10-01) : support n\'utilise que identity/public, prisma et common ; du client Prisma généré, seulement client et enums.',
      severity: 'error',
      from: { path: '^apps/api/src/support/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(support/|identity/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'support-public-only',
      comment: 'Epic 10 : les autres modules n\'utilisent que support/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/support/' },
      to: { path: '^apps/api/src/support/', pathNot: '^apps/api/src/support/public/' },
    },
    {
      name: 'moderation-boundaries',
      comment: 'Epic 10 (stories 10-03, 10-04, 10-05) : moderation n\'utilise que shops/public, listings/public (retirer un exemplaire, lire un exemplaire signalé), identity/public, audit/public (« Ignorer » au journal), prisma (sa table ListingReport) et common ; du client Prisma généré, seulement client et enums.',
      severity: 'error',
      from: { path: '^apps/api/src/moderation/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(moderation/|shops/public/|listings/public/|identity/public/|audit/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'moderation-public-only',
      comment: 'Epic 10 : les autres modules n\'utilisent que moderation/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/moderation/' },
      to: { path: '^apps/api/src/moderation/', pathNot: '^apps/api/src/moderation/public/' },
    },
    {
      name: 'disputes-boundaries',
      comment: 'Epic 09 (story 09-04) : disputes n\'utilise que orders/public (parties, statut, dates, lignes d\'une commande), shops/public (la boutique de l\'appelant), listings/public (photos des parties), identity/public, notifications/public, audit/public, prisma (ses tables Dispute, DisputeMessage, DisputePhoto) et common ; du client Prisma généré, seulement client et enums. Jamais payments : epic 08 lit l\'issue par disputes/public.',
      severity: 'error',
      from: { path: '^apps/api/src/disputes/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(disputes/|orders/public/|shops/public/|listings/public/|identity/public/|notifications/public/|audit/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'disputes-public-only',
      comment: 'Epic 09 : les autres modules n\'utilisent que disputes/public (admin pour 09-05, payments pour 08-07).',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/disputes/' },
      to: { path: '^apps/api/src/disputes/', pathNot: '^apps/api/src/disputes/public/' },
    },
    {
      name: 'payments-boundaries',
      comment: 'Epic 08 (story 08-01) : payments n\'utilise que orders/public (l\'acheteur, le statut et le total d\'une commande, markPaidIn), identity/public, audit/public, prisma (ses tables PaymentIntent et ProviderOperation) et common ; du client Prisma généré, seulement client et enums. Depuis la story 08-04 aussi ledger/public (le grand livre), disputes/public (08-13, 08-07) et pricing/public (les parts d\'une libération et d\'un remboursement). Le reste (shops, notifications) arrive avec sa story.',
      severity: 'error',
      from: { path: '^apps/api/src/payments/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(payments/|orders/public/|identity/public/|audit/public/|shops/public/|notifications/public/|phone-verification/public/|ledger/public/|disputes/public/|pricing/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'payments-public-only',
      comment: 'Epic 08 : les autres modules n\'utilisent que payments/public ; l\'adaptateur du fournisseur (jeton, codes ETAT) reste interne.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/payments/' },
      to: { path: '^apps/api/src/payments/', pathNot: '^apps/api/src/payments/public/' },
    },
    {
      name: 'orders-no-payments',
      comment: 'Epic 08 (story 08-01) : orders ne dépend pas de payments (payments appelle orders/public).',
      severity: 'error',
      from: { path: '^apps/api/src/orders/' },
      to: { path: '^apps/api/src/payments/' },
    },
    {
      name: 'orders-no-disputes',
      comment: 'Epic 09 (story 09-04) : orders ne dépend pas de disputes (disputes lit orders/public) ; la pastille « Litige » de la liste des colis lit la table en lecture seule.',
      severity: 'error',
      from: { path: '^apps/api/src/orders/' },
      to: { path: '^apps/api/src/disputes/' },
    },
    {
      name: 'catalog-no-shelf-no-identity',
      comment: 'Epics 06, 04 et 05 : le catalogue ne dépend ni de shelf, ni de identity, ni de listings, ni de inventory (il lit les colonnes de Listing, rien de plus).',
      severity: 'error',
      from: { path: '^apps/api/src/catalog/' },
      to: { path: '^apps/api/src/(shelf|identity|listings|inventory)/' },
    },
    {
      name: 'listings-boundaries',
      comment: 'Epic 04 (approuvé le 02/12) : listings n\'utilise que identity/public, shops/public (la boutique validée de l\'appelant), catalog/public (trouver une édition), audit/public, inventory/public (le stock d\'ouverture, epic 05), prisma, common et le client Prisma généré ; jamais les internes du catalogue, des boutiques ou de identity.',
      severity: 'error',
      from: { path: '^apps/api/src/listings/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(listings/|identity/public/|shops/public/|catalog/public/|audit/public/|inventory/public/|prisma/|common/|generated/)',
      },
    },
    {
      name: 'inventory-boundaries',
      comment: 'Epic 05 (approuvé le 05/12) : inventory n\'utilise que identity/public, shops/public (la boutique validée de l\'appelant), prisma, common et, du client Prisma généré, client et enums ; jamais les internes du catalogue, des annonces, des boutiques ou de identity.',
      severity: 'error',
      from: { path: '^apps/api/src/inventory/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(inventory/|identity/public/|shops/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'inventory-public-only',
      comment: 'Epic 05 : les autres modules (listings, plus tard checkout et orders) n\'utilisent que inventory/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(inventory/|app\\.module)' },
      to: { path: '^apps/api/src/inventory/', pathNot: '^apps/api/src/inventory/public/' },
    },
    {
      name: 'listings-public-only',
      comment: 'Epic 04 : les autres modules n\'utilisent que listings/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(listings/|app\\.module)' },
      to: { path: '^apps/api/src/listings/', pathNot: '^apps/api/src/listings/public/' },
    },
    {
      name: 'catalog-public-only',
      comment: 'Epic 04 : listings n\'utilise que catalog/public (trouver ou créer le livre d\'un exemplaire).',
      severity: 'error',
      from: { path: '^apps/api/src/listings/' },
      to: { path: '^apps/api/src/catalog/', pathNot: '^apps/api/src/catalog/public/' },
    },
    {
      name: 'admin-no-catalog-listings',
      comment: 'Story 04-08 : plus de vérification des fiches livres ; le guichet ne lit ni le catalogue ni les exemplaires. Story 15-07 : seule exception, catalog/public pour corriger une fiche signalée (après coup, rien n\'attend le guichet).',
      severity: 'error',
      from: { path: '^apps/api/src/admin/' },
      to: { path: '^apps/api/src/(catalog|listings)/', pathNot: '^apps/api/src/catalog/public/' },
    },
    {
      name: 'shops-public-only',
      comment: 'Epic 03 : les autres modules de l\'API n\'utilisent que shops/public (la revue de l\'admin, le prédicat « boutique validée »).',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(shops/|app\\.module)' },
      to: { path: '^apps/api/src/shops/', pathNot: '^apps/api/src/shops/public/' },
    },
    {
      name: 'catalog-shops-seam-only',
      comment: 'Epic 03 : le catalogue ne lit les boutiques que dans in-stock-copies.ts (le prédicat « boutique validée »).',
      severity: 'error',
      from: { path: '^apps/api/src/catalog/', pathNot: '^apps/api/src/catalog/in-stock-copies\\.ts$' },
      to: { path: '^apps/api/src/shops/' },
    },
    {
      name: 'shops-no-catalog',
      comment: 'Epic 03 : la page d\'une boutique lit ses exemplaires par l\'API de recherche, jamais par les internes du catalogue.',
      severity: 'error',
      from: { path: '^apps/api/src/shops/' },
      // Story 03-02: shops asks phone-verification/public whether the applicant verified the number.
      to: { path: '^apps/api/src/(catalog|phone-verification)/', pathNot: '^apps/api/src/phone-verification/public/' },
    },
    {
      name: 'phone-verification-public-only',
      comment: 'Epic 03 : les autres modules n\'utilisent que phone-verification/public (« ce numéro est-il vérifié ? »).',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/(src/phone-verification/|test/phone-verification/)' },
      to: { path: '^apps/api/src/phone-verification/', pathNot: '^apps/api/src/phone-verification/public/' },
    },
    {
      name: 'audit-public-only',
      comment: 'Epic 03 : les autres modules n\'écrivent le journal que par audit/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/audit/' },
      to: { path: '^apps/api/src/audit/', pathNot: '^apps/api/src/audit/public/' },
    },
    {
      name: 'audit-no-domain',
      comment: 'Epic 03 : audit ne dépend que de prisma et common, jamais d\'un domaine.',
      severity: 'error',
      from: { path: '^apps/api/src/audit/' },
      to: { path: '^apps/api/src/', pathNot: '^apps/api/src/(audit|prisma|common|generated)/' },
    },
    {
      name: 'phone-verification-no-shops-catalog',
      comment: 'Epic 03 : la vérification du numéro ne connaît ni les boutiques ni le catalogue.',
      severity: 'error',
      from: { path: '^apps/api/src/phone-verification/' },
      to: { path: '^apps/api/src/(shops|catalog)/' },
    },
    {
      name: 'phone-messages-via-verification-only',
      comment: 'Epic 03 : un code n\'est envoyé que par le parcours de vérification ; common/phone-messages ne dépend d\'aucun domaine. Epic 11 (story 11-01) : notifications l\'importe aussi, pour le port WhatsAppMessageSender.',
      severity: 'error',
      // Its own e2e (test/phone-verification/) swaps the sender for the dev one with a captured terminal;
      // the production-mode mail e2e swaps it for a stub, as production refuses to start without WhatsApp;
      // the notifications e2e (11-01, 11-02, 11-03's preferences) record what the dev sender sent; the
      // order tracking e2e (09-02) swaps it for one that fails, to prove the order still moves; the
      // payout number e2e (08-05) records the codes and the notice to the old number, and the payouts'
      // world (08-06) what a payout's message says.
      from: {
        path: '^apps/api/(src|test)/',
        pathNot: '^apps/api/((src/(phone-verification|common/phone-messages|notifications)|test/(phone-verification|meta-webhook))/|test/identity/account-emails-logs\\.e2e-spec\\.ts$|test/notifications(-webhook)?\\.e2e-spec\\.ts$|test/notification-preferences\\.e2e-spec\\.ts$|test/order-tracking\\.e2e-spec\\.ts$|test/payout-number\\.e2e-spec\\.ts$|test/fixtures/payout-world\\.ts$)',
      },
      // Meta's facts (the message id's shape, which variables mean the Cloud API) belong to no sender:
      // the shared webhook (story 11-02) reads them too.
      to: { path: '^apps/api/src/common/phone-messages/', pathNot: '^apps/api/src/common/phone-messages/meta-constants\\.ts$' },
    },
    {
      name: 'phone-messages-no-domain',
      severity: 'error',
      from: { path: '^apps/api/src/common/phone-messages/' },
      to: { path: '^apps/api/src/', pathNot: '^apps/api/src/(common|generated)/' },
    },
    {
      name: 'images-via-listings-only',
      comment: 'Epic 04 (story 04-03) : seul listings parle à Cloudinary (common/images détient le secret) ; son e2e remplace le client réseau par un faux. Story 15-01 : les couvertures (listings/covers) y vivent ; leur e2e remplace aussi le client réseau par un faux. Story 15-06 : l\'e2e des brouillons remplace le client réseau de même (photos détruites avec le brouillon). Story 09-04 : l\'e2e des litiges aussi (photos de litige gardées puis détruites par le nettoyage).',
      severity: 'error',
      from: {
        path: '^apps/api/(src|test)/',
        pathNot: '^apps/api/(src/(listings|common/images)/|test/(listing-photos|edition-covers|drafts|disputes)\\.e2e-spec\\.ts$)',
      },
      to: { path: '^apps/api/src/common/images/' },
    },
    {
      name: 'images-no-domain',
      severity: 'error',
      from: { path: '^apps/api/src/common/images/' },
      to: { path: '^apps/api/src/', pathNot: '^apps/api/src/(common|generated)/' },
    },
    {
      name: 'ledger-boundaries',
      comment: 'Story 08-04 : le grand livre est une feuille : prisma et, du client Prisma généré, client et enums seulement. Le journal est écrit par son appelant.',
      severity: 'error',
      from: { path: '^apps/api/src/ledger/' },
      to: { path: '^apps/api/src/', pathNot: '^apps/api/src/(ledger/|prisma/|generated/prisma/(client|enums)\\.ts$)' },
    },
    {
      name: 'ledger-only-from-payments',
      comment: 'Story 08-04 (règle A5) : seuls payments et admin (la vue « Argent ») utilisent le grand livre ; orders et disputes jamais.',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/(ledger|payments|admin)/' },
      to: { path: '^apps/api/src/ledger/' },
    },
    {
      name: 'ledger-public-only',
      comment: 'Story 08-04 : les autres modules (et les tests) n\'utilisent que ledger/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test|prisma)/', pathNot: '^apps/api/src/ledger/' },
      to: { path: '^apps/api/src/ledger/', pathNot: '^apps/api/src/ledger/public/' },
    },
    {
      name: 'pricing-boundaries',
      comment: 'Story 08-03 : pricing est une feuille (cart, orders et plus tard payments la lisent sans cycle) : prisma, common et, du client Prisma généré, client et enums seulement. Story 08-12 : audit/public (la ligne PRICING_CHANGED du journal).',
      severity: 'error',
      from: { path: '^apps/api/src/pricing/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(pricing/|audit/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'pricing-public-only',
      comment: 'Story 08-03 : les autres modules n\'utilisent que pricing/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test|prisma)/', pathNot: '^apps/api/src/pricing/' },
      to: { path: '^apps/api/src/pricing/', pathNot: '^apps/api/src/pricing/public/' },
    },
    {
      name: 'cart-boundaries',
      comment: 'Epic 07 (approuvé le 07/12) : cart n\'utilise que identity/public, catalog/public (les exemplaires et leurs faits), pricing/public (les frais de service, story 08-03), prisma, common et, du client Prisma généré, client et enums ; jamais orders ni les internes des autres modules.',
      severity: 'error',
      from: { path: '^apps/api/src/cart/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(cart/|identity/public/|catalog/public/|pricing/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'cart-public-only',
      comment: 'Epic 07 : les autres modules (orders) n\'utilisent que cart/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(cart/|app\\.module)' },
      to: { path: '^apps/api/src/cart/', pathNot: '^apps/api/src/cart/public/' },
    },
    {
      name: 'orders-boundaries',
      comment: 'Epic 07 (approuvé le 07/12) : orders n\'utilise que identity/public, cart/public, inventory/public (StockHolds), catalog/public (le snapshot), listings/public, shops/public, prisma, common et, du client Prisma généré, client et enums. Story 09-01 : audit/public (la ligne ORDER_HANDED_OVER du journal). Story 09-02 : notifications/public (le suivi de commande sur WhatsApp, par l\'outbox d\'epic 11). Story 08-03 : pricing/public (les frais de service et la part de la boutique).',
      severity: 'error',
      from: { path: '^apps/api/src/orders/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(orders/|audit/public/|notifications/public/|identity/public/|cart/public/|inventory/public/|catalog/public/|listings/public/|shops/public/|pricing/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'orders-public-only',
      comment: 'Epic 07 : les autres modules (plus tard le paiement, epic 08) n\'utilisent que orders/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(orders/|app\\.module)' },
      to: { path: '^apps/api/src/orders/', pathNot: '^apps/api/src/orders/public/' },
    },
    {
      name: 'domain-no-cart-orders',
      comment: 'Epic 07 : catalog, listings, inventory, shops et identity ne dépendent ni de cart ni de orders.',
      severity: 'error',
      from: { path: '^apps/api/src/(catalog|listings|inventory|shops|identity)/' },
      to: { path: '^apps/api/src/(cart|orders)/' },
    },
    {
      name: 'translation-package-isolated',
      comment: 'Epic 12 : packages/translation ne dépend ni d\'une app, ni de packages/ui, ni du client API, ni de Prisma.',
      severity: 'error',
      from: { path: '^packages/translation/' },
      to: { path: ['^(apps|packages/(ui|openapi-client))/', '(^|/)node_modules/@prisma/', '^@prisma($|/)', '^@binah/(ui|openapi-client)($|/)'] },
    },
    {
      name: 'translation-core-framework-free',
      comment: 'Epic 12 : le cœur de @binah/translation (src/core, src/index.ts) n\'importe ni NestJS, ni React, ni un client réseau, ni ses propres entrées server/react.',
      severity: 'error',
      from: { path: '^packages/translation/src/(core/|index\\.ts$)' },
      to: {
        path: [
          '(^|/)node_modules/(@nestjs|react|react-dom|deepl-node|axios|node-fetch|undici|got|ky)/',
          '^(@nestjs|react|react-dom|deepl-node|axios|node-fetch|undici|got|ky)($|/)',
          '^packages/translation/src/(server|react)/',
        ],
      },
    },
    {
      name: 'translation-react-unstyled',
      comment: 'Epic 12 : @binah/translation/react n\'impose aucun style ni composant (pas de packages/ui) et n\'importe pas l\'entrée server.',
      severity: 'error',
      from: { path: '^packages/translation/src/react/' },
      to: { path: ['^packages/ui/', '^@binah/ui($|/)', '^packages/translation/src/server/', '(^|/)node_modules/(@nestjs|deepl-node)/'] },
    },
    {
      name: 'translation-deepl-in-adapter-only',
      comment: 'Epic 12 : deepl-node n\'est importé que par l\'adaptateur DeepL du paquet.',
      severity: 'error',
      from: { pathNot: '^packages/translation/src/server/deepl\\.provider(\\.test)?\\.ts$|^packages/translation/src/server/server\\.test\\.ts$' },
      to: { path: ['(^|/)node_modules/deepl-node/', '^deepl-node($|/)'] },
    },
    {
      name: 'translation-boundaries',
      comment: 'Epic 12 : le module translation de l\'API n\'utilise que @binah/translation, identity/public, audit/public, prisma, common et le client Prisma généré ; jamais un module du domaine.',
      severity: 'error',
      from: { path: '^apps/api/src/translation/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(translation/|identity/public/|audit/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'translation-public-only',
      comment: 'Epic 12 : les autres modules n\'utilisent que translation/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/(src/(translation/|app\\.module)|test/translation/)' },
      to: { path: '^apps/api/src/translation/', pathNot: '^apps/api/src/translation/public/' },
    },
    {
      name: 'requests-boundaries',
      comment: 'Epic 11 (approuvé le 11/12) : requests n\'utilise que identity/public, catalog/public, shops/public, listings/public, notifications/public, audit/public (11-05 : « Signaler » écrit au journal), prisma, common et, du client Prisma généré, client et enums ; jamais orders, cart, inventory ni les internes des autres modules.',
      severity: 'error',
      from: { path: '^apps/api/src/requests/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(requests/|identity/public/|catalog/public/|shops/public/|listings/public/|notifications/public/|audit/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'requests-public-only',
      comment: 'Epic 11 : les autres modules n\'utilisent que requests/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(requests/|app\\.module)' },
      to: { path: '^apps/api/src/requests/', pathNot: '^apps/api/src/requests/public/' },
    },
    {
      name: 'notifications-boundaries',
      comment: 'Epic 11 (approuvé le 11/12) : notifications ne connaît aucun domaine ; seulement identity/public, phone-verification/public, meta-webhook/public (11-02), common (dont common/phone-messages), prisma et, du client Prisma généré, client et enums.',
      severity: 'error',
      from: { path: '^apps/api/src/notifications/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(notifications/|identity/public/|phone-verification/public/|meta-webhook/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'notifications-public-only',
      comment: 'Epic 11 : les domaines n\'utilisent que notifications/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(notifications/|app\\.module)' },
      to: { path: '^apps/api/src/notifications/', pathNot: '^apps/api/src/notifications/public/' },
    },
    {
      name: 'meta-webhook-boundaries',
      comment: 'Epic 11 (story 11-02) : le webhook Meta partagé ne connaît aucun domaine ; seulement common, prisma et, du client Prisma généré, client et enums. Les domaines s\'y inscrivent par meta-webhook/public.',
      severity: 'error',
      from: { path: '^apps/api/src/meta-webhook/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(meta-webhook/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'meta-webhook-public-only',
      comment: 'Epic 11 (story 11-02) : les autres modules n\'utilisent que meta-webhook/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/(src/(meta-webhook/|app\\.module)|test/meta-webhook/)' },
      to: { path: '^apps/api/src/meta-webhook/', pathNot: '^apps/api/src/meta-webhook/public/' },
    },
    {
      name: 'home-boundaries',
      comment: 'Epic 11 (story 11-07) : l\'accueil connecté n\'utilise que identity/public, catalog/public, shelf/public, requests/public, orders/public, shops/public, prisma, common et, du client Prisma généré, client et enums.',
      severity: 'error',
      from: { path: '^apps/api/src/home/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(home/|identity/public/|catalog/public/|shelf/public/|requests/public/|orders/public/|shops/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'home-no-importers',
      comment: 'Epic 11 (story 11-07) : aucun module de l\'API n\'importe home, pas même home/public ; seul app.module le monte.',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/(home/|app\\.module)' },
      to: { path: '^apps/api/src/home/' },
    },
    {
      name: 'home-public-only',
      comment: 'Epic 11 (story 11-07) : les tests n\'utilisent que home/public.',
      severity: 'error',
      from: { path: '^apps/api/test/' },
      to: { path: '^apps/api/src/home/', pathNot: '^apps/api/src/home/public/' },
    },
    {
      name: 'reputation-boundaries',
      comment: 'Epic 18 (stories 18-01, 18-04) : reputation n\'utilise que les public/ de orders, disputes, moderation, listings, shops, identity, audit et phone-verification, prisma (ses tables), common et, du client Prisma généré, client et enums. Jamais payments : la story 18-07 le fera lire reputation, ce serait un cycle.',
      severity: 'error',
      from: { path: '^apps/api/src/reputation/' },
      to: {
        path: '^apps/api/src/',
        pathNot: '^apps/api/src/(reputation/|orders/public/|disputes/public/|moderation/public/|listings/public/|shops/public/|identity/public/|audit/public/|phone-verification/public/|prisma/|common/|generated/prisma/(client|enums)\\.ts$)',
      },
    },
    {
      name: 'reputation-public-only',
      comment: 'Epic 18 : les autres modules (et les tests) n\'utilisent que reputation/public.',
      severity: 'error',
      from: { path: '^apps/api/(src|test)/', pathNot: '^apps/api/src/(reputation/|app\\.module)' },
      to: { path: '^apps/api/src/reputation/', pathNot: '^apps/api/src/reputation/public/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    // Generated code stays in the graph (so rules see imports of it) but is not
    // walked: its internals are not ours to lint.
    doNotFollow: { path: '(^|/)(node_modules|generated)/' },
    tsPreCompilationDeps: true,
    exclude: { path: '^(apps|packages)/[^/]+/(dist|dist-e2e|\\.next)/' },
  },
};
