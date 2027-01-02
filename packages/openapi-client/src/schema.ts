// Generated from apps/api/openapi.json by `pnpm generate:api`. Do not edit.
export interface paths {
    "/v1/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["HealthController_check"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["BooksController_getBookPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SearchController_search"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/search/copies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SearchController_copies"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/search/suggest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SearchController_suggest"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/home": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["HomeController_home"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/discover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["DiscoverController_shelves"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sitemap/books": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SitemapBooksController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_register"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_refresh"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/password/forgot": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_forgotPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/password/reset": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_resetPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/password/change": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_changePassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/email/send-confirmation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_sendConfirmation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/email/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AuthController_confirmEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AuthController_me"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["MeController_me"];
        put?: never;
        post?: never;
        delete: operations["MeController_remove"];
        options?: never;
        head?: never;
        patch: operations["MeController_update"];
        trace?: never;
    };
    "/v1/me/terms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["MeController_acceptTerms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["MeController_sessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/sessions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["MeController_signOutDevice"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/sessions/revoke-others": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["MeController_signOutOthers"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/providers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SocialController_providers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/social/pending": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SocialController_pending"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/social/{provider}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SocialController_start"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/social/{provider}/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SocialController_callback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/social/email": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SocialController_requestEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/social/email/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SocialController_confirmEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/second-factor": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SecondFactorController_status"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/second-factor/setup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SecondFactorController_setup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/second-factor/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SecondFactorController_confirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/second-factor/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SecondFactorController_verify"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/shelf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ShelfController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/shelf/price-drops/seen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ShelfController_seeDrops"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/shelf/{listingId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["ShelfController_keep"];
        post?: never;
        delete: operations["ShelfController_remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["NotificationPreferencesController_get"];
        put: operations["NotificationPreferencesController_set"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/notifications/consent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["NotificationPreferencesController_consent"];
        delete: operations["NotificationPreferencesController_withdraw"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ReaderRequestsController_list"];
        put?: never;
        post: operations["ReaderRequestsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/mine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ReaderRequestsController_mine"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}/support": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ReaderRequestsController_support"];
        delete: operations["ReaderRequestsController_unsupport"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerRequestsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/requests/count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerRequestsController_count"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/requests/{id}/report": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerRequestsController_report"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/home": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ConnectedHomeController_connectedHome"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/tastes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["ConnectedHomeController_putTastes"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/views": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ConnectedHomeController_recordView"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/ideas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["IdeasController_send"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/ideas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminIdeasController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/ideas/unread-count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminIdeasController_unreadCount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/ideas/{id}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminIdeasController_markRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shops": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminShopsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shops/{id}/suspend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminShopsController_suspend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shops/{id}/reinstate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminShopsController_reinstate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/listings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminListingsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/listings/{id}/remove": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminListingsController_remove"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/listings/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminListingsController_restore"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminReportsController_queue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reports/{listingId}/remove": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminReportsController_remove"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reports/{listingId}/dismiss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminReportsController_dismiss"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/listings/{id}/reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ReportsController_report"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/dispute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["DisputesController_read"];
        put?: never;
        post: operations["DisputesController_open"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/dispute/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["DisputesController_message"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/dispute/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["DisputesController_resolve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/dispute/escalate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["DisputesController_escalate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/dispute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerDisputesController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/dispute/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerDisputesController_message"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/dispute/refund": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerDisputesController_refund"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/dispute/disagree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerDisputesController_disagree"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/dispute/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerDisputesController_resolve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/dispute/escalate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerDisputesController_escalate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/rating": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["RatingsController_read"];
        put?: never;
        post: operations["RatingsController_rate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/ratings/received": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["RatingsController_received"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/rating": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerRatingsController_read"];
        put?: never;
        post: operations["SellerRatingsController_rate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/ratings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerRatingsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/ratings/{id}/reply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerRatingsController_reply"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/stores/{slug}/ratings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["StoreRatingsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/ratings/{id}/hide": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminRatingsController_hide"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["CartController_read"];
        put?: never;
        post?: never;
        delete: operations["CartController_clear"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cart/count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["CartController_count"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cart/items/{listingId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["CartController_put"];
        post?: never;
        delete: operations["CartController_remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["CheckoutController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["OrdersController_list"];
        put?: never;
        post: operations["OrdersController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["OrdersController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["OrdersController_cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/handover-code/renew": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["OrdersController_renewHandoverCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/back-to-cart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["OrdersController_backToCart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerOrdersController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerOrdersController_count"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerOrdersController_parcel"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/items/{itemId}/picked": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["SellerOrdersController_pick"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerOrdersController_ready"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/handover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerOrdersController_handover"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerOrdersController_accept"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/listings/{id}/stock-movements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["StockHistoryController_listing"];
        put?: never;
        post: operations["StockMovementsController_correct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/stock-movements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["StockHistoryController_shop"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/stock/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["StockAlertsController_summary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/listings/{id}/stock-threshold": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["StockAlertsController_setThreshold"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["PaymentsController_pay"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/payments/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["PaymentsController_current"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/payout-number": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerPayoutNumberController_read"];
        put?: never;
        post: operations["SellerPayoutNumberController_submit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/payout-number/{id}/code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerPayoutNumberController_resend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/payout-number/{id}/verification": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerPayoutNumberController_verify"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/payout-number/{id}/answer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerPayoutNumberController_answer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/payout-number/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerPayoutNumberController_cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/escrow": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["EscrowController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/escrow": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEscrowController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/payouts/next": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerPayoutsController_next"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{ref}/refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["OrderRefundsController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/orders/{ref}/refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerOrderRefundsController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/phone-verifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["PhoneVerificationController_mine"];
        put?: never;
        post: operations["PhoneVerificationController_request"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/phone-verifications/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["PhoneVerificationController_current"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/phone-verifications/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["PhoneVerificationController_check"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/phone-verifications/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["PhoneVerificationController_callback"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/pricing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["PricingController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/reliability": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ReliabilityController_mine"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/reliability": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerReliabilityController_shop"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/shop-application": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ShopApplicationController_find"];
        put?: never;
        post: operations["ShopApplicationController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["ShopApplicationController_update"];
        trace?: never;
    };
    "/v1/shop-application/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ShopApplicationController_reopen"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/shop-application/submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ShopApplicationController_submit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/stores": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["PublicStoresController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/stores/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["PublicStoresController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sitemap/stores": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SitemapStoresController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/ping": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerPingController_ping"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/store": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerStoreController_store"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["SellerStoreController_update"];
        trace?: never;
    };
    "/v1/seller/store/suspension": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerStoreController_suspension"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/delivery": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerDeliveryController_settings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/delivery/zones": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["SellerDeliveryController_zones"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/delivery/pickup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["SellerDeliveryController_pickup"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/delivery/pause": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["SellerDeliveryController_pause"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/listings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerListingsController_list"];
        put?: never;
        post: operations["SellerListingsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/listings/shop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerListingsController_shop"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/listings/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerListingsController_one"];
        put?: never;
        post?: never;
        delete: operations["SellerListingsController_remove"];
        options?: never;
        head?: never;
        patch: operations["SellerListingsController_update"];
        trace?: never;
    };
    "/v1/seller/listings/{id}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerListingsController_withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/listings/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["SellerListingsController_publish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/isbn-prefix": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_isbnPrefix"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/by-isbn": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_byIsbn"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/cover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_cover"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/cover/state": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_coverState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/cover/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_coverPreview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_find"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/{id}/price-range": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_priceRange"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/{id}/title-suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionTitlesController_suggestions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/photo-uploads/availability": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["PhotoUploadsController_availability"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/photo-uploads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["PhotoUploadsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/photo-uploads/{id}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["PhotoUploadsController_confirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/photo-uploads/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["PhotoUploadsController_discard"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/request-photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["RequestPhotoUploadsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/request-photos/{id}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["RequestPhotoUploadsController_confirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/request-photos/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["RequestPhotoUploadsController_discard"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/title-aliases/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["TitleAliasesController_remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/title-links/candidates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["TitleLinksController_candidates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/title-links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["TitleLinksController_join"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/editions/{id}/cover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["EditionCoversController_remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/drafts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["DraftsController_list"];
        put?: never;
        post: operations["DraftsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/listings/{id}/draft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["DraftsController_openForListing"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/drafts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["DraftsController_one"];
        put?: never;
        post?: never;
        delete: operations["DraftsController_remove"];
        options?: never;
        head?: never;
        patch: operations["DraftsController_save"];
        trace?: never;
    };
    "/v1/seller/drafts/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["DraftsController_publish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/isbn-facts/{isbn}/reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["IsbnFactsReportsController_report"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/ping": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminPingController_ping"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shop-applications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ShopApplicationsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shop-applications/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ShopApplicationsController_detail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shop-applications/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ShopApplicationsController_approve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shop-applications/{id}/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ShopApplicationsController_refuse"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shop-applications/{id}/request-changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["ShopApplicationsController_requestChanges"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shop-applications/{id}/checks/{check}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["ShopApplicationsController_setCheck"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/callback-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["CallbackRequestsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/callback-requests/{id}/done": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["CallbackRequestsController_done"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/translation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["TranslationController_overview"];
        put: operations["TranslationController_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/requests/{id}/hide": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminRequestsController_hide"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/journal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["JournalController_page"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/isbn-facts/reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["IsbnFactsController_reports"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/isbn-facts/{isbn}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["IsbnFactsController_correct"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/isbn-facts/{isbn}/dismiss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["IsbnFactsController_dismiss"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{ref}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminOrdersController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{ref}/handover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminOrdersController_confirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/disputes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminDisputesController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/disputes/count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminDisputesController_count"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/disputes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminDisputesController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/disputes/{id}/decision": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminDisputesController_decide"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-numbers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminPayoutNumbersController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-numbers/payable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminPayoutNumbersController_payable"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-numbers/{id}/block": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminPayoutNumbersController_block"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-numbers/{id}/decision": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminPayoutNumbersController_decide"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/settings/pricing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminPricingController_read"];
        put: operations["AdminPricingController_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money/entries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminOwnerEntriesController_list"];
        put?: never;
        post: operations["AdminOwnerEntriesController_record"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money/entries/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminOwnerEntriesController_preview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money/expected-fee": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminOwnerEntriesController_expectedFee"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money/entries/{id}/undo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminOwnerEntriesController_undo"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/escrow/late": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminEscrowController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/escrow/late/count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminEscrowController_count"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money-out": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminMoneyOutController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money-out/restart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminMoneyOutController_restart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payouts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminPayoutsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payouts/{id}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminPayoutsController_resume"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payouts/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminPayoutsController_cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payouts/{id}/clear-number": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminPayoutsController_clearNumber"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminMoneyController_view"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money/shops": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminMoneyController_shops"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/money/compare": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["AdminMoneyController_compare"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{ref}/refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["AdminRefundsController_read"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ApiErrorDetailDto: {
            /**
             * @description Stable machine-readable code
             * @example VALIDATION_FAILED
             */
            code: string;
            /**
             * @description User-safe message in French, for logs and API clients; the web renders `code` (and `details`) in the reader language
             * @example Certaines informations envoyées sont invalides.
             */
            message: string;
            /** @description Extra data for the code, e.g. the invalid fields */
            details?: Record<string, never>;
            /**
             * @description Same value as the `x-request-id` response header
             * @example 7f1c…
             */
            requestId: string;
        };
        ApiErrorDto: {
            error: components["schemas"]["ApiErrorDetailDto"];
        };
        /**
         * @description null: not given (story 04-07): no tag, no « Du même rayon »
         * @enum {string}
         */
        Rayon: "ROMANS" | "SCOLAIRE" | "JEUNESSE" | "BUSINESS" | "BD_MANGAS" | "RELIGION" | "ESSAIS";
        BookAddressesDto: {
            /**
             * @description The slug of the canonical address of the French page
             * @example deep-work-newport-fr
             */
            fr: string;
            /**
             * @description The slug of the canonical address of the English page
             * @example deep-work-newport-en
             */
            en: string;
        };
        /** @enum {string} */
        BookFormat: "BROCHE" | "POCHE" | "RELIE";
        /**
         * @description translated / cached: show the label « Traduit automatiquement · Voir l’original »; anything else: the original, no label
         * @enum {string}
         */
        TranslationStatus: "original" | "translated" | "cached" | "same-language" | "not-configured" | "disabled" | "failed" | "skipped";
        LocalizedDto: {
            /** @description What to show: the translation when `status` is translated or cached, else the original */
            value: string;
            /** @description The shop's own words, unchanged */
            original: string;
            /**
             * @description The language `original` is in (declared or detected); null: unknown
             * @example fr
             */
            sourceLang: string | null;
            /**
             * @description The language of `value` (its lang attribute); null: unknown
             * @example en
             */
            lang: string | null;
            /** @description translated / cached: show the label « Traduit automatiquement · Voir l’original »; anything else: the original, no label */
            status: components["schemas"]["TranslationStatus"];
        };
        CoverCreditDto: {
            /**
             * Format: uuid
             * @description The edition whose cover it is: the admin removes it with `DELETE /v1/admin/editions/{editionId}/cover`
             */
            editionId: string;
            /**
             * @description The edition on openlibrary.org
             * @example https://openlibrary.org/isbn/9782266261548
             */
            openLibraryUrl: string;
        };
        /** @enum {string} */
        City: "YAOUNDE" | "DOUALA" | "KRIBI" | "LIMBE" | "BUEA" | "BAFANG" | "BAFOUSSAM";
        CopyStoreDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
            /** @example Bastos */
            district: string;
            city: components["schemas"]["City"];
        };
        /** @enum {string} */
        BookCondition: "NEW" | "LIKE_NEW" | "VERY_GOOD" | "GOOD" | "ACCEPTABLE";
        /** @enum {string} */
        DeliveryDelay: "SAME_DAY" | "NEXT_DAY" | "WITHIN_48H" | "THREE_TO_FOUR_DAYS";
        HandoverZoneDto: {
            /** @description Its place in the shop’s list */
            position: number;
            /**
             * @description Empty when the zone is the rest of its city
             * @example [
             *       "Bastos",
             *       "Nlongkak"
             *     ]
             */
            districts: string[];
            restOfCity: boolean;
            city: components["schemas"]["City"];
            delay: components["schemas"]["DeliveryDelay"];
            /**
             * @description Whole CFA francs
             * @example 1000
             */
            feeXaf: number;
        };
        DistrictPriceDto: {
            /**
             * @description In the seller’s words
             * @example Bastos
             */
            district: string;
            city: components["schemas"]["City"];
            delay: components["schemas"]["DeliveryDelay"];
            /**
             * @description Whole CFA francs
             * @example 1000
             */
            feeXaf: number;
        };
        RestPriceDto: {
            city: components["schemas"]["City"];
            delay: components["schemas"]["DeliveryDelay"];
            /**
             * @description Whole CFA francs
             * @example 2000
             */
            feeXaf: number;
        };
        DistrictGridDto: {
            /** @description Every named district, sorted by name (accents and case ignored) */
            districts: components["schemas"]["DistrictPriceDto"][];
            /** @description The price of every district of a city no zone names; empty: the shop delivers to its named districts only */
            rests: components["schemas"]["RestPriceDto"][];
        };
        OfferHandoverDto: {
            /**
             * @description The shop’s cheapest delivery fee; null: no zone, pickup only
             * @example 1000
             */
            deliveryFromXaf: number | null;
            /** @description Pickup in the shop: always offered */
            pickup: boolean;
            /** @description The shop’s zones, in its order */
            zones: components["schemas"]["HandoverZoneDto"][];
            /** @description The drawer « Recevoir le livre »: the price of each district (story 07-08) */
            grid: components["schemas"]["DistrictGridDto"];
            /** @description Where to collect (the shop’s public address) */
            pickupAddress: string | null;
            /** @example en face de la pharmacie, à l’étage */
            pickupNote: string | null;
            /**
             * Format: date
             * @description Orders paused today, up to and including this date; null: open
             * @example 2026-12-26
             */
            pausedUntil: string | null;
        };
        EditionLabelDto: {
            /** @example Présence Africaine */
            publisher: string | null;
            format: components["schemas"]["BookFormat"] | null;
            /** @example 1971 */
            publishedYear: number | null;
            /**
             * @description Only when another edition of the work has the same publisher, format and year: this one's ISBN-13, to tell them apart
             * @example 9782708701231
             */
            isbn?: string;
        };
        OfferDto: {
            /**
             * Format: uuid
             * @description The copy; `/books/{slug}?listing={listingId}` marks its row
             */
            listingId: string;
            store: components["schemas"]["CopyStoreDto"];
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 7500
             */
            priceXaf: number;
            condition: components["schemas"]["BookCondition"];
            /**
             * @description Available at this shop: on hand minus the copies a checkout holds (story 05-02); 1 reads « Dernier exemplaire »
             * @example 3
             */
            quantity: number;
            /** @description The copy's pictures in order: its photos (story 04-03), the first its main one, then its edition's cover when its seller kept it (story 15-01), each under the rules of `SearchItemDto.photoUrl`; empty: the web draws a cover */
            photos: string[];
            /** @description Whether the last of `photos` is the edition's cover its seller kept (story 15-01, review P2-4), not a photo of the copy: the web names it « Couverture de « titre » » */
            coverIncluded: boolean;
            /** @description « Table des matières » (story 11-05): the copy's photo of its table of contents, under the rules of `SearchItemDto.photoUrl`, never in `photos`; the page shows it last. null: none */
            tableOfContentsUrl: string | null;
            /** @description The shop's own words on the copy (« Défauts à signaler »), plain text (line breaks kept), never HTML; in the reader's language when translated (story 12-04: `Accept-Language` fr or en), the original always in `original`. null: no description */
            description: components["schemas"]["LocalizedDto"] | null;
            handover: components["schemas"]["OfferHandoverDto"];
            /**
             * @description The language (ISO 639-1) of the copy's printing (story 15-11); null: not given
             * @example fr
             */
            language: string | null;
            /**
             * @description The title of the copy's printing when it is the book's other title (story 15-12); null: the page's title
             * @example Houseboy
             */
            title: string | null;
            /** @description Only when the offers are of more than one edition: this copy's edition, to label it */
            edition?: components["schemas"]["EditionLabelDto"];
        };
        MatchedAliasDto: {
            /** @example Houseboy */
            title: string;
            /**
             * @description ISO 639-1
             * @example en
             */
            language: string;
        };
        BookCardDto: {
            /** @example ville-cruelle */
            slug: string;
            /** @example Ville cruelle */
            title: string;
            /** @example Eza Boto */
            author: string;
            /**
             * @description The card's picture (story 15-01): the edition cover of the cheapest counted copy whose edition has one (then the oldest), else the main photo (story 15-02) of the cheapest counted copy, under the rules of `SearchItemDto.photoUrl`; null: neither, the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /**
             * @description Whether `photoUrl` is the edition's cover (story 15-01), not a photo of a copy: the web then says nothing of a copy's photo
             * @example false
             */
            photoIsCover: boolean;
            /**
             * @description Distinct shops with a copy counted
             * @example 3
             */
            shopsCount: number;
            /**
             * @description The lowest price of the copies counted, whole CFA francs (XAF)
             * @example 2500
             */
            minPriceXaf: number;
            /** @description The book's other title the words matched, in another language than the book's (story 15-03), or the other title of a book that has two (story 15-12); null when the title shown says why it was found */
            matchedAlias: components["schemas"]["MatchedAliasDto"] | null;
            /**
             * @description ISO 639-1, the language of the title shown (story 15-12): a card names its only language when it is another; null: not given
             * @example fr
             */
            titleLanguage: string | null;
            /**
             * @description The languages (ISO 639-1) of the copies counted (story 15-11: one card per book, all its printings): the page's first, then by code
             * @example [
             *       "fr",
             *       "en"
             *     ]
             */
            languages: string[];
        };
        BookPageTitleDto: {
            /**
             * Format: uuid
             * @description For the admin's « Retirer ce titre »
             */
            id: string;
            /** @example Houseboy */
            title: string;
            /** @example en */
            language: string;
            /**
             * @description The linked catalogue book's page, while it has a copy on sale
             * @example houseboy
             */
            linkedSlug: string | null;
            /** @description Trusted fully by the search (an open source, a catalogue match, or two shops): the JSON-LD names it */
            fullWeight: boolean;
            /** @description The other title of the book itself (story 15-12): removing it makes it a book of its own again */
            separates: boolean;
        };
        BookPageDto: {
            /** @example les-impatientes */
            slug: string;
            /** @description The owner may join its title with another (story 15-16): a printing of the title at `slug` is in French or English and its author names somebody */
            joinable: boolean;
            /** @example Les Impatientes */
            title: string;
            /** @example Djaïli Amadou Amal */
            author: string;
            /**
             * @description The edition's ISBN-13, 13 digits
             * @example 9782708701231
             */
            isbn: string | null;
            /** @description null: not given (story 04-07): no tag, no « Du même rayon » */
            rayon: components["schemas"]["Rayon"] | null;
            /**
             * @description ISO 639-1, the language of every offer (with none, of the printing shown); null: they differ, or it is not given: no tag
             * @example fr
             */
            language: string | null;
            /** @description The canonical address per interface language: it moves only when a printing in that language appears or is deleted, never with the stock */
            addresses: components["schemas"]["BookAddressesDto"];
            /** @example Emmanuelle Collas */
            publisher: string | null;
            /** @example 2020 */
            publishedYear: number | null;
            format: components["schemas"]["BookFormat"] | null;
            /** @example 240 */
            pages: number | null;
            /** @description The work's summary, in the reader's language when translated (story 12-06); null when it has none */
            summary: components["schemas"]["LocalizedDto"] | null;
            /** @description The header picture and Open Graph image (story 15-01, the card rule): the edition cover of the cheapest offer whose edition has one, else the cheapest offer's main photo, under the rules of `SearchItemDto.photoUrl`; null: the web draws a cover */
            picture: string | null;
            /** @description `picture` is an edition cover: its credit, shown under it; null otherwise */
            coverCredit: components["schemas"]["CoverCreditDto"] | null;
            /** @description Every public copy in stock of the book (published, available stock above 0, i.e. on hand minus the copies a checkout holds, approved shop), every edition and shop, cheapest first then the oldest; not paged. Empty: no shop has it in stock */
            offers: components["schemas"]["OfferDto"][];
            /**
             * @description How many shops have an offer
             * @example 3
             */
            shopsCount: number;
            /**
             * @description The cheapest offer's price; null with none
             * @example 2500
             */
            minPriceXaf: number | null;
            /**
             * @description The dearest offer's price (story 16-01: the header's range); null with none
             * @example 7500
             */
            maxPriceXaf: number | null;
            /** @description Other books of the same rayon in stock, as cards (story 04-10: each book once, counted over all its copies in stock), the newest copy first; at most 8 */
            sameRayon: components["schemas"]["BookCardDto"][];
            /** @description « Paru en anglais sous le titre … » (story 15-03): the book's live titles in other languages, with the linked book's page while it is on sale; never machine-translated */
            otherTitles: components["schemas"]["BookPageTitleDto"][];
        };
        /** @enum {string} */
        SearchSort: "relevance" | "price-asc" | "price-desc" | "newest";
        SearchFacetCountDto: {
            /** @example NEW */
            value: string;
            /** @example 14 */
            count: number;
        };
        SearchFacetStoreDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
            /**
             * @description Books
             * @example 3
             */
            count: number;
        };
        SearchPriceRangeDto: {
            /** @example 1000 */
            min: number;
            /** @example 6500 */
            max: number;
        };
        SearchFacetsDto: {
            rayons: components["schemas"]["SearchFacetCountDto"][];
            conditions: components["schemas"]["SearchFacetCountDto"][];
            languages: components["schemas"]["SearchFacetCountDto"][];
            cities: components["schemas"]["SearchFacetCountDto"][];
            /** @description At most 30 shops, the most books first, plus the chosen one (`store`) even when it is not among them */
            stores: components["schemas"]["SearchFacetStoreDto"][];
            /**
             * @description How many shops have a copy the words match, listed or not: more than `stores` lists when it is capped
             * @example 8
             */
            storesTotal: number;
            /** @description null when nothing is left */
            price: components["schemas"]["SearchPriceRangeDto"] | null;
        };
        SearchResultsDto: {
            /**
             * @description The query as searched: trimmed, spaces collapsed; null for a filter alone
             * @example Oyono
             */
            query: string | null;
            /**
             * @description This page's number: the one asked for, or the one after the cursor's
             * @example 1
             */
            page: number;
            /** @example 24 */
            pageSize: number;
            /**
             * @description Books with a copy in stock that matches the words and every filter
             * @example 20
             */
            total: number;
            /**
             * @description Distinct shops among those copies
             * @example 9
             */
            shops: number;
            /** @description Pass as `after` for the page that follows; null on the last page */
            next: string | null;
            /** @description One per book, in the sort order (every order ends on the book id) */
            items: components["schemas"]["BookCardDto"][];
            /** @description For an address (a page number); null on a continued page (`after`) */
            facets: components["schemas"]["SearchFacetsDto"] | null;
        };
        SearchBookDto: {
            /** @example une-vie-de-boy */
            slug: string;
            /** @example Une vie de boy */
            title: string;
            /** @example Ferdinand Oyono */
            author: string;
        };
        StoreSummaryDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
            /** @example Bastos */
            district: string;
        };
        SearchItemDto: {
            /**
             * Format: uuid
             * @description The listing: `/books/{slug}?listing={listingId}` opens this copy
             */
            listingId: string;
            book: components["schemas"]["SearchBookDto"];
            store: components["schemas"]["StoreSummaryDto"];
            condition: components["schemas"]["BookCondition"];
            /**
             * @description The copy's picture: its main photo (story 15-02: the one its seller chose, else its first), else its edition's cover when its seller kept it (story 15-01); an uploaded image of the platform's Cloudinary cloud (https://res.cloudinary.com/<cloud>/image/upload/…), or a dev-seed file (/seed/listings/<name>.webp, development only), nothing else; null: the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /** @description Whether `photoUrl` is the edition's cover its seller kept (story 15-01, review P2-4), not a photo of the copy: the web then says nothing of a copy's photo */
            photoIsCover: boolean;
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 3000
             */
            priceXaf: number;
        };
        CopyResultsDto: {
            /**
             * @description The query as searched: trimmed, spaces collapsed; null for the shop alone
             * @example Oyono
             */
            query: string | null;
            /**
             * @description This page's number: the one asked for, or the one after the cursor's
             * @example 1
             */
            page: number;
            /** @example 24 */
            pageSize: number;
            /**
             * @description Copies in stock that match the words and every filter
             * @example 14
             */
            total: number;
            /** @description Pass as `after` for the page that follows; null on the last page */
            next: string | null;
            /** @description One per copy, in the sort order (every order ends on the listing id) */
            items: components["schemas"]["SearchItemDto"][];
        };
        SuggestAuthorDto: {
            /**
             * @description As the books spell it
             * @example Mongo Beti
             */
            name: string;
            /**
             * @description Distinct books of theirs in stock among the matches
             * @example 9
             */
            books: number;
            /**
             * @description Distinct shops that have them
             * @example 5
             */
            shops: number;
        };
        SuggestResultsDto: {
            /**
             * @description The query as searched: trimmed, spaces collapsed
             * @example mongo
             */
            query: string;
            /**
             * @description Books in stock that match: the full search's `total`
             * @example 9
             */
            total: number;
            /** @description The first 4 books of the full search, in its order */
            items: components["schemas"]["BookCardDto"][];
            /** @description Up to 2, most books first */
            authors: components["schemas"]["SuggestAuthorDto"][];
        };
        HomeBookDto: {
            /** @example les-impatientes */
            slug: string;
            /** @example Les Impatientes */
            title: string;
            /** @example Djaïli Amadou Amal */
            author: string;
        };
        HomeArrivalsDto: {
            /** @description True: every item's newest copy was published in the last 7 days (Africa/Douala calendar days, today included) and there are at least 4. False: the most recent books, whatever their week */
            thisWeek: boolean;
            /** @description Books in stock as cards (story 04-10: each book once, counted over all its copies in stock), dated by their newest copy, newest first, at most 12 */
            items: components["schemas"]["BookCardDto"][];
        };
        HomeStoreDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
            /** @example Bastos */
            district: string;
            /**
             * @description Copies in stock at this shop (always ≥ 1)
             * @example 12
             */
            inStock: number;
        };
        HomeDto: {
            /** @description Up to 6 books in stock, the day’s mix (Africa/Douala calendar day): at most 2 per shop while other shops can fill the shelf, titles in stock at several shops first, then those with a photo, the rest in a turn that changes each day */
            shelf: components["schemas"]["HomeBookDto"][];
            arrivals: components["schemas"]["HomeArrivalsDto"];
            /** @description A used copy in stock (one with a photo first), the example of « Le principe »: one copy, naming its shop (décidé par le propriétaire le 06/12/2026), opened at `/books/{slug}?listing={listingId}`; null when there is none */
            example: components["schemas"]["SearchItemDto"] | null;
            /** @description Up to 6 shops with copies in stock, in a turn that changes each Africa/Douala calendar day (not always the biggest) */
            stores: components["schemas"]["HomeStoreDto"][];
        };
        /**
         * @description One at most, by precedence: `MUCH_ASKED` (≥ 2 distinct buyers of paid orders in 30 days), `NEW` (first public copy within 14 days), `MANY_SHOPS` (in stock at ≥ 2 shops, `shopsCount` says how many); null when no signal holds
         * @enum {string}
         */
        DiscoverBadge: "MUCH_ASKED" | "NEW" | "MANY_SHOPS";
        DiscoverBookDto: {
            /** @example ville-cruelle */
            slug: string;
            /** @example Ville cruelle */
            title: string;
            /** @example Eza Boto */
            author: string;
            /**
             * @description The card's picture (story 15-01): the edition cover of the cheapest counted copy whose edition has one (then the oldest), else the main photo (story 15-02) of the cheapest counted copy, under the rules of `SearchItemDto.photoUrl`; null: neither, the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /**
             * @description Whether `photoUrl` is the edition's cover (story 15-01), not a photo of a copy: the web then says nothing of a copy's photo
             * @example false
             */
            photoIsCover: boolean;
            /**
             * @description Distinct shops with a copy counted
             * @example 3
             */
            shopsCount: number;
            /**
             * @description The lowest price of the copies counted, whole CFA francs (XAF)
             * @example 2500
             */
            minPriceXaf: number;
            /** @description The book's other title the words matched, in another language than the book's (story 15-03), or the other title of a book that has two (story 15-12); null when the title shown says why it was found */
            matchedAlias: components["schemas"]["MatchedAliasDto"] | null;
            /**
             * @description ISO 639-1, the language of the title shown (story 15-12): a card names its only language when it is another; null: not given
             * @example fr
             */
            titleLanguage: string | null;
            /**
             * @description The languages (ISO 639-1) of the copies counted (story 15-11: one card per book, all its printings): the page's first, then by code
             * @example [
             *       "fr",
             *       "en"
             *     ]
             */
            languages: string[];
            /** @description One at most, by precedence: `MUCH_ASKED` (≥ 2 distinct buyers of paid orders in 30 days), `NEW` (first public copy within 14 days), `MANY_SHOPS` (in stock at ≥ 2 shops, `shopsCount` says how many); null when no signal holds */
            badge: components["schemas"]["DiscoverBadge"] | null;
        };
        DiscoverRayonDto: {
            rayon: components["schemas"]["Rayon"];
            /** @description At most 6, by shops in stock, then the most recent arrival */
            books: components["schemas"]["DiscoverBookDto"][];
        };
        DiscoverDto: {
            /** @description « Les plus demandés »: at most 12 books in stock, by distinct buyers over 30 days, then shops in stock, then the newest first copy */
            popular: components["schemas"]["DiscoverBookDto"][];
            /** @description One shelf per rayon with books in stock, in the chips’ order */
            rayons: components["schemas"]["DiscoverRayonDto"][];
        };
        SitemapAddressesDto: {
            /** @example une-vie-de-boy */
            fr: string;
            /** @example houseboy */
            en: string;
        };
        BookSitemapEntryDto: {
            /** @example les-impatientes */
            slug: string;
            /** Format: date-time */
            updatedAt: string;
            addresses: components["schemas"]["SitemapAddressesDto"];
        };
        BookSitemapPageDto: {
            items: components["schemas"]["BookSitemapEntryDto"][];
            /** @description Pass it as `cursor` for the next page; null: no more */
            nextCursor: string | null;
        };
        /** @enum {string} */
        Locale: "fr" | "en";
        RegisterDto: {
            /** @example aicha@example.com */
            email: string;
            password: string;
            /** @example Aïcha Bello */
            name: string;
            locale?: components["schemas"]["Locale"];
            /** @description The box is ticked; anything but true is 400 TERMS_REQUIRED */
            acceptTerms: boolean;
            /** @description The terms version shown; not the current one: 409 TERMS_VERSION_CHANGED */
            termsVersion: string;
        };
        /** @enum {string} */
        UserRole: "READER" | "SELLER" | "ADMIN";
        SessionUserDto: {
            /** Format: uuid */
            id: string;
            /** @example Aïcha Bello */
            name: string;
            /** @example aicha@example.com */
            email: string;
            role: components["schemas"]["UserRole"];
            emailVerified: boolean;
            locale: components["schemas"]["Locale"] | null;
            termsAccepted: boolean;
        };
        LoginDto: {
            /** @example aicha@example.com */
            email: string;
            password: string;
        };
        ForgotPasswordDto: {
            /** @example aicha@example.com */
            email: string;
            locale?: components["schemas"]["Locale"];
        };
        ResetPasswordDto: {
            /** @description The token of the `/reset-password?token=` link */
            token: string;
            password: string;
        };
        ChangePasswordDto: {
            current?: string;
            new: string;
            locale?: components["schemas"]["Locale"];
        };
        PasswordChangedDto: {
            staysSignedIn: boolean;
        };
        ResendConfirmationDto: {
            locale?: components["schemas"]["Locale"];
        };
        ConfirmEmailDto: {
            /** @description The token of the `/confirm-email?token=` link */
            token: string;
        };
        /** @enum {string} */
        SocialProvider: "google" | "facebook";
        AccountDto: {
            /** Format: uuid */
            id: string;
            /** @example Aïcha Ngono */
            name: string;
            /** @example aicha@example.com */
            email: string;
            emailVerified: boolean;
            hasPassword: boolean;
            providers: components["schemas"]["SocialProvider"][];
            /** Format: date-time */
            memberSince: string;
            locale: components["schemas"]["Locale"] | null;
        };
        UpdateProfileDto: {
            /** @example Aïcha Ngono */
            name?: string;
            locale?: components["schemas"]["Locale"];
        };
        AcceptTermsDto: {
            /** @description The box is ticked; anything but true is 400 TERMS_REQUIRED */
            acceptTerms: boolean;
            /** @description The terms version shown; not the current one: 409 TERMS_VERSION_CHANGED */
            termsVersion: string;
        };
        DeleteAccountDto: {
            /**
             * @description The reader typed « SUPPRIMER » (/fr) or « DELETE » (/en), in capitals
             * @enum {string}
             */
            confirmation: "SUPPRIMER" | "DELETE";
            current?: string;
            locale?: components["schemas"]["Locale"];
        };
        DeviceSessionDto: {
            id: string;
            /** @example Chrome · Android */
            device: string | null;
            /** Format: date-time */
            lastUsedAt: string;
            /** Format: date-time */
            createdAt: string;
            current: boolean;
        };
        SocialProvidersDto: {
            providers: components["schemas"]["SocialProvider"][];
        };
        SocialPendingDto: {
            provider: components["schemas"]["SocialProvider"] | null;
            /** @description The address the provider gave (unverified), or the one typed */
            email: string | null;
        };
        SocialEmailDto: {
            /** @example aicha@example.com */
            email: string;
            locale?: components["schemas"]["Locale"];
        };
        SocialEmailConfirmDto: {
            /** @description The token of the `/complete-email?token=` link */
            token: string;
        };
        SocialSignedInDto: {
            /** @example /books/le-ventre-de-l-atlantique */
            next: string;
        };
        SecondFactorStatusDto: {
            /** @description An authenticator app is set up and confirmed */
            enrolled: boolean;
            /**
             * Format: date-time
             * @description Until when this session opens the guichet: 12 hours after the code, never beyond the session
             */
            validUntil: string | null;
        };
        SecondFactorSetupDto: {
            /** @description The new secret in base32, for typing into the app */
            secret: string;
            /** @example otpauth://totp/Binah%20Shelf:owner%40example.com?secret=…&issuer=Binah%20Shelf&algorithm=SHA1&digits=6&period=30 */
            otpauthUri: string;
        };
        SecondFactorCodeDto: {
            /**
             * @description The 6 digits the app shows
             * @example 123456
             */
            code: string;
        };
        SecondFactorEnrolledDto: {
            /** @description Shown once: never readable again */
            recoveryCodes: string[];
            /** Format: date-time */
            validUntil: string;
        };
        SecondFactorVerifyDto: {
            /** @example 123456 */
            code?: string;
            /**
             * @description One of the 10 recovery codes; spaces, dashes and case ignored
             * @example K7PQ-M3XZ9R
             */
            recoveryCode?: string;
        };
        SecondFactorVerifiedDto: {
            /** Format: date-time */
            validUntil: string;
            /** @description Recovery codes not used yet */
            recoveryCodesLeft: number;
        };
        ShelfItemDto: {
            /**
             * Format: uuid
             * @description The listing: `/books/{slug}?listing={listingId}` opens this copy
             */
            listingId: string;
            book: components["schemas"]["SearchBookDto"];
            condition: components["schemas"]["BookCondition"];
            /**
             * @description The copy's picture: its main photo (story 15-02: the one its seller chose, else its first), else its edition's cover when its seller kept it (story 15-01); an uploaded image of the platform's Cloudinary cloud (https://res.cloudinary.com/<cloud>/image/upload/…), or a dev-seed file (/seed/listings/<name>.webp, development only), nothing else; null: the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /** @description Whether `photoUrl` is the edition's cover its seller kept (story 15-01, review P2-4), not a photo of the copy: the web then says nothing of a copy's photo */
            photoIsCover: boolean;
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 3000
             */
            priceXaf: number;
            /** @description The copy's shop; null: the shop is not approved (pending, refused…), never named, and the copy is not in stock */
            store: components["schemas"]["StoreSummaryDto"] | null;
            /** @description At least one copy left at this shop (rule P3), in an approved shop; false: sold out, or its shop is not approved; the copy still opens its page */
            inStock: boolean;
            /** @description Its shop withdrew it (story 04-06): « Plus disponible », not in stock, and no page to buy it from; it stays on the reader's shelf */
            withdrawn: boolean;
            /**
             * @description The language of the copy's printing, as it is now (ISO 639-1, story 15-15); null: not given
             * @example en
             */
            language: string | null;
            /**
             * @description The price it dropped from (« Prix en baisse », struck through), until the reader has opened their shelf once since (`POST /shelf/price-drops/seen`); null: no drop to show
             * @example 9000
             */
            priceDropFromXaf: number | null;
        };
        ShelfDto: {
            /** @description The reader's kept copies, newest first; a sold-out one stays, `inStock: false`, and so does one of a shop no longer approved (`inStock: false`, `store: null`) */
            items: components["schemas"]["ShelfItemDto"][];
        };
        SeeDropsDto: {
            /** @description The kept copies whose « Prix en baisse » the shelf showed */
            listingIds: string[];
        };
        NoFieldsDto: Record<string, never>;
        NotificationPhoneDto: {
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /** Format: date-time */
            verifiedAt: string;
        };
        NotificationConsentDto: {
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /** Format: date-time */
            consentedAt: string;
            /** @description false when the reader verified another number since: nothing is sent until a new yes */
            current: boolean;
        };
        /** @enum {string} */
        NotificationPreferenceKind: "ORDER_TRACKING" | "SHELF_PRICE_DROP" | "SHELF_BACK_IN_STOCK" | "REQUEST_ANSWERED";
        NotificationKindDto: {
            kind: components["schemas"]["NotificationPreferenceKind"];
            /** @description No switch saved yet reads as off */
            enabled: boolean;
        };
        MyNotificationsDto: {
            /** @description null: no number verified within 30 days (or another account took it since) */
            phone: components["schemas"]["NotificationPhoneDto"] | null;
            /** @description null: the reader never said yes, or stopped everything */
            consent: components["schemas"]["NotificationConsentDto"] | null;
            /** @description The number answered « STOP » on WhatsApp: nothing is sent until the reader sends « START » */
            optedOut: boolean;
            /** @description The four kinds, always in the same order */
            kinds: components["schemas"]["NotificationKindDto"][];
        };
        SetNotificationKindDto: {
            kind: components["schemas"]["NotificationPreferenceKind"];
            enabled: boolean;
        };
        GiveNotificationConsentDto: {
            /**
             * Format: date-time
             * @description The shown number’s verifiedAt; the page always sends it
             */
            verifiedAt?: string;
        };
        /** @enum {string} */
        BookRequestStatus: "OPEN" | "FOUND" | "CLOSED";
        /** @enum {string} */
        RequestCondition: "NEW_ONLY" | "USED" | "ANY";
        RequestFoundDto: {
            /** @description How many shops of its city had it in stock, fitting, when it was found */
            shops: number;
            /** @description The lowest fitting price then, in XAF */
            priceXaf: number;
            /** @description The shop, when only one had it */
            shopName: string | null;
            /** @description Its copy’s condition, when only one shop had it */
            condition: components["schemas"]["BookCondition"] | null;
            /** @description The book’s page, for « Voir l’offre »; null once the book is gone */
            bookSlug: string | null;
        };
        PublicRequestDto: {
            /** Format: uuid */
            id: string;
            title: string;
            author: string | null;
            /** @description Shown as typed, never translated */
            details: string | null;
            city: components["schemas"]["City"];
            /** Format: date-time */
            createdAt: string;
            status: components["schemas"]["BookRequestStatus"];
            acceptedCondition: components["schemas"]["RequestCondition"];
            school: boolean;
            /** @description « moi aussi » count */
            supportCount: number;
            found: components["schemas"]["RequestFoundDto"] | null;
            /** @description The cover photo the reader sent, if any; never who sent it */
            photoUrl: string | null;
        };
        RequestCountsDto: {
            /** @description « Trouvés · N » of the city (or of every city) */
            found: number;
        };
        PublicRequestsDto: {
            items: components["schemas"]["PublicRequestDto"][];
            /** @description Pass it as `cursor` for the next page; null at the end */
            nextCursor: string | null;
            counts: components["schemas"]["RequestCountsDto"];
        };
        CreateRequestDto: {
            /**
             * @description Trimmed; no link, email, phone or HTML (story 14-02), years and tome numbers allowed
             * @example Le Monde s’effondre
             */
            title: string;
            city: components["schemas"]["City"];
            /**
             * @description « Auteur (si vous le connaissez) »: trimmed, blank is none; no link, email, phone or HTML
             * @example Mongo Beti
             */
            author?: string;
            /**
             * @description « Édition, ISBN ou précision »: trimmed, blank is none; years and tome numbers allowed, no contact
             * @example Édition CLÉ, 1956
             */
            details?: string;
            /**
             * @description « État accepté »: NEW_ONLY a new copy, USED a second-hand one, ANY either
             * @default ANY
             */
            acceptedCondition: components["schemas"]["RequestCondition"];
            /**
             * @description « Programme scolaire »
             * @default false
             */
            school: boolean;
            /**
             * @description The book picked among the suggestions (its `slug`, as `/v1/search/suggest` gives it): the request turns FOUND by itself when a shop of its city has it in stock
             * @example le-monde-s-effondre
             */
            bookSlug?: string;
            /**
             * Format: uuid
             * @description « Une photo de la couverture ? »: the reader’s confirmed upload (`/v1/request-photos`), one per request
             */
            photoId?: string;
        };
        /**
         * @description « En rayon » or on order: answers of 11-05 only; null since 11-09
         * @enum {string}
         */
        AnswerAvailability: "IN_SHOP" | "ORDER_7_DAYS" | "ORDER_15_DAYS";
        ListingCopyDto: {
            /**
             * Format: uuid
             * @description The listing: `/books/{slug}?listing={listingId}` opens this copy
             */
            listingId: string;
            book: components["schemas"]["SearchBookDto"];
            condition: components["schemas"]["BookCondition"];
            /**
             * @description The copy's picture: its main photo (story 15-02: the one its seller chose, else its first), else its edition's cover when its seller kept it (story 15-01); an uploaded image of the platform's Cloudinary cloud (https://res.cloudinary.com/<cloud>/image/upload/…), or a dev-seed file (/seed/listings/<name>.webp, development only), nothing else; null: the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /** @description Whether `photoUrl` is the edition's cover its seller kept (story 15-01, review P2-4), not a photo of the copy: the web then says nothing of a copy's photo */
            photoIsCover: boolean;
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 3000
             */
            priceXaf: number;
            /** @description The copy's shop; null: the shop is not approved (pending, refused…), never named, and the copy is not in stock */
            store: components["schemas"]["StoreSummaryDto"] | null;
            /** @description At least one copy left at this shop (rule P3), in an approved shop; false: sold out, or its shop is not approved; the copy still opens its page */
            inStock: boolean;
            /** @description Its shop withdrew it (story 04-06): « Plus disponible », not in stock, and no page to buy it from; it stays on the reader's shelf */
            withdrawn: boolean;
            /**
             * @description The language of the copy's printing, as it is now (ISO 639-1, story 15-15); null: not given
             * @example en
             */
            language: string | null;
        };
        RequestAnswerDto: {
            /** @example Page 237 */
            shopName: string;
            /**
             * @description The price answered (the copy’s when it was published)
             * @example 5500
             */
            priceXaf: number;
            /** Format: date-time */
            answeredAt: string;
            /** @description The copy’s condition; null for an answer of 11-01 */
            condition: components["schemas"]["BookCondition"] | null;
            /** @description « En rayon » or on order: answers of 11-05 only; null since 11-09 */
            availability: components["schemas"]["AnswerAvailability"] | null;
            /** @description Story 11-09 review: the answer is a copy put on sale; with `copy` null, that copy is deleted (« Plus disponible »), not an answer of before (« Prix proposé ») */
            byCopy: boolean;
            /** @description Story 11-09: the copy the shop put on sale, as it is now (`inStock`, `withdrawn`); null for an answer of before, or once the copy is deleted */
            copy: components["schemas"]["ListingCopyDto"] | null;
        };
        MyRequestDto: {
            /** Format: uuid */
            id: string;
            title: string;
            author: string | null;
            /** @description Shown as typed, never translated */
            details: string | null;
            city: components["schemas"]["City"];
            /** Format: date-time */
            createdAt: string;
            status: components["schemas"]["BookRequestStatus"];
            acceptedCondition: components["schemas"]["RequestCondition"];
            school: boolean;
            /** @description « moi aussi » count */
            supportCount: number;
            found: components["schemas"]["RequestFoundDto"] | null;
            /** @description The cover photo the reader sent, if any; never who sent it */
            photoUrl: string | null;
            /** Format: date-time */
            expiresAt: string;
            answers: components["schemas"]["RequestAnswerDto"][];
        };
        SupportedRequestDto: {
            /** Format: uuid */
            id: string;
            title: string;
            author: string | null;
            /** @description Shown as typed, never translated */
            details: string | null;
            city: components["schemas"]["City"];
            /** Format: date-time */
            createdAt: string;
            status: components["schemas"]["BookRequestStatus"];
            acceptedCondition: components["schemas"]["RequestCondition"];
            school: boolean;
            /** @description « moi aussi » count */
            supportCount: number;
            found: components["schemas"]["RequestFoundDto"] | null;
            /** @description The cover photo the reader sent, if any; never who sent it */
            photoUrl: string | null;
            /** @description Answers by a copy only (`byCopy`), oldest first; never an answer of before */
            answers: components["schemas"]["RequestAnswerDto"][];
        };
        MyRequestsDto: {
            /** @description Newest first; hidden ones left out */
            items: components["schemas"]["MyRequestDto"][];
            /** @description The reader’s own open requests (never « moi aussi » on them) */
            ownOpenIds: string[];
            /** @description The requests the reader supports, open, found or closed; newest « moi aussi » first, 100 at most */
            supported: components["schemas"]["SupportedRequestDto"][];
            /** @description The requests still open the reader said « moi aussi » to (« vous aussi ») */
            supportedIds: string[];
        };
        RequestSupportDto: {
            supportCount: number;
            supportedByMe: boolean;
        };
        SellerRequestBookDto: {
            slug: string;
            title: string;
            author: string;
        };
        MySellerAnswerDto: {
            /** @description Its copy’s price as it is now (story 11-09 review), as the reader sees it; the price recorded for an answer of before or once the copy is deleted */
            priceXaf: number;
            condition: components["schemas"]["BookCondition"] | null;
            availability: components["schemas"]["AnswerAvailability"] | null;
            /** Format: date-time */
            answeredAt: string;
            /**
             * Format: uuid
             * @description Story 11-09: the copy the shop published to answer it; null: an answer of before (« Mettre en vente » still offered)
             */
            copyId: string | null;
        };
        SellerRequestDto: {
            /** Format: uuid */
            id: string;
            title: string;
            author: string | null;
            /** @description « Édition, ISBN ou précision », shown as typed */
            details: string | null;
            city: components["schemas"]["City"];
            /** Format: date-time */
            createdAt: string;
            /** @description « Demandé N fois » (story 11-09): its reader and every « moi aussi » */
            readers: number;
            acceptedCondition: components["schemas"]["RequestCondition"];
            /** @description « Programme scolaire » */
            school: boolean;
            /** @description Story 11-09 review: a shop’s copy found it already (« Trouvé »): still answerable by a second shop, never a new demand */
            found: boolean;
            /** @description The green dot: the caller’s shop has published a copy of this book before (« vous l’avez déjà eu en stock »); never another shop’s history */
            onMyShelves: boolean;
            /** @description The price the studio opens with after « Je l’ai » (story 11-09): the median of the book’s offers in stock, rounded down to 100 F; null: none (an empty field). A hint: the shop’s price is free */
            suggestedPriceXaf: number | null;
            book: components["schemas"]["SellerRequestBookDto"] | null;
            /** @description Whether the caller’s shop answered it already */
            answeredByMe: boolean;
            /** @description Whether the caller already reported it (« Signaler », story 11-05): the button stays « Signalée » */
            reportedByMe: boolean;
            /** @description The price of the caller’s answer, in XAF; null before it answered */
            myPriceXaf: number | null;
            myAnswer: components["schemas"]["MySellerAnswerDto"] | null;
        };
        SellerRequestCountsDto: {
            popular: number;
            mineShelves: number;
            school: number;
            answered: number;
        };
        SellerRequestsDto: {
            /** @description The open requests of the shop’s city in the tab, most wanted first (then newest), at most 100 */
            items: components["schemas"]["SellerRequestDto"][];
            counts: components["schemas"]["SellerRequestCountsDto"];
            /** @description The shop’s city: « On cherche · Yaoundé » */
            city: components["schemas"]["City"];
        };
        SellerRequestsCountDto: {
            /** @description Open requests of the city posted since the shop last opened « Demandes », the ones it answered left out */
            fresh: number;
        };
        HomePlaceDto: {
            city: components["schemas"]["City"];
            /**
             * @description The district of their last delivery address; null when the city comes from a request
             * @example Bastos
             */
            district: string | null;
        };
        HomeGreetingDto: {
            /**
             * @description The first word of the account's name
             * @example Aïcha
             */
            firstName: string;
            /**
             * @description Today in Douala (YYYY-MM-DD): the web words it in the reader’s language
             * @example 2026-11-27
             */
            today: string;
            /** @description Null: no delivery address and no request yet (owner decision 6) */
            place: components["schemas"]["HomePlaceDto"] | null;
        };
        HomePickDto: {
            /** @example ville-cruelle */
            slug: string;
            /** @example Ville cruelle */
            title: string;
            /** @example Eza Boto */
            author: string;
            /**
             * @description The card's picture (story 15-01): the edition cover of the cheapest counted copy whose edition has one (then the oldest), else the main photo (story 15-02) of the cheapest counted copy, under the rules of `SearchItemDto.photoUrl`; null: neither, the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /**
             * @description Whether `photoUrl` is the edition's cover (story 15-01), not a photo of a copy: the web then says nothing of a copy's photo
             * @example false
             */
            photoIsCover: boolean;
            /**
             * @description Distinct shops with a copy counted
             * @example 3
             */
            shopsCount: number;
            /**
             * @description The lowest price of the copies counted, whole CFA francs (XAF)
             * @example 2500
             */
            minPriceXaf: number;
            /** @description The book's other title the words matched, in another language than the book's (story 15-03), or the other title of a book that has two (story 15-12); null when the title shown says why it was found */
            matchedAlias: components["schemas"]["MatchedAliasDto"] | null;
            /**
             * @description ISO 639-1, the language of the title shown (story 15-12): a card names its only language when it is another; null: not given
             * @example fr
             */
            titleLanguage: string | null;
            /**
             * @description The languages (ISO 639-1) of the copies counted (story 15-11: one card per book, all its printings): the page's first, then by code
             * @example [
             *       "fr",
             *       "en"
             *     ]
             */
            languages: string[];
            /**
             * @description The share of the reader’s signals the book meets (signals met ÷ signals, owner decision « only if honest »)
             * @example 96
             */
            matchPercent: number;
        };
        /** @enum {string} */
        OrderStatus: "PENDING_PAYMENT" | "PAYMENT_EXPIRED" | "CANCELLED" | "PAID" | "ACCEPTED" | "READY_FOR_HANDOVER" | "HANDED_OVER";
        /**
         * @description Livraison or Retrait à la boutique; never a carrier
         * @enum {string}
         */
        HandoverMode: "CUSTOMER_PICKUP" | "SELLER_DELIVERY";
        OrderPickupWindowDto: {
            /**
             * @description The day, in Douala
             * @example 2026-12-12
             */
            day: string;
            /**
             * @description ISO weekday of `day` (1 = Monday)
             * @example 6
             */
            weekday: number;
            /**
             * @description Start, minutes since midnight
             * @example 540
             */
            from: number;
            /**
             * @description End, minutes since midnight
             * @example 720
             */
            to: number;
        };
        HomeOrderTileDto: {
            /**
             * @description For « Suivre → », the order’s page
             * @example BNH-2611-0042
             */
            ref: string;
            status: components["schemas"]["OrderStatus"];
            /**
             * @description The order’s first book
             * @example Ville cruelle
             */
            title: string;
            /**
             * @description Its language as ordered (ISO 639-1, story 15-15); null: none was kept
             * @example en
             */
            language: string | null;
            /**
             * @description How many other books the order holds
             * @example 0
             */
            otherBooks: number;
            /** @example Page 237 */
            storeName: string;
            /** @description Livraison or Retrait à la boutique; never a carrier */
            mode: components["schemas"]["HandoverMode"];
            /** @description Delivery: the delay as data (12-08); null on a pickup or an old row */
            delay: components["schemas"]["DeliveryDelay"] | null;
            /** @description Delivery: the delay as frozen in French, shown only when `delay` is null */
            delayLabel: string | null;
            /** @description Pickup: the half-day chosen, as data */
            pickupWindow: components["schemas"]["OrderPickupWindowDto"] | null;
            /** @description Pickup: the half-day as frozen in French, shown only when `pickupWindow` is null */
            pickupSlot: string | null;
        };
        HomeFoundRequestTileDto: {
            /** @example Le Monde s’effondre */
            title: string;
            /** @example 2 */
            shops: number;
            /**
             * @description The lowest price found, whole CFA francs
             * @example 5500
             */
            priceXaf: number;
            /** @description The book’s page, when the request names a book; else the web opens the reader’s requests */
            bookSlug: string | null;
        };
        HomeShelfTileDto: {
            /** @example 12 */
            count: number;
            /**
             * @description Drops not seen yet on /shelf
             * @example 1
             */
            drops: number;
            /**
             * @description The latest drop’s book; null: no drop, the count alone
             * @example Americanah
             */
            dropTitle: string | null;
            /**
             * @description The dropped copy’s language now (ISO 639-1, story 15-15); null: not given, or no drop
             * @example en
             */
            dropLanguage: string | null;
            /** @example 7500 */
            dropPriceXaf: number | null;
        };
        HomeCityTileDto: {
            city: components["schemas"]["City"];
            /**
             * @description Approved shops of the city
             * @example 3
             */
            shops: number;
            /**
             * @description A shop open now by its pickup hours; null: none
             * @example Page 237
             */
            openShopName: string | null;
            /** @example page-237 */
            openShopSlug: string | null;
        };
        HomeTilesDto: {
            onItsWay: components["schemas"]["HomeOrderTileDto"] | null;
            foundRequest: components["schemas"]["HomeFoundRequestTileDto"] | null;
            /** @description Null: nothing on the shelf */
            shelf: components["schemas"]["HomeShelfTileDto"] | null;
            /** @description Null: no city, or no shop in it */
            city: components["schemas"]["HomeCityTileDto"] | null;
        };
        HomeBookRefDto: {
            /** @example les-impatientes */
            slug: string;
            /** @example Les Impatientes */
            title: string;
        };
        HomeSimilarDto: {
            /** @description The reader’s latest bought or kept book */
            because: components["schemas"]["HomeBookRefDto"];
            books: components["schemas"]["BookCardDto"][];
        };
        /**
         * @description The tastes the reader chose
         * @enum {string}
         */
        ReaderTaste: "ROMANS" | "SCOLAIRE" | "JEUNESSE" | "BUSINESS" | "BD_MANGAS" | "RELIGION" | "ESSAIS" | "ENGLISH" | "USED";
        HomeShopDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
            /**
             * @description Its copies in stock published this week (the last 7 days in Douala)
             * @example 14
             */
            arrivals: number;
        };
        ConnectedHomeDto: {
            greeting: components["schemas"]["HomeGreetingDto"];
            /**
             * @description Copies on the reader’s shelf (« Mon étagère · 12 »)
             * @example 12
             */
            shelfCount: number;
            /** @description Empty when the reader gave no signal yet (or nothing matches): the web asks for their tastes */
            picks: components["schemas"]["HomePickDto"][];
            /** @description Whether the reader gave any signal (tastes, shelf, orders, books opened) */
            hasSignals: boolean;
            tiles: components["schemas"]["HomeTilesDto"];
            /** @description Null: no bought or kept book, or nothing like it in stock */
            similar: components["schemas"]["HomeSimilarDto"] | null;
            /** @description The tastes the reader chose */
            tastes: components["schemas"]["ReaderTaste"][];
            shops: components["schemas"]["HomeShopDto"][];
        };
        PutTastesDto: {
            /**
             * @example [
             *       "ROMANS",
             *       "USED"
             *     ]
             */
            tastes: components["schemas"]["ReaderTaste"][];
        };
        TastesDto: {
            tastes: components["schemas"]["ReaderTaste"][];
        };
        RecordViewDto: {
            /** @example les-impatientes */
            bookSlug: string;
        };
        PostIdeaDto: {
            /** @example Pouvoir réserver un livre pour samedi */
            text: string;
            /**
             * @description The path of the site it was sent from: no host
             * @example /help
             */
            page?: string;
        };
        IdeaSentDto: {
            /** Format: uuid */
            id: string;
        };
        IdeaAuthorDto: {
            /**
             * @description First name and initial; null when the account is deleted
             * @example Aïcha N.
             */
            name: string | null;
            /** @description The account was deleted: the guichet shows « Compte supprimé » */
            deleted: boolean;
        };
        IdeaDto: {
            /** Format: uuid */
            id: string;
            /** @description Shown as plain text, never as HTML or a link */
            text: string;
            /** @example /help */
            page: string | null;
            /**
             * @description The author's role when it was sent
             * @enum {string}
             */
            role: "READER" | "SELLER" | "ADMIN";
            /**
             * @description The author's language when it was sent; never translated
             * @enum {string|null}
             */
            locale: "fr" | "en" | null;
            author: components["schemas"]["IdeaAuthorDto"];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            readAt: string | null;
        };
        IdeaListDto: {
            /** @description Unread first, then read; newest first in each */
            items: components["schemas"]["IdeaDto"][];
            /** @description Unread ideas, for the tab count */
            unreadCount: number;
        };
        IdeaUnreadCountDto: {
            /** @description Unread ideas, for the tab count */
            unreadCount: number;
        };
        /** @enum {string} */
        ModeratedShopStatus: "APPROVED" | "SUSPENDED";
        AdminShopDto: {
            /** Format: uuid */
            id: string;
            /** @example Librairie Le Baobab */
            name: string;
            /** @example librairie-le-baobab */
            slug: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            /**
             * @description Null without owner, or once the account is deleted
             * @example Aïcha N.
             */
            owner: string | null;
            status: components["schemas"]["ModeratedShopStatus"];
            /** @description Its copies on sale (published) */
            publishedCount: number;
            /** Format: date-time */
            suspendedAt: string | null;
        };
        AdminShopListDto: {
            /** @description By name */
            items: components["schemas"]["AdminShopDto"][];
            /** @description Pass it as `cursor` for the next page; null on the last */
            nextCursor: string | null;
        };
        ShopModerationReasonDto: {
            /** @example Vend des copies piratées. */
            reason: string;
        };
        ShopStandingDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["ModeratedShopStatus"];
            /** Format: date-time */
            suspendedAt: string | null;
        };
        /** @enum {string} */
        ModeratedListingStatus: "PUBLISHED" | "REMOVED";
        AdminListingRemovalDto: {
            /** @example Photos d’un autre exemplaire. */
            reason: string;
            /** Format: date-time */
            removedAt: string;
        };
        AdminListingDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["ModeratedListingStatus"];
            /** @example Ville cruelle */
            title: string;
            /** @example Mongo Beti */
            author: string | null;
            /**
             * @description The book page’s slug (« Voir sur la fiche »)
             * @example ville-cruelle
             */
            bookSlug: string;
            /** @example Feuillets */
            shopName: string;
            /** @example feuillets */
            shopSlug: string;
            condition: components["schemas"]["BookCondition"];
            /** @example 4300 */
            priceXaf: number;
            /** @description Its main photo */
            photoUrl: string | null;
            /** @description Null unless removed */
            removal: components["schemas"]["AdminListingRemovalDto"] | null;
        };
        AdminListingListDto: {
            /** @description Newest first */
            items: components["schemas"]["AdminListingDto"][];
            /** @description Pass it as `cursor` for the next page; null on the last */
            nextCursor: string | null;
        };
        ListingModerationReasonDto: {
            /** @example Photos d’un autre exemplaire. */
            reason: string;
        };
        /**
         * @description REMOVED, or the status it went back to
         * @enum {string}
         */
        ListingStatus: "DRAFT" | "PUBLISHED" | "WITHDRAWN" | "REMOVED";
        ModeratedListingDto: {
            /** Format: uuid */
            id: string;
            /** @description REMOVED, or the status it went back to */
            status: components["schemas"]["ListingStatus"];
        };
        /** @enum {string} */
        ListingReportReason: "OTHER_COPY_PHOTOS" | "MISLEADING_CONDITION" | "PIRATED" | "OTHER";
        ReportReasonCountDto: {
            reason: components["schemas"]["ListingReportReason"];
            /** @example 2 */
            count: number;
        };
        ReportNoteDto: {
            reason: components["schemas"]["ListingReportReason"];
            /** @description As the reader typed it: plain text, never HTML */
            note: string;
            /**
             * @description First name and initial; null when the account is deleted. Never shown to the seller
             * @example Aïcha N.
             */
            reporter: string | null;
        };
        ReportedCopyDto: {
            /** Format: uuid */
            listingId: string;
            /** @description Its status now: WITHDRAWN once its shop withdrew it (« retiré par la boutique »), REMOVED if the owner already did */
            status: components["schemas"]["ListingStatus"];
            title: string;
            author: string | null;
            bookSlug: string;
            shopName: string;
            shopSlug: string;
            condition: components["schemas"]["BookCondition"];
            /** @example 4300 */
            priceXaf: number;
            /** @description Its main photo, else the edition’s cover its seller kept */
            photoUrl: string | null;
            /** @description Its photos in order, for the thumbnails */
            photos: string[];
            /**
             * @description Open reports on the copy
             * @example 3
             */
            count: number;
            /** @description Each reason given, with how many readers gave it, the most given first */
            reasons: components["schemas"]["ReportReasonCountDto"][];
            /** @description The notes readers added, oldest first */
            notes: components["schemas"]["ReportNoteDto"][];
            /**
             * Format: date-time
             * @description The first open report
             */
            since: string;
            /**
             * Format: date-time
             * @description The last open report
             */
            lastAt: string;
        };
        ReportedCopyListDto: {
            /** @description One row per copy with open reports, the oldest first */
            items: components["schemas"]["ReportedCopyDto"][];
            /** @description How many copies have open reports, all of them (items stop at 200) */
            total: number;
        };
        /** @enum {string} */
        ListingReportOutcome: "REMOVED" | "DISMISSED";
        ReportsClosedDto: {
            /** Format: uuid */
            listingId: string;
            outcome: components["schemas"]["ListingReportOutcome"];
            /** @example 3 */
            closed: number;
        };
        PostListingReportDto: {
            /** @example OTHER_COPY_PHOTOS */
            reason: components["schemas"]["ListingReportReason"];
            /**
             * @description Plain text, trimmed; required (1 to 300 characters) for OTHER, optional otherwise
             * @example La couverture n’est pas celle de cette édition
             */
            note?: string;
        };
        ListingReportSentDto: {
            /** Format: uuid */
            id: string;
        };
        /**
         * @description The reasons the reader may open now; empty for the shop and while one is open
         * @enum {string}
         */
        DisputeReason: "NOT_HANDED_OVER" | "CODE_CONTESTED" | "WRONG_BOOK" | "CONDITION_NOT_AS_DESCRIBED" | "DAMAGED_OR_PAGES_MISSING" | "MISSING_BOOK";
        DisputeItemDto: {
            /** Format: uuid */
            id: string;
            title: string;
            /**
             * @description The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept
             * @example en
             */
            language: string | null;
            author: string;
            quantity: number;
            unitPriceXaf: number;
            photoUrl: string | null;
            /**
             * Format: date-time
             * @description The shop’s view only: its picking tick (story 07-07)
             */
            pickedAt: string | null;
            /** @description The shop’s view only: the copy’s own photos today */
            copyPhotos: string[];
        };
        /** @enum {string} */
        DisputeStatus: "OPEN" | "SHOP_ANSWERED" | "RESOLVED" | "ESCALATED" | "DECIDED";
        /** @enum {string} */
        DisputeOutcome: "REFUND_ALL" | "REFUND_ITEMS" | "NO_REFUND";
        /** @enum {string} */
        DisputeOutcomeBy: "SHOP" | "OWNER";
        /** @enum {string} */
        DisputeEscalatedBy: "READER" | "SHOP" | "SYSTEM";
        /** @enum {string} */
        DisputeSide: "READER" | "SHOP" | "OWNER" | "SYSTEM";
        /** @enum {string} */
        DisputeEntryKind: "OPENED" | "MESSAGE" | "DISAGREE" | "REFUND_AGREED" | "PROPOSED_RESOLVED" | "RESOLVED" | "ESCALATED" | "DECIDED";
        /** @enum {string} */
        DisputeDisagreeReason: "BOOK_AS_DESCRIBED" | "CHECKED_AT_HANDOVER" | "NOT_THIS_SHOP_BOOK" | "OTHER";
        DisputeEntryDto: {
            /** Format: uuid */
            id: string;
            side: components["schemas"]["DisputeSide"];
            kind: components["schemas"]["DisputeEntryKind"];
            /** @description OPENED, MESSAGE and DISAGREE only */
            text: string | null;
            disagreeReason: components["schemas"]["DisputeDisagreeReason"] | null;
            /** @description REFUND_AGREED: the lines refunded */
            itemIds: string[];
            /** @description Shown to the order’s parties only */
            photos: string[];
            /** Format: date-time */
            createdAt: string;
            /** @description Written by the caller’s side */
            mine: boolean;
            /** @description The author’s account was deleted since: « Compte supprimé » */
            authorDeleted: boolean;
        };
        DisputeDetailDto: {
            /** Format: uuid */
            id: string;
            reason: components["schemas"]["DisputeReason"];
            status: components["schemas"]["DisputeStatus"];
            itemIds: string[];
            outcome: components["schemas"]["DisputeOutcome"] | null;
            refundItemIds: string[];
            outcomeBy: components["schemas"]["DisputeOutcomeBy"] | null;
            escalatedBy: components["schemas"]["DisputeEscalatedBy"] | null;
            /** Format: date-time */
            openedAt: string;
            /** Format: date-time */
            shopAnsweredAt: string | null;
            /**
             * Format: date-time
             * @description « Marquer comme résolu » by the shop: the reader confirms
             */
            shopProposedResolvedAt: string | null;
            /** Format: date-time */
            resolvedAt: string | null;
            /** Format: date-time */
            escalatedAt: string | null;
            /**
             * Format: date-time
             * @description The owner’s decision (story 09-05)
             */
            decidedAt: string | null;
            /** @description The owner’s reason, as written (story 09-05) */
            decisionReason: string | null;
            /**
             * Format: date-time
             * @description From when a party may ask for Binah Shelf’s help
             */
            escalatesFrom: string;
            canEscalate: boolean;
            entries: components["schemas"]["DisputeEntryDto"][];
        };
        DisputeViewDto: {
            orderRef: string;
            storeName: string;
            /** @description The reasons the reader may open now; empty for the shop and while one is open */
            openable: components["schemas"]["DisputeReason"][];
            items: components["schemas"]["DisputeItemDto"][];
            dispute: components["schemas"]["DisputeDetailDto"] | null;
        };
        OpenDisputeDto: {
            /** @description One of the closed list (rule R4); no OTHER */
            reason: components["schemas"]["DisputeReason"];
            /** @example La couverture est déchirée et il manque les pages 40 à 48. */
            text: string;
            /** @description The order lines concerned; every line for NOT_HANDED_OVER and CODE_CONTESTED (ignored), the only one of a one-book order when left out */
            itemIds?: string[];
            /** @description Ready uploads of the caller’s own, sent after the handover */
            photoIds?: string[];
        };
        DisputeMessageDto: {
            text: string;
            /** @description Ready uploads of the caller’s own, sent after the handover */
            photoIds?: string[];
        };
        RefundDisputeDto: {
            itemIds: string[];
        };
        DisagreeDisputeDto: {
            reason: components["schemas"]["DisputeDisagreeReason"];
            text: string;
            /** @description Ready uploads of the caller’s own, sent after the handover */
            photoIds?: string[];
        };
        /** @enum {string} */
        RatingTag: "WELL_PACKED" | "ON_TIME" | "AS_DESCRIBED" | "COURTEOUS";
        MyRatingDto: {
            /** @description Null for the shop’s rating of a reader */
            stars: number | null;
            tags: components["schemas"]["RatingTag"][];
            comment: string | null;
            /** Format: date-time */
            sentAt: string;
            /** @description Public now: both sides rated, or the window is over */
            published: boolean;
            /**
             * Format: date-time
             * @description When it becomes (or became) public
             */
            publishAt: string;
            /** @description Binah Shelf hid the comment; the stars stay */
            hidden: boolean;
            /** @description The shop’s answer to the comment */
            reply: string | null;
        };
        OrderRatingDto: {
            /** @description The caller may send a rating now */
            open: boolean;
            /**
             * Format: date-time
             * @description The end of the window; null before the handover
             */
            until: string | null;
            /**
             * @description The reader’s side: the name a public rating is signed with, null when their name cannot be published (« Un lecteur »); null for the shop
             * @example Aïcha N.
             */
            signature: string | null;
            mine: components["schemas"]["MyRatingDto"] | null;
        };
        SendShopRatingDto: {
            stars: number;
            tags: ("WELL_PACKED" | "ON_TIME" | "AS_DESCRIBED")[];
            /** @description Public once published; empty is none */
            comment?: string;
        };
        RatingTagCountDto: {
            tag: components["schemas"]["RatingTag"];
            count: number;
        };
        ReceivedTagsDto: {
            /** @description Null under 3 shops */
            tags: components["schemas"]["RatingTagCountDto"][] | null;
        };
        SendReaderRatingDto: {
            tags: ("ON_TIME" | "COURTEOUS")[];
        };
        RatingSummaryDto: {
            /**
             * @description (Σ stars + 4 × 5) / (readers + 5), one decimal
             * @example 4.4
             */
            mean: number;
            /** @example 3 */
            raters: number;
        };
        SellerRatingDto: {
            /** Format: uuid */
            id: string;
            /**
             * @description Null when deleted, or when the name cannot be published
             * @example Aïcha N.
             */
            author: string | null;
            authorDeleted: boolean;
            /** @description Null under 3 readers */
            stars: number | null;
            comment: string;
            /**
             * Format: date
             * @description The day of publication in Douala
             * @example 2027-01-09
             */
            at: string;
            reply: string | null;
            /** @description A dispute refunded the whole order */
            refundGranted: boolean;
            /** @example BNH-0712-0001 */
            orderRef: string;
        };
        SellerRatingsDto: {
            summary: components["schemas"]["RatingSummaryDto"] | null;
            tags: components["schemas"]["RatingTagCountDto"][];
            items: components["schemas"]["SellerRatingDto"][];
            next: string | null;
        };
        ReplyRatingDto: {
            text: string;
        };
        PublicRatingDto: {
            /** Format: uuid */
            id: string;
            /**
             * @description Null when deleted, or when the name cannot be published
             * @example Aïcha N.
             */
            author: string | null;
            authorDeleted: boolean;
            /** @description Null under 3 readers */
            stars: number | null;
            comment: string;
            /**
             * Format: date
             * @description The day of publication in Douala
             * @example 2027-01-09
             */
            at: string;
            reply: string | null;
            /** @description A dispute refunded the whole order */
            refundGranted: boolean;
        };
        StoreRatingsDto: {
            /** @description Null under 3 readers */
            summary: components["schemas"]["RatingSummaryDto"] | null;
            /** @description Empty under 3 readers */
            tags: components["schemas"]["RatingTagCountDto"][];
            /** @description Published comments, newest first, 10 a page */
            items: components["schemas"]["PublicRatingDto"][];
            /** @description Pass it as `cursor`; null on the last page */
            next: string | null;
        };
        HideRatingDto: {
            reason: string;
        };
        HiddenRatingDto: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            hiddenAt: string;
        };
        /** @enum {string} */
        CartLineState: "OK" | "LOW" | "SOLD_OUT" | "WITHDRAWN";
        CartLineDto: {
            copy: components["schemas"]["ListingCopyDto"];
            quantity: number;
            /** @description On hand − held now (story 05-02): the order holds them only when it is created; 0 when withdrawn */
            available: number;
            state: components["schemas"]["CartLineState"];
        };
        CartDto: {
            /** @description The shop of every line, with its city; null: the cart is empty, or its shop is no longer approved */
            store: components["schemas"]["CopyStoreDto"] | null;
            /** @description Oldest line first */
            items: components["schemas"]["CartLineDto"][];
            /**
             * @description Σ current price × quantity of the lines still available (available > 0), whole CFA francs (XAF), computed by the API
             * @example 13000
             */
            booksXaf: number;
            /**
             * @description « Frais de service » the reader pays on those books at the rates of now (story 08-03), whole CFA francs: what `POST /v1/orders` sends back as `serviceFeeXaf`
             * @example 1690
             */
            serviceFeeXaf: number;
            /**
             * @description `booksXaf + serviceFeeXaf`: the total before delivery
             * @example 14690
             */
            totalBeforeDeliveryXaf: number;
            /**
             * @description Copies in the cart (Σ quantity): the navigation's bag count
             * @example 2
             */
            count: number;
            /** @description « Aussi chez »: at most 4 other copies in stock of the cart's shop, none already in the cart, cheapest first then the newest; empty with no approved shop */
            suggestions: components["schemas"]["ListingCopyDto"][];
        };
        CartCountDto: {
            /**
             * @description Copies in the cart (Σ quantity)
             * @example 2
             */
            count: number;
        };
        PutCartItemDto: {
            /** @example 1 */
            quantity: number;
        };
        CheckoutZoneDto: {
            /**
             * Format: uuid
             * @description Changes whenever the seller saves the zones again
             */
            id: string;
            /**
             * @description « Reste de Yaoundé » for the rest of a city
             * @example Bastos, Nlongkak
             */
            label: string;
            /** @description Empty for the rest of a city */
            districts: string[];
            restOfCity: boolean;
            city: components["schemas"]["City"];
            delay: components["schemas"]["DeliveryDelay"];
            /** @example 1000 */
            feeXaf: number;
        };
        CheckoutDistrictPriceDto: {
            /**
             * @description In the seller’s words
             * @example Nlongkak
             */
            district: string;
            city: components["schemas"]["City"];
            /**
             * Format: uuid
             * @description What `POST /v1/orders` sends as `zoneId` for this district
             */
            zoneId: string;
            delay: components["schemas"]["DeliveryDelay"];
            /** @example 1000 */
            feeXaf: number;
        };
        CheckoutRestPriceDto: {
            city: components["schemas"]["City"];
            /** Format: uuid */
            zoneId: string;
            delay: components["schemas"]["DeliveryDelay"];
            /** @example 2000 */
            feeXaf: number;
        };
        CheckoutGridDto: {
            /** @description Sorted by name (accents and case ignored) */
            districts: components["schemas"]["CheckoutDistrictPriceDto"][];
            rests: components["schemas"]["CheckoutRestPriceDto"][];
        };
        CheckoutSlotDto: {
            /**
             * @description What `POST /v1/orders` sends back as `pickupSlot`
             * @example 2026-12-12-am
             */
            key: string;
            /** @example Samedi 12 déc. · 9 h – 12 h */
            label: string;
            /** @example 2026-12-12 */
            date: string;
            weekday: number;
            today: boolean;
            /** @description Minutes from midnight, Douala */
            from: number;
            /** @description Minutes from midnight, Douala */
            to: number;
        };
        CheckoutPickupDto: {
            /** @example Rue 1.839, Bastos */
            address: string | null;
            /** @example Bastos */
            district: string;
            /** @example en face de la pharmacie */
            note: string | null;
            /** @description The next 3 open half-days; none: the shop sets no hours, pickup is not offered */
            slots: components["schemas"]["CheckoutSlotDto"][];
        };
        CheckoutPauseDto: {
            /**
             * @description The last day of the pause
             * @example 2026-12-26
             */
            until: string;
            note: string | null;
        };
        CheckoutOptionsDto: {
            zones: components["schemas"]["CheckoutZoneDto"][];
            grid: components["schemas"]["CheckoutGridDto"];
            pickup: components["schemas"]["CheckoutPickupDto"];
            /** @description Orders paused today: no « Payer » */
            paused: components["schemas"]["CheckoutPauseDto"] | null;
        };
        SavedAddressDto: {
            /** Format: uuid */
            id: string;
            /** @example Maison */
            label: string;
            /** @example Aïcha N. */
            recipientName: string;
            /** @example +237690123456 */
            phone: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            /** @example Rue 1.839, portail bleu */
            addressLine: string;
            landmark: string | null;
        };
        CheckoutDto: {
            cart: components["schemas"]["CartDto"];
            /** @description Null: the cart is empty, or its shop is no longer approved */
            options: components["schemas"]["CheckoutOptionsDto"] | null;
            addresses: components["schemas"]["SavedAddressDto"][];
        };
        OrderShopDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
            /** @example Bastos */
            district: string;
            /** @description Its address and landmark as its seller writes them today (« Retrait à la boutique ») */
            address: string | null;
        };
        OrderCoverDto: {
            /** @example Les Impatientes */
            title: string;
            /** @example Djaïli Amadou Amal */
            author: string;
            photoUrl: string | null;
        };
        OrderSummaryDto: {
            /** @example BNH-2611-0482 */
            ref: string;
            status: components["schemas"]["OrderStatus"];
            mode: components["schemas"]["HandoverMode"];
            store: components["schemas"]["OrderShopDto"];
            /**
             * @description Its books’ titles, as bought
             * @example [
             *       "Les Impatientes",
             *       "Petit Pays"
             *     ]
             */
            titles: string[];
            /**
             * @description Each title’s language as ordered (story 15-15), in the order of `titles`; null: none was kept
             * @example [
             *       "fr",
             *       null
             *     ]
             */
            languages: (string | null)[];
            /** @description Up to 3 covers */
            covers: components["schemas"]["OrderCoverDto"][];
            /**
             * @description How many copies
             * @example 3
             */
            count: number;
            /** @example 14000 */
            totalXaf: number;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            holdExpiresAt: string;
        };
        OrderCountsDto: {
            all: number;
            active: number;
            received: number;
        };
        OrderListDto: {
            items: components["schemas"]["OrderSummaryDto"][];
            /** @description Pass it as `cursor` for the older orders; null when there are none */
            nextCursor: string | null;
            counts: components["schemas"]["OrderCountsDto"];
            /**
             * Format: date-time
             * @description When the reader’s first order was placed (« 7 commandes depuis mars »); null without any
             */
            since: string | null;
        };
        AddressInputDto: {
            /** @example Aïcha N. */
            name: string;
            /**
             * @description A Cameroon number, as typed: normalised to E.164 by the API (`+237`, then 9 digits starting with 6 or 2)
             * @example 6 90 12 34 56
             */
            phone: string;
            /**
             * @description « Maison » when left out
             * @example Maison
             */
            label?: string;
            /**
             * @description One of the chosen zone’s districts, or any for « Reste de <ville> »
             * @example Bastos
             */
            district: string;
            /** @example Rue 1.839, portail bleu */
            addressLine: string;
            /**
             * @description « Repère pour trouver la maison »
             * @example après la pharmacie
             */
            landmark?: string;
        };
        RecipientInputDto: {
            /** @example Aïcha N. */
            name: string;
            /**
             * @description A Cameroon number, as typed: normalised to E.164 by the API (`+237`, then 9 digits starting with 6 or 2)
             * @example 6 90 12 34 56
             */
            phone: string;
        };
        PlaceOrderDto: {
            /**
             * Format: uuid
             * @description The same key again answers the same order, never a second one
             */
            idempotencyKey: string;
            /** @description Two modes (story 07-08): the shop delivers itself, or the reader picks up */
            mode: components["schemas"]["HandoverMode"];
            /**
             * @description The fee the page showed for this choice: another fee now is 409 HANDOVER_CHANGED
             * @example 1000
             */
            feeXaf: number;
            /**
             * @description The books total the page showed (the cart’s `booksXaf`): another total now (a line or a price changed) is 409 CART_CHANGED, never charged
             * @example 13000
             */
            booksXaf: number;
            /**
             * @description The service fee the page showed (the cart’s `serviceFeeXaf`): another fee now is 409 SERVICE_FEE_CHANGED, never charged
             * @example 1690
             */
            serviceFeeXaf: number;
            /**
             * @description The cart the page showed: its lines as `listingId:quantity:language` (the copy’s `language`, `-` when null), sorted, comma-separated. Another cart now (a line swapped, even at the same total, or a language corrected) is 409 CART_CHANGED. The form without the language (`listingId:quantity`), of a page opened before story 15-15, is still accepted
             * @example 00000000-0000-4000-8000-000000000001:1:fr,00000000-0000-4000-8000-000000000002:2:-
             */
            cartKey: string;
            /**
             * @description « En payant, vous acceptez les conditions… »: must be true
             * @enum {boolean}
             */
            acceptTerms: true;
            /**
             * Format: uuid
             * @description Delivery: the zone, from `GET /v1/checkout`
             */
            zoneId?: string;
            /**
             * Format: uuid
             * @description Delivery: one of the reader’s saved addresses (or `address`)
             */
            addressId?: string;
            /** @description Delivery: a new address, saved with the order (or `addressId`) */
            address?: components["schemas"]["AddressInputDto"];
            /**
             * @description Pickup: a slot’s `key`, from `GET /v1/checkout`
             * @example 2026-12-12-am
             */
            pickupSlot?: string;
            /** @description Pickup: who comes, and their phone */
            recipient?: components["schemas"]["RecipientInputDto"];
        };
        OrderItemDto: {
            /**
             * Format: uuid
             * @description The copy; null once its shop deleted it
             */
            listingId: string | null;
            quantity: number;
            /**
             * @description The price paid per copy, whole CFA francs (XAF)
             * @example 6500
             */
            unitPriceXaf: number;
            /** @example Les Impatientes */
            title: string;
            /** @example Djaïli Amadou Amal */
            author: string;
            /** @example Emmanuelle Collas · broché · 2020 */
            editionLabel: string | null;
            isbn: string | null;
            /**
             * @description The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept
             * @example en
             */
            language: string | null;
            condition: components["schemas"]["BookCondition"];
            /** @description Under the rules of `SearchItemDto.photoUrl`; null: the web draws a cover */
            photoUrl: string | null;
        };
        OrderHandoverDto: {
            /**
             * @description Delivery: the zone
             * @example Bastos, Nlongkak
             */
            zoneLabel: string | null;
            /**
             * @description Delivery: the delay promised
             * @example Demain
             */
            delayLabel: string | null;
            /** @example Aïcha N. */
            recipientName: string;
            /** @example +237690123456 */
            recipientPhone: string;
            /** @example Bastos */
            district: string | null;
            /** @example Rue 1.839, portail bleu */
            addressLine: string | null;
            /** @example après la pharmacie */
            landmark: string | null;
            /**
             * @description Pickup: the shop’s address then
             * @example Rue 1.839, Bastos · en face de la pharmacie
             */
            pickupAddress: string | null;
            /**
             * @description Pickup: the half-day chosen
             * @example Samedi 12 déc. · 9 h – 12 h
             */
            pickupSlot: string | null;
            /** @description Delivery: the delay promised, as data */
            delay: components["schemas"]["DeliveryDelay"] | null;
            /** @description Delivery: the city whose rest the zone covered; null for a zone of named districts */
            restOfCity: components["schemas"]["City"] | null;
            /** @description Pickup: the half-day chosen, as data */
            pickupWindow: components["schemas"]["OrderPickupWindowDto"] | null;
        };
        OrderHistoryDto: {
            /** @description Null for the order’s creation */
            from: components["schemas"]["OrderStatus"] | null;
            to: components["schemas"]["OrderStatus"];
            /** Format: date-time */
            at: string;
        };
        OrderContactDto: {
            /**
             * @description The shop’s number, digits only (no `+`): `https://wa.me/<whatsapp>`
             * @example 237699123456
             */
            whatsapp: string;
        };
        /** @enum {string} */
        OrderTimelineStepKey: "PAID" | "ACCEPTED" | "READY_FOR_HANDOVER" | "HANDED_OVER";
        /**
         * @description `current`: where the order stands (none once handed over); `upcoming`: not reached, shown muted
         * @enum {string}
         */
        OrderTimelineStepState: "done" | "current" | "upcoming";
        OrderTimelineStepDto: {
            key: components["schemas"]["OrderTimelineStepKey"];
            /** @description `current`: where the order stands (none once handed over); `upcoming`: not reached, shown muted */
            state: components["schemas"]["OrderTimelineStepState"];
            /**
             * Format: date-time
             * @description When the step was reached; null while upcoming, or on an order older than its column
             */
            at: string | null;
        };
        /** @enum {string} */
        OrderTimelineEndStatus: "CANCELLED" | "PAYMENT_EXPIRED";
        OrderTimelineEndDto: {
            status: components["schemas"]["OrderTimelineEndStatus"];
            /** Format: date-time */
            at: string | null;
        };
        OrderTimelineDto: {
            /** @description Paid, accepted, ready, handed over; empty when the order ended unpaid */
            steps: components["schemas"]["OrderTimelineStepDto"][];
            end: components["schemas"]["OrderTimelineEndDto"] | null;
        };
        OrderDto: {
            /** @example BNH-0712-0001 */
            ref: string;
            status: components["schemas"]["OrderStatus"];
            mode: components["schemas"]["HandoverMode"];
            store: components["schemas"]["OrderShopDto"];
            items: components["schemas"]["OrderItemDto"][];
            /** @example 13000 */
            booksXaf: number;
            /** @example 0 */
            deliveryFeeXaf: number;
            /**
             * @description « Frais de service » this reader pays (story 08-03), as computed when the order was placed; 0 on an order of before
             * @example 1690
             */
            serviceFeeXaf: number;
            /**
             * @description `booksXaf + deliveryFeeXaf + serviceFeeXaf`: what the reader pays
             * @example 14690
             */
            totalXaf: number;
            /**
             * Format: date-time
             * @description The copies are held until then, unless paid (15 minutes after the order)
             */
            holdExpiresAt: string;
            /** Format: date-time */
            createdAt: string;
            /** @description Null for an order of story 07-01 (collected at the shop, no snapshot) */
            handover: components["schemas"]["OrderHandoverDto"] | null;
            /** @description Its statuses, oldest first (story 07-05) */
            history: components["schemas"]["OrderHistoryDto"][];
            /** @description The shop’s WhatsApp (story 11-08): only once it accepted the order (`ACCEPTED`, `READY_FOR_HANDOVER`) and while it is approved with a phone; null otherwise */
            contact: components["schemas"]["OrderContactDto"] | null;
            /**
             * @description The 4-digit code the reader gives at handover (story 09-01): only on the reader’s own order while READY_FOR_HANDOVER; null before and after. Never on a seller or admin route
             * @example 0427
             */
            handoverCode: string | null;
            /** @description New codes the reader may still ask (story 09-03): only while READY_FOR_HANDOVER; null before and after */
            handoverCodeRenewalsLeft: number | null;
            /** @description The shop’s wrong codes blocked this code (story 09-03): the reader asks a new one. False unless READY_FOR_HANDOVER */
            handoverBlocked: boolean;
            /**
             * Format: date-time
             * @description When the shop checked the code (story 09-01), or the owner confirmed the handover (story 09-03); null until HANDED_OVER
             */
            handedOverAt: string | null;
            /** @description The owner confirmed the handover by hand (story 09-03): « Remise confirmée par Binah Shelf » */
            handedOverByAdmin: boolean;
            timeline: components["schemas"]["OrderTimelineDto"];
        };
        RestoredLineDto: {
            /** Format: uuid */
            listingId: string;
            quantity: number;
        };
        UnavailableLineDto: {
            /** Format: uuid */
            listingId: string | null;
            /** @example Petit Pays */
            title: string;
            /**
             * @description The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept
             * @example en
             */
            language: string | null;
        };
        BackToCartDto: {
            added: components["schemas"]["RestoredLineDto"][];
            unavailable: components["schemas"]["UnavailableLineDto"][];
        };
        SellerOrderRowDto: {
            /** @example BNH-2711-0501 */
            ref: string;
            /** @description PAID (« À accepter »), ACCEPTED (« À préparer »), READY_FOR_HANDOVER (« À remettre ») or HANDED_OVER (« Remis cette semaine ») */
            status: components["schemas"]["OrderStatus"];
            /**
             * @description Copies in the order (sum of the quantities)
             * @example 2
             */
            itemCount: number;
            /**
             * @example [
             *       "Les Impatientes",
             *       "Petit Pays"
             *     ]
             */
            titles: string[];
            /**
             * @description Each title’s language as ordered (story 15-15), in the order of `titles`; null: none was kept
             * @example [
             *       "fr",
             *       null
             *     ]
             */
            languages: (string | null)[];
            /**
             * @description The recipient’s first name and the initial of their last name
             * @example Joël T.
             */
            buyer: string;
            /**
             * @description Delivery: the buyer’s district; null for a pickup
             * @example Nlongkak
             */
            district: string | null;
            /**
             * @description « Pour vous » (story 08-03): what the shop receives of the order, never the reader’s total
             * @example 9000
             */
            payoutXaf: number;
            mode: components["schemas"]["HandoverMode"];
            /**
             * @description Delivery: the delay promised; pickup: the half-day chosen
             * @example Demain
             */
            handoverLabel: string | null;
            /** @description Delivery: the delay promised, as data */
            delay: components["schemas"]["DeliveryDelay"] | null;
            /** @description Pickup: the half-day chosen, as data */
            pickupWindow: components["schemas"]["OrderPickupWindowDto"] | null;
            /**
             * Format: date-time
             * @description The shop answers by then (« réponse sous 2 h »): a countdown only, nothing happens after it. Null only for an order not paid through `markPaid`
             */
            acceptBy: string | null;
            /**
             * Format: date-time
             * @description When the shop accepted it; null while « À accepter »
             */
            acceptedAt: string | null;
            /**
             * Format: date-time
             * @description When the shop checked the reader’s code (story 09-01); null until HANDED_OVER
             */
            handedOverAt: string | null;
            /** @description A reader’s dispute is open on it (story 09-04): the « Litige » chip */
            disputeOpen: boolean;
        };
        SellerOrderCountsDto: {
            /**
             * @description « À accepter »: paid, not yet accepted
             * @example 1
             */
            toAccept: number;
            /**
             * @description « À préparer »: accepted, not yet ready
             * @example 2
             */
            toPrepare: number;
            /**
             * @description « À remettre » (story 09-01): ready, waiting for the reader’s code
             * @example 1
             */
            toHandOver: number;
            /**
             * @description « Remis cette semaine » (story 09-01): handed over in the last 7 days
             * @example 3
             */
            handedOver: number;
        };
        SellerOrdersDto: {
            /** @description PAID, by `acceptBy` (the nearest deadline first) */
            toAccept: components["schemas"]["SellerOrderRowDto"][];
            /** @description ACCEPTED, the earliest accepted first */
            toPrepare: components["schemas"]["SellerOrderRowDto"][];
            /** @description READY_FOR_HANDOVER (story 09-01), the earliest ready first */
            toHandOver: components["schemas"]["SellerOrderRowDto"][];
            /** @description HANDED_OVER in the last 7 days (story 09-01), the latest first */
            handedOver: components["schemas"]["SellerOrderRowDto"][];
            /** @description The lanes’ full counts (each list shows at most 100) */
            counts: components["schemas"]["SellerOrderCountsDto"];
            /**
             * @description The hours a shop has to accept a paid order (`ORDER_ACCEPT_HOURS`), the lane title names them
             * @example 2
             */
            acceptHours: number;
        };
        SellerParcelItemDto: {
            /**
             * Format: uuid
             * @description The order line, the id `PUT …/items/{itemId}/picked` takes
             */
            id: string;
            /** @example Les Impatientes */
            title: string;
            /**
             * @description The copy's language as ordered (ISO 639-1, story 15-15); null: none was kept
             * @example en
             */
            language: string | null;
            /** @example Djaïli Amadou Amal */
            author: string;
            /** @example Emmanuelle Collas, 2020 */
            editionLabel: string | null;
            condition: components["schemas"]["BookCondition"];
            /** @example 1 */
            quantity: number;
            /** @example 4500 */
            unitPriceXaf: number;
            photoUrl: string | null;
            /**
             * @description The seller’s « Votre référence » of the copy, when it still exists; never shown to a reader
             * @example rayon Jeunesse, étagère 2
             */
            shelfRef: string | null;
            /**
             * Format: date-time
             * @description When the shop ticked it as in hand; null: not yet
             */
            pickedAt: string | null;
        };
        SellerParcelBuyerDto: {
            /**
             * @description The recipient’s full name, as given at checkout
             * @example Mireille Tchouta
             */
            name: string;
            /**
             * @description Delivery: the buyer’s district; null for a pickup
             * @example Etoa-Meki
             */
            district: string | null;
            /** @description Delivery: the address line */
            addressLine: string | null;
            /**
             * @description Delivery: the landmark
             * @example immeuble jaune après la boulangerie
             */
            landmark: string | null;
            /**
             * @description E.164. Only once the shop has accepted the order (ACCEPTED, READY_FOR_HANDOVER, owner’s decision of 12/12/2026); null before, and on an order with no recipient phone
             * @example +237690123456
             */
            phone: string | null;
            /**
             * @description « 4e commande chez vous »: this buyer’s paid orders at this shop up to this one
             * @example 4
             */
            nthOrder: number;
        };
        SellerParcelMoneyDto: {
            /** @example 11800 */
            booksXaf: number;
            /**
             * @description The delivery fee, 0 for a pickup; no fee on it (rule A1)
             * @example 2000
             */
            deliveryFeeXaf: number;
            /**
             * @description The part of the service fee this shop bears (story 08-03), as kept on the order; 0: no line to show
             * @example 0
             */
            shopFeeXaf: number;
            /**
             * @description « Pour vous, après la remise »: `booksXaf + deliveryFeeXaf − shopFeeXaf`
             * @example 13800
             */
            payoutXaf: number;
        };
        SellerParcelDto: {
            /** @example BNH-2611-0469 */
            ref: string;
            /** @description PAID, ACCEPTED, READY_FOR_HANDOVER or HANDED_OVER */
            status: components["schemas"]["OrderStatus"];
            mode: components["schemas"]["HandoverMode"];
            /**
             * @description The shop’s name as the order froze it (story 11-08: « ici Page 237 » in the WhatsApp message)
             * @example Page 237
             */
            shopName: string;
            /**
             * @description Copies in the order (sum of the quantities)
             * @example 3
             */
            itemCount: number;
            /**
             * @description Delivery: the delay promised; pickup: the half-day chosen
             * @example Demain
             */
            handoverLabel: string | null;
            /** @description Delivery: the delay promised, as data */
            delay: components["schemas"]["DeliveryDelay"] | null;
            /** @description Pickup: the half-day chosen, as data */
            pickupWindow: components["schemas"]["OrderPickupWindowDto"] | null;
            /** @description Pickup: the shop’s address as the order froze it */
            pickupAddress: string | null;
            /** Format: date-time */
            paidAt: string | null;
            /**
             * Format: date-time
             * @description The answer deadline while PAID
             */
            acceptBy: string | null;
            /** Format: date-time */
            acceptedAt: string | null;
            /**
             * Format: date-time
             * @description When « Colis prêt » was tapped
             */
            readyAt: string | null;
            /**
             * Format: date-time
             * @description When the shop checked the reader’s code (story 09-01), or the owner confirmed the handover (story 09-03); null until HANDED_OVER
             */
            handedOverAt: string | null;
            /** @description The owner confirmed the handover by hand (story 09-03): « Remise confirmée par Binah Shelf » */
            handedOverByAdmin: boolean;
            /** @description The code is blocked after 3 locks (story 09-03): « Le client doit demander un nouveau code. » until the reader renews it. Never the code */
            handoverBlocked: boolean;
            /** @description The order’s timeline, the same as the reader’s (story 09-02) */
            timeline: components["schemas"]["OrderTimelineDto"];
            items: components["schemas"]["SellerParcelItemDto"][];
            buyer: components["schemas"]["SellerParcelBuyerDto"];
            money: components["schemas"]["SellerParcelMoneyDto"];
        };
        PickItemDto: {
            /**
             * @description true: in hand; false: not yet
             * @example true
             */
            picked: boolean;
        };
        HandOverDto: {
            /**
             * @description The reader’s handover code, exactly four digits
             * @example 0427
             */
            code: string;
        };
        /**
         * @description Why. « + »: RESTOCK_RECEIVED « Réassort reçu », COUNT_ERROR « Erreur de comptage ». « − »: SOLD_IN_SHOP « Vendu en boutique », DAMAGED « Abîmé, retiré de la vente », LOST « Perdu », COUNT_ERROR. A reason of the other sign is refused
         * @enum {string}
         */
        StockReason: "RESTOCK_RECEIVED" | "COUNT_ERROR" | "SOLD_IN_SHOP" | "DAMAGED" | "LOST";
        CreateStockMovementDto: {
            /**
             * @description The change of the on-hand quantity: a whole number, not 0; the result stays within 0–999
             * @example -1
             */
            delta: number;
            /** @description Why. « + »: RESTOCK_RECEIVED « Réassort reçu », COUNT_ERROR « Erreur de comptage ». « − »: SOLD_IN_SHOP « Vendu en boutique », DAMAGED « Abîmé, retiré de la vente », LOST « Perdu », COUNT_ERROR. A reason of the other sign is refused */
            reason: components["schemas"]["StockReason"];
            /**
             * @description « Note », trimmed, 1–200 characters; empty is none; null is refused
             * @example Vendu au comptoir
             */
            note?: string;
            /**
             * @description The quantity the seller saw: the change lands only if the stock still holds it (409 STOCK_CHANGED otherwise), so a double tap or a stale screen never moves it twice
             * @example 1
             */
            expectedQuantity: number;
        };
        /** @enum {string} */
        StockMovementType: "OPENING_BALANCE" | "RESTOCK" | "MANUAL_ADJUSTMENT" | "DAMAGE" | "LOSS" | "RESERVATION" | "RESERVATION_RELEASE" | "SALE" | "RETURN" | "CANCELLATION" | "ADMIN_CORRECTION";
        StockMovementDto: {
            /** Format: uuid */
            id: string;
            type: components["schemas"]["StockMovementType"];
            /** @enum {string|null} */
            reason: "RESTOCK_RECEIVED" | "COUNT_ERROR" | "SOLD_IN_SHOP" | "DAMAGED" | "LOST" | null;
            /** @example -1 */
            delta: number;
            /** @example 0 */
            quantityAfter: number;
            /** @example Vendu au comptoir */
            note: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        StockCorrectionDto: {
            /** Format: uuid */
            listingId: string;
            /** @example 0 */
            quantity: number;
            movement: components["schemas"]["StockMovementDto"];
        };
        StockAuthorDto: {
            /** @description The account was deleted: no name is given */
            deleted: boolean;
            /**
             * @description The account's name; absent for a deleted account
             * @example Awa Ndzié
             */
            name?: string;
        };
        StockHistoryLineDto: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            listingId: string;
            type: components["schemas"]["StockMovementType"];
            /** @enum {string|null} */
            reason: "RESTOCK_RECEIVED" | "COUNT_ERROR" | "SOLD_IN_SHOP" | "DAMAGED" | "LOST" | null;
            /** @example couverture déchirée */
            note: string | null;
            /**
             * @description The change of the on-hand quantity; 0 for a line that moves only what is held
             * @example -1
             */
            delta: number;
            /**
             * @description The change of the held quantity (story 05-02): +n a hold (RESERVATION), −n its release or expiry (RESERVATION_RELEASE) and a sale (SALE); 0 for every other line
             * @example 0
             */
            heldDelta: number;
            /**
             * @description The on-hand quantity after it
             * @example 0
             */
            quantityAfter: number;
            /** @description Set only on a seller's correction or an opening balance; null otherwise (the backfilled opening balances, a hold, a sale: never a buyer's name) */
            author: components["schemas"]["StockAuthorDto"] | null;
        };
        StockHistoryPageDto: {
            items: components["schemas"]["StockHistoryLineDto"][];
            /** @description Pass it as `cursor` for the older lines; null when there are none */
            next: string | null;
        };
        StockSummaryDto: {
            /**
             * @description « Stock bas »: published copies with a threshold above 0, some on hand, and available stock (on hand − held) at or below the threshold
             * @example 2
             */
            low: number;
            /**
             * @description « Épuisés »: published copies with nothing on hand
             * @example 1
             */
            soldOut: number;
            /**
             * @description « Réservés »: copies with some held for a checkout, whatever their status
             * @example 3
             */
            reserved: number;
            /**
             * @description « exemplaires »: copies on hand over the published listings (sum of `quantity`), copies held for a checkout included
             * @example 412
             */
            copies: number;
            /**
             * @description « titres »: published listings
             * @example 186
             */
            titles: number;
            /**
             * @description « valeur »: sum of `priceXaf × quantity` over the published listings, copies held for a checkout included, whole XAF
             * @example 1984000
             */
            valueXaf: number;
        };
        StockThresholdDto: {
            /**
             * @description « Stock bas » once available stock is at or below it; 0 = never an alert. A whole number, 0–99
             * @example 3
             */
            threshold: number;
        };
        /**
         * @description LOW « Stock bas »; SOLD_OUT « Épuisé »; IN_STOCK; OFF_SALE (a draft or a withdrawn copy)
         * @enum {string}
         */
        StockState: "LOW" | "SOLD_OUT" | "IN_STOCK" | "OFF_SALE";
        StockThresholdResultDto: {
            /** Format: uuid */
            listingId: string;
            /** @example 3 */
            lowStockThreshold: number;
            /** @description LOW « Stock bas »; SOLD_OUT « Épuisé »; IN_STOCK; OFF_SALE (a draft or a withdrawn copy) */
            stockState: components["schemas"]["StockState"];
        };
        OtherRequestDto: {
            /** @example BNH-1512-0001 */
            orderRef: string;
            /**
             * @description OPEN: its request may still go through. RECEIVED: its money came.
             * @enum {string}
             */
            state: "OPEN" | "RECEIVED";
        };
        PayOrderDto: {
            /**
             * @description Read only for a number neither MTN nor Orange is known to own: any other number says its operator.
             * @enum {string}
             */
            operator: "MTN" | "ORANGE";
            /**
             * @description The paying number, 9 digits from 6 (spaces and a +237 prefix are dropped).
             * @example 671731430
             */
            msisdn: string;
            /** @description Required `true` when the operator is Orange: the payer read that they dial a code within 3 minutes. */
            consent?: boolean;
            /** @description « Payer quand même » (story 08-11): a request identical to an earlier one is meant. Ignored when nothing asks for it. */
            confirmDuplicate?: boolean;
            /** @description With `confirmDuplicate`: the other order’s request exactly as the reader was shown it. */
            confirmOther?: components["schemas"]["OtherRequestDto"];
        };
        PaymentDialDto: {
            /**
             * @description ASKING: the operator has not answered yet. OPEN: dial `code`. OVER: the time is over. NONE: no usable code was given.
             * @enum {string}
             */
            step: "ASKING" | "OPEN" | "OVER" | "NONE";
            /** @description The USSD code to dial, digits, `*` and `#` only; set in OPEN only. */
            code: string | null;
            /** @description Whole seconds left to dial, on the server’s clock; set in OPEN only. */
            secondsLeft: number | null;
        };
        PaymentDuplicateDto: {
            /**
             * @description WAIT: this number may be tried again in `secondsLeft`. READY: it may be, once confirmed. CLOSED: the reservation ends too soon for that.
             * @enum {string}
             */
            step: "WAIT" | "READY" | "CLOSED";
            /** @description Whole seconds left of the wait, on the server’s clock; set in WAIT only. */
            secondsLeft: number | null;
            /** @description The reservation still leaves time to pay with another number. */
            canPayOther: boolean;
            /** @description Whole seconds left of the reservation, on the server’s clock: when the page reads again, whatever the phone’s date. */
            holdSecondsLeft: number | null;
            /** @description Whole seconds during which this payment’s number can still be asked (the reservation less its operator’s minimum): when the page reads again. */
            askSecondsLeft: number | null;
            /** @description Whole seconds during which an Orange number can still be asked; 0: « another number » can only be an MTN one. */
            orangeSecondsLeft: number | null;
            /** @description Another order of the reader’s with the same request, else null. */
            other: components["schemas"]["OtherRequestDto"] | null;
        };
        PaymentDto: {
            /**
             * Format: uuid
             * @description The order’s payment: the same one answers a replay.
             */
            paymentId: string;
            /**
             * @description REFUND_DUE: the money came, but the order could no longer be paid: it is owed back to the reader.
             * @enum {string}
             */
            state: "WAITING_PHONE" | "PAID" | "FAILED" | "CHECKING" | "REFUND_DUE";
            /**
             * @description Why it failed (state FAILED), else null.
             * @enum {string|null}
             */
            failure: "REFUSED" | "DUPLICATE" | "BAD_NUMBER" | "UNAVAILABLE" | null;
            /** @enum {string} */
            operator: "MTN" | "ORANGE";
            /**
             * @description The paying number (the reader’s own).
             * @example 671731430
             */
            msisdn: string;
            /** @description Whole CFA francs asked. */
            amountXaf: number;
            /** @description The order can no longer be paid (expired, cancelled, or its reservation is over): a request still on the phone must not be confirmed. */
            orderEnded: boolean;
            /** @description An Orange payment awaiting its payer (WAITING_PHONE): what to show of the code; else null. */
            dial: components["schemas"]["PaymentDialDto"] | null;
            /** @description A payment refused as a probable duplicate (failure DUPLICATE), its order not ended: when the same number may be tried again; else null. */
            duplicate: components["schemas"]["PaymentDuplicateDto"] | null;
        };
        /** @enum {string} */
        PayoutOperator: "MTN" | "ORANGE";
        ActivePayoutNumberDto: {
            /** Format: uuid */
            id: string;
            operator: components["schemas"]["PayoutOperator"];
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            holderName: string | null;
            /**
             * Format: date-time
             * @description When the holder’s name was read
             */
            checkedAt: string | null;
            /** Format: date-time */
            activeFrom: string;
        };
        /** @enum {string} */
        PayoutStep: "CODE" | "HOLDER_CHECK" | "CONFIRM" | "REVIEW" | "SCHEDULED";
        PendingPayoutNumberDto: {
            /** Format: uuid */
            id: string;
            step: components["schemas"]["PayoutStep"];
            operator: components["schemas"]["PayoutOperator"];
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /** @description Once read; the shop answers it at CONFIRM */
            holderName: string | null;
            /**
             * Format: date-time
             * @description SCHEDULED: when it takes over
             */
            activeFrom: string | null;
        };
        RefusedPayoutNumberDto: {
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            reason: string;
            /** Format: date-time */
            decidedAt: string;
            /** @description The admin blocked a number that was paid or about to be */
            blocked: boolean;
        };
        BlockedPayoutNumberDto: {
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            reason: string;
            /** Format: date-time */
            decidedAt: string;
        };
        ConfirmedPayoutNoticeDto: {
            /** @description It takes over from an earlier number */
            change: boolean;
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /** Format: date-time */
            confirmedAt: string;
            /** Format: date-time */
            activeFrom: string;
            /**
             * Format: date-time
             * @description When the admin blocked it: nothing is paid to it
             */
            blockedAt: string | null;
        };
        PayoutNumberViewDto: {
            /** @description The number paid now */
            active: components["schemas"]["ActivePayoutNumberDto"] | null;
            /** @description The number on its way */
            pending: components["schemas"]["PendingPayoutNumberDto"] | null;
            /** @description The last number typed, when the admin refused it */
            refused: components["schemas"]["RefusedPayoutNumberDto"] | null;
            /** @description The blocks of the last 30 days, and the latest older one while no number is paid; a number confirmed again since its block is left out. Latest first, at most 20: the shop reads each reason */
            blockedNumbers: components["schemas"]["BlockedPayoutNumberDto"][];
            /** @description The last number approved or blocked, for 7 days: said on the seller’s pages */
            notice: components["schemas"]["ConfirmedPayoutNoticeDto"] | null;
            /** @description False while the shop is not approved: only the cancel is left */
            canEdit: boolean;
            /** @description False while no operator can be asked for a holder’s name */
            holderCheckOpen: boolean;
        };
        SubmitPayoutNumberDto: {
            /** @example 6 77 12 34 56 */
            phone: string;
            /** @description The account’s password; an account without one leaves it out */
            current?: string;
        };
        PayoutCodeDto: {
            /** @example 471905 */
            code: string;
        };
        PayoutAnswerDto: {
            /** @description true: « Oui, c’est mon compte »; false: « Non » */
            confirm: boolean;
        };
        /**
         * @description HELD_STOPPED: handed over, but releases are off, the amount held is not the expected one, or its time passed more than 1 h ago; RELEASING: its time has passed, the release is under way; HELD_DISPUTE: a dispute is open; HELD_REFUND: a refund is due to the reader, not yet booked
         * @enum {string}
         */
        EscrowState: "HELD" | "HELD_STOPPED" | "RELEASING" | "HELD_DISPUTE" | "HELD_REFUND" | "RELEASED" | "REFUNDED";
        OrderEscrowDto: {
            /** @description HELD_STOPPED: handed over, but releases are off, the amount held is not the expected one, or its time passed more than 1 h ago; RELEASING: its time has passed, the release is under way; HELD_DISPUTE: a dispute is open; HELD_REFUND: a refund is due to the reader, not yet booked */
            state: components["schemas"]["EscrowState"];
            /**
             * Format: date-time
             * @description HELD after the handover only: the money may be released from this time, still ahead
             */
            releasesFrom: string | null;
            /**
             * Format: date-time
             * @description HELD or HELD_STOPPED only: a problem can be reported until this time; null once it cannot
             */
            disputeUntil: string | null;
            /**
             * Format: date-time
             * @description RELEASED or REFUNDED only
             */
            closedAt: string | null;
        };
        OrderEscrowViewDto: {
            /** @description null: the platform does not follow this order’s money (not paid, or paid before it did) */
            escrow: components["schemas"]["OrderEscrowDto"] | null;
        };
        LastPayoutDto: {
            /** @description What the payout was for, in F */
            amountXaf: number;
            /** @description What was sent, in F; the rest is available again */
            paidXaf: number;
            /** @enum {string} */
            status: "PAID" | "FAILED";
            /** Format: date-time */
            at: string;
        };
        NextPayoutDto: {
            /** @description What the shop has available, in F; negative: what it owes */
            availableXaf: number;
            /**
             * @description Why money leaves next, or why none does
             * @enum {string}
             */
            state: "SENDING" | "WAITING" | "CHECKING" | "SUSPENDED" | "OWING" | "BELOW_MIN" | "NUMBER_REFUSED" | "NO_NUMBER" | "NUMBER_LATER" | "NUMBER_PENDING" | "PAUSED" | "PLANNED";
            /** @description SENDING, WAITING, CHECKING: the payout under way; PLANNED: the most that leaves next, a busy day may send a part */
            amountXaf: number | null;
            /** @description Of the payout under way, what the provider confirmed already sent, in F; else 0 */
            sentXaf: number;
            /**
             * Format: date-time
             * @description PLANNED: the 10:00 of the passes it may leave at, already past while today’s passes run; NUMBER_LATER: when the number may be paid
             */
            at: string | null;
            /** @description Always masked */
            numberMasked: string | null;
            last: components["schemas"]["LastPayoutDto"] | null;
        };
        /** @enum {string} */
        RefundCause: "SHOP_CANCELLED" | "NOT_HANDED_OVER_7D" | "DISPUTE_AGREED" | "DISPUTE_DECIDED" | "LATE_PAYMENT" | "DOUBLE_PAYMENT" | "SHOP_SUSPENDED_PAID" | "OWNER";
        /**
         * @description IN_PROGRESS covers a refund waiting or refused too: the money is owed and followed
         * @enum {string}
         */
        RefundState: "IN_PROGRESS" | "REFUNDED";
        OrderRefundDto: {
            /** @description Whole CFA francs */
            amountXaf: number;
            /** @description The refunded books’ titles, as the order kept them; none for a payment given back whole (late, twice, suspended shop) */
            books: string[];
            /** @description Nothing of the order, or of that payment, is left */
            whole: boolean;
            cause: components["schemas"]["RefundCause"];
            /** @description IN_PROGRESS covers a refund waiting or refused too: the money is owed and followed */
            state: components["schemas"]["RefundState"];
            /**
             * Format: date-time
             * @description When it was sent once REFUNDED, else when it was decided
             */
            at: string;
        };
        OrderRefundsDto: {
            /** @description The oldest first */
            refunds: components["schemas"]["OrderRefundDto"][];
        };
        SellerOrderRefundsDto: {
            /** @description The oldest first */
            refunds: components["schemas"]["OrderRefundDto"][];
            /** @description Whole CFA francs the shop still receives for the order; null when nothing was refunded from it */
            shopReceivesXaf: number | null;
        };
        VerifiedPhoneDto: {
            /**
             * @description E.164, sent with the application.
             * @example +237699124021
             */
            phone: string;
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /** Format: date-time */
            verifiedAt: string;
        };
        MyPhoneDto: {
            verified: components["schemas"]["VerifiedPhoneDto"] | null;
        };
        /**
         * @description From Meta’s signed webhook: SENT until it says more; only moves forward; FAILED only from SENT; DELIVERED, READ and FAILED are final for a failure.
         * @enum {string}
         */
        PhoneDeliveryStatus: "SENT" | "DELIVERED" | "READ" | "FAILED";
        /**
         * @description Why WhatsApp could not deliver it, with FAILED only.
         * @enum {string}
         */
        PhoneDeliveryFailure: "NOT_ON_WHATSAPP" | "UNDELIVERABLE" | "OTHER";
        CurrentPhoneCodeDto: {
            /**
             * Format: uuid
             * @description This send: `GET /v1/phone-verifications/current?id=` follows it.
             */
            id: string;
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /**
             * Format: date-time
             * @description The code dies at this time (10 minutes).
             */
            expiresAt: string;
            /**
             * Format: date-time
             * @description « Renvoyer » to this number is allowed from this time (60 s).
             */
            resendAfter: string;
            /** @description From Meta’s signed webhook: SENT until it says more; only moves forward; FAILED only from SENT; DELIVERED, READ and FAILED are final for a failure. */
            deliveryStatus: components["schemas"]["PhoneDeliveryStatus"];
            /** @description Why WhatsApp could not deliver it, with FAILED only. */
            deliveryError: components["schemas"]["PhoneDeliveryFailure"] | null;
        };
        RequestPhoneCodeDto: {
            /** @example 6 99 12 40 21 */
            phone: string;
        };
        PhoneCodeSentDto: {
            /**
             * Format: uuid
             * @description This send: `GET /v1/phone-verifications/current?id=` follows it.
             */
            id: string;
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /**
             * Format: date-time
             * @description The code dies at this time (10 minutes).
             */
            expiresAt: string;
            /**
             * Format: date-time
             * @description « Renvoyer » to this number is allowed from this time (60 s).
             */
            resendAfter: string;
        };
        CheckPhoneCodeDto: {
            /** @example 471905 */
            code: string;
        };
        PhoneVerifiedDto: {
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /** Format: date-time */
            verifiedAt: string;
        };
        PhoneCallbackDto: {
            /** @example 6 99 12 40 21 */
            phone: string;
        };
        PhoneCallbackRequestedDto: {
            /** @example +237 6•• •• 00 00 */
            phoneMasked: string;
            /** @description true when it replaced the account’s open request for another number */
            replaced: boolean;
        };
        PublicPricingDto: {
            /**
             * @description The shop’s part of the total rate on its books, in basis points (650 = 6.5 %); 0: the reader pays the whole fee
             * @example 650
             */
            shopRateBps: number;
        };
        /** @enum {string} */
        ReliabilityLevel: "NEW" | "VERY_RELIABLE" | "RELIABLE" | "TO_WATCH";
        /** @enum {string} */
        ReliabilityFaultKind: "DISPUTE_LOST" | "DISPUTE_BAD_FAITH" | "ACCEPT_DEADLINE_MISSED" | "LISTING_MISLEADING";
        ReliabilityFaultDto: {
            kind: components["schemas"]["ReliabilityFaultKind"];
            /**
             * @description 0.5, 1 or 2
             * @example 1
             */
            points: number;
            /** @description The order concerned; null for a removed listing */
            orderRef: string | null;
            /** @description The book of the removed listing; null otherwise */
            title: string | null;
            /** Format: date-time */
            at: string;
            /**
             * Format: date-time
             * @description It stops counting after this instant
             */
            until: string;
        };
        ReliabilityDto: {
            level: components["schemas"]["ReliabilityLevel"];
            /** @description Handed-over orders that count over the last 12 months */
            handedOver: number;
            /** @description The live faults, newest first, 50 at most */
            faults: components["schemas"]["ReliabilityFaultDto"][];
            /** @description Live faults beyond the 50 shown; they weigh in the level too */
            moreFaults: number;
        };
        /** @enum {string} */
        StoreSpeciality: "LITTERATURE_AFRICAINE" | "JEUNESSE" | "NEUF" | "OCCASION" | "SCOLAIRE" | "BD_MANGAS" | "UNIVERSITAIRE" | "ANGLAIS";
        /** @enum {string} */
        StoreActivityType: "SHOP_WITH_PREMISES" | "MARKET_STAND";
        /** @enum {string} */
        StoreStatus: "DRAFT" | "PENDING" | "APPROVED" | "REFUSED" | "CHANGES_REQUESTED" | "SUSPENDED";
        ShopApplicationDto: {
            /** Format: uuid */
            id: string;
            /**
             * @description Null until the shop is approved.
             * @example page-neuve
             */
            slug: string | null;
            /** @example Page Neuve */
            name: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            tagline: string | null;
            address: string | null;
            specialities: components["schemas"]["StoreSpeciality"][];
            activityType: components["schemas"]["StoreActivityType"] | null;
            status: components["schemas"]["StoreStatus"];
            /** @description The admin’s reason for a refusal or a change request (story 03-04). */
            reviewNote: string | null;
            /** Format: date-time */
            submittedAt: string | null;
            /** Format: date-time */
            reviewedAt: string | null;
            /**
             * Format: date-time
             * @description The last save: « Enregistré automatiquement · 14:32 ».
             */
            updatedAt: string;
        };
        CreateShopApplicationDto: {
            /**
             * @description « En une phrase ». Empty or null clears it.
             * @example Librairie de quartier à Bastos : littérature africaine, jeunesse et nouveautés.
             */
            tagline?: string;
            /**
             * @description « Adresse et repère ». Empty or null clears it.
             * @example Rue 1.839, en face de la pharmacie, à l’étage
             */
            address?: string;
            /** @description « Ce que vous vendez surtout »; duplicates are collapsed; never null (an empty list clears it). */
            specialities?: components["schemas"]["StoreSpeciality"][];
            /** @description Never null: once chosen, it is changed, not cleared. */
            activityType?: components["schemas"]["StoreActivityType"];
            /** @example Page Neuve */
            name: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
        };
        UpdateShopApplicationDto: {
            /**
             * @description « En une phrase ». Empty or null clears it.
             * @example Librairie de quartier à Bastos : littérature africaine, jeunesse et nouveautés.
             */
            tagline?: string;
            /**
             * @description « Adresse et repère ». Empty or null clears it.
             * @example Rue 1.839, en face de la pharmacie, à l’étage
             */
            address?: string;
            /** @description « Ce que vous vendez surtout »; duplicates are collapsed; never null (an empty list clears it). */
            specialities?: components["schemas"]["StoreSpeciality"][];
            /** @description Never null: once chosen, it is changed, not cleared. */
            activityType?: components["schemas"]["StoreActivityType"];
            /** @example Page Neuve */
            name?: string;
            city?: components["schemas"]["City"];
            /** @example Bastos */
            district?: string;
        };
        SubmitShopApplicationDto: {
            /**
             * @description The shop’s contact number (Cameroon), verified by a WhatsApp code first (POST /v1/phone-verifications). Never public.
             * @example 6 99 12 40 21
             */
            phone: string;
        };
        /** @enum {string} */
        StockCondition: "NEW" | "USED";
        PublicStoreListItemDto: {
            /** @example page-neuve */
            slug: string;
            /** @example Page Neuve */
            name: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            /** @description One sentence, at most 120 characters, in the reader’s language when translated (story 12-06: the page’s; the list reads the translation memory only); null when the shop has none */
            tagline: components["schemas"]["LocalizedDto"] | null;
            specialities: components["schemas"]["StoreSpeciality"][];
            /**
             * @description Copies in stock (the sum of their quantities)
             * @example 25
             */
            inStock: number;
            /** @description `NEW` when a new copy is in stock, `USED` when a used one is */
            conditions: components["schemas"]["StockCondition"][];
        };
        StoreCityCountDto: {
            city: components["schemas"]["City"];
            /** @example 2 */
            count: number;
        };
        PublicStoreListDto: {
            /** @description The approved shops the filters keep, by name */
            items: components["schemas"]["PublicStoreListItemDto"][];
            /** @description Per city with any, the approved shops the other filters (not `city`) keep: the chips « Yaoundé · 2 » */
            cities: components["schemas"]["StoreCityCountDto"][];
        };
        PublicStoreDto: {
            /** @example page-neuve */
            slug: string;
            /** @example Page Neuve */
            name: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            /** @description One sentence, at most 120 characters, in the reader’s language when translated (story 12-06: the page’s; the list reads the translation memory only); null when the shop has none */
            tagline: components["schemas"]["LocalizedDto"] | null;
            specialities: components["schemas"]["StoreSpeciality"][];
            /**
             * @description Copies in stock (the sum of their quantities)
             * @example 25
             */
            inStock: number;
            /** @description Address and landmark, as the seller writes them */
            address: string | null;
            /** @description « À propos »: plain text, paragraphs kept (story 03-07), in the reader’s language when translated (story 12-06); null when the shop has none */
            about: components["schemas"]["LocalizedDto"] | null;
            /**
             * @description « Horaires »: one line (story 03-07)
             * @example Lun – sam · 9 h – 19 h · dimanche fermé
             */
            hours: string | null;
            activityType: components["schemas"]["StoreActivityType"] | null;
            /**
             * Format: date
             * @description The first day of the month the shop opened on Binah Shelf (approved)
             * @example 2026-11-01
             */
            since: string;
            /**
             * @description Of `inStock`, the used copies
             * @example 6
             */
            usedInStock: number;
        };
        SitemapEntryDto: {
            /** @example les-impatientes */
            slug: string;
            /** Format: date-time */
            updatedAt: string;
        };
        SitemapPageDto: {
            items: components["schemas"]["SitemapEntryDto"][];
            /** @description Pass it as `cursor` for the next page; null: no more */
            nextCursor: string | null;
        };
        RolePingDto: {
            /**
             * @example ADMIN
             * @enum {string}
             */
            role: "READER" | "SELLER" | "ADMIN";
        };
        SellerStoreDto: {
            /** @example Page 237 */
            name: string;
            tagline: string | null;
            about: string | null;
            city: components["schemas"]["City"];
            district: string;
            address: string | null;
            hours: string | null;
            specialities: components["schemas"]["StoreSpeciality"][];
            activityType: components["schemas"]["StoreActivityType"] | null;
            /**
             * @description Never changes.
             * @example page-237
             */
            slug: string;
            /**
             * @description Always APPROVED: a shop not approved is no storefront (404 NO_STORE, human decision of 02/12).
             * @example APPROVED
             */
            status: components["schemas"]["StoreStatus"];
        };
        SellerSuspensionDto: {
            /**
             * Format: date-time
             * @example 2026-12-24T09:30:00.000Z
             */
            since: string;
            /**
             * @description As the owner typed it, never translated
             * @example Vend des copies piratées.
             */
            reason: string;
        };
        StoreChangesDto: {
            /** @example Page 237 */
            name?: string;
            tagline?: string;
            /** @description « À propos »: plain text, paragraphs kept. Empty or null clears it. */
            about?: string | null;
            city?: components["schemas"]["City"];
            district?: string;
            address?: string;
            /**
             * @description « Horaires »: one line. Empty or null clears it.
             * @example Lun – sam · 9 h – 19 h · dimanche fermé
             */
            hours?: string | null;
            /** @description At least one; duplicates collapsed. */
            specialities?: components["schemas"]["StoreSpeciality"][];
            activityType?: components["schemas"]["StoreActivityType"];
        };
        UpdateStorefrontDto: {
            changes: components["schemas"]["StoreChangesDto"];
        };
        DeliveryZoneDto: {
            /**
             * @description The districts, in the seller's words (1–30, each 1–40 characters, trimmed); empty when the zone is the rest of its city
             * @example [
             *       "Bastos",
             *       "Nlongkak",
             *       "Etoa-Meki"
             *     ]
             */
            districts: string[];
            /** @description « Reste de <ville> »: every district of the city no other zone names */
            restOfCity: boolean;
            city: components["schemas"]["City"];
            delay: components["schemas"]["DeliveryDelay"];
            /**
             * @description Whole CFA francs, all of it to the shop
             * @example 1000
             */
            feeXaf: number;
        };
        PickupDayDto: {
            /** @description 1 = Monday … 7 = Sunday */
            weekday: number;
            /** @example 540 */
            opensAt: number;
            /**
             * @description After opensAt; never past midnight (1440 = midnight)
             * @example 1140
             */
            closesAt: number;
        };
        OrdersPauseDto: {
            /**
             * Format: date
             * @example 2026-12-24
             */
            from: string;
            /**
             * Format: date
             * @description On or after from, not past, at most 60 days from today
             * @example 2026-12-26
             */
            until: string;
            note: string | null;
        };
        SellerDeliveryDto: {
            /** @description In order */
            zones: components["schemas"]["DeliveryZoneDto"][];
            /** @description Pickup is always at the shop’s address (story 03-02) */
            address: string | null;
            /** @example Bastos */
            district: string;
            city: components["schemas"]["City"];
            pickupNote: string | null;
            /** @description Open days, Monday first */
            hours: components["schemas"]["PickupDayDto"][];
            /** @description The pause saved, current or to come; null without one */
            pause: components["schemas"]["OrdersPauseDto"] | null;
        };
        PutDeliveryZonesDto: {
            /** @description In the order readers see them; at most 12; empty: pickup only */
            zones: components["schemas"]["DeliveryZoneDto"][];
        };
        PutPickupDto: {
            /**
             * @description Empty or null clears it
             * @example en face de la pharmacie, à l’étage
             */
            note: string | null;
            /** @description One per open day; a day left out is closed */
            hours: components["schemas"]["PickupDayDto"][];
        };
        PutOrdersPauseDto: {
            pause: components["schemas"]["OrdersPauseDto"] | null;
        };
        BookFieldsDto: {
            /** @example Ville cruelle */
            title: string;
            /** @example Eza Boto */
            author: string;
            /** @example Présence Africaine */
            publisher?: string | null;
            /** @example 1954 */
            publishedYear?: number | null;
            /**
             * @description ISBN-10 or ISBN-13 with a valid check digit (else 400 ISBN_INVALID); stored as 13 digits. A known one picks its book (409 ISBN_OTHER_BOOK when the title or author differs)
             * @example 978-2-7087-0123-6
             */
            isbn?: string | null;
            /**
             * @description ISO 639-1, two lower-case letters
             * @example fr
             */
            language?: string | null;
            /** @description « Genre » */
            rayon?: components["schemas"]["Rayon"] | null;
            pages?: number | null;
        };
        OtherTitleDto: {
            /** @example The Little Prince */
            title: string;
            /**
             * @description ISO 639-1, one of the catalogue's languages, not the book's own (400 ALIAS_SAME_LANGUAGE)
             * @example en
             * @enum {string}
             */
            language: "fr" | "en";
        };
        CreateListingDto: {
            condition: components["schemas"]["BookCondition"];
            /**
             * @description Whole francs CFA
             * @example 2500
             */
            priceXaf: number;
            /**
             * @description The opening quantity, 1 when left out (story 04-07), 1–999 (story 05-01): written as its opening stock movement; later changes are stock movements (POST /v1/seller/listings/{id}/stock-movements)
             * @example 1
             */
            quantity?: number;
            /**
             * @description « Votre description (facultatif) », trimmed, for every condition (story 04-07). Empty is none; null is refused
             * @example Coin inférieur corné, couverture légèrement pâlie
             */
            description?: string;
            /**
             * @description « Votre référence », trimmed; never shown to a reader. Empty is none
             * @example RAYON-B3
             */
            sellerRef?: string;
            /** @description The copy's photos in order (story 04-03): ready uploads of the caller's shop (`POST /v1/seller/photo-uploads`), on no other listing. Between 1 and 6 pictures to publish, whatever the condition, the edition's cover counting as one when `useEditionCover` keeps it (story 15-01: 400 `PHOTO_REQUIRED` with none, `VALIDATION_FAILED` `picturesWithCover` past 6). The main photo is `mainUploadId`, else the first (story 15-02) */
            photoUploadIds?: string[];
            /**
             * Format: uuid
             * @description « Photo principale » (story 15-02): one of `photoUploadIds`, else 400 `MAIN_PHOTO_NOT_IN_PHOTOS`. Left out: none chosen, the first photo is the main one
             */
            mainUploadId?: string;
            /**
             * Format: uuid
             * @description « Table des matières (si possible) » (story 11-05, owner decision 5): one more ready upload of the shop, not in `photoUploadIds`, stored as the copy's last photo, marked as its table of contents. Optional: a copy publishes without it, and it never stands for the photo `PHOTO_REQUIRED` asks. It counts among the 6 pictures (`VALIDATION_FAILED` `picturesWithCover` past 6). It is the main photo only if `mainUploadId` names it
             */
            tableOfContentsUploadId?: string;
            /** @description « Utiliser cette couverture » (story 15-01): with no photo of its own the copy shows its edition's cover, and may be published with it alone while that cover is FOUND (`GET /v1/seller/editions/cover`). false when left out */
            useEditionCover?: boolean;
            /** @description true: PUBLISHED now, public at once (no book sheet is reviewed, story 04-08); false: DRAFT (« Garder en brouillon ») */
            publish: boolean;
            /** @description « Le livre »: title and author required, the rest optional */
            book: components["schemas"]["BookFieldsDto"];
            /**
             * Format: uuid
             * @description The suggestion tapped (`GET /v1/seller/editions`): a hint only; the copy joins it when `book` is as that edition has it, else the rules of `book` apply
             */
            fromEditionId?: string;
            /** @description « Ce livre existe aussi en anglais sous le titre… » (story 15-03): the title it was published under in another language, published at once as one of the book's titles, vouched for by this copy; null: none (an edit drops the copy's). 400 ALIAS_SAME_AS_TITLE when it is the book's own title */
            otherTitle?: components["schemas"]["OtherTitleDto"] | null;
        };
        SellerListingBookDto: {
            /** @example ville-cruelle */
            slug: string;
            /** @example Ville cruelle */
            title: string;
        };
        SellerListingDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["ListingStatus"];
            condition: components["schemas"]["BookCondition"];
            /** @example 2500 */
            priceXaf: number;
            /** @example 1 */
            quantity: number;
            description: string | null;
            sellerRef: string | null;
            /**
             * Format: date-time
             * @description null for a draft
             */
            publishedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** @description The work, for the link to its page */
            book: components["schemas"]["SellerListingBookDto"];
            /** @description Its photos’ delivery URLs in order, the first the main one (story 04-03) */
            photos: string[];
        };
        ListingShopDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
        };
        /**
         * @description DRAFT « Brouillon »; ONLINE « En ligne »; SOLD_OUT « Épuisé » (published, nothing available: on hand 0, or every copy held for a checkout, story 05-02); WITHDRAWN « Retiré »; REMOVED « Retiré par Binah Shelf » (story 10-04: every seller write is 409 LISTING_REMOVED)
         * @enum {string}
         */
        MyListingState: "DRAFT" | "ONLINE" | "SOLD_OUT" | "WITHDRAWN" | "REMOVED";
        MyListingBookDto: {
            /** @example ville-cruelle */
            slug: string;
            /** @example Ville cruelle */
            title: string;
            /** @example Eza Boto */
            author: string;
            /** @example fr */
            language: string | null;
            rayon: components["schemas"]["Rayon"] | null;
        };
        MyListingEditionDto: {
            /** Format: uuid */
            id: string;
            /** @example Présence Africaine */
            publisher: string | null;
            format: components["schemas"]["BookFormat"] | null;
            /** @example 1971 */
            publishedYear: number | null;
            /** @description ISBN-13; null when it has none */
            isbn: string | null;
            pages: number | null;
        };
        MyListingPhotoDto: {
            /**
             * Format: uuid
             * @description The upload, to keep it in `photoUploadIds`
             */
            id: string;
            url: string;
            /** @description Chosen by the seller as « Photo principale » (story 15-02); none chosen: the first photo is the main one */
            isMain: boolean;
            /** @description « Table des matières » (story 11-05): kept as such while it stays in `photoUploadIds`, always last */
            tableOfContents: boolean;
        };
        ListingRemovalDto: {
            /** @example Photos d’un autre exemplaire. */
            reason: string;
            /** Format: date-time */
            removedAt: string;
        };
        MyListingDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["ListingStatus"];
            /** @description DRAFT « Brouillon »; ONLINE « En ligne »; SOLD_OUT « Épuisé » (published, nothing available: on hand 0, or every copy held for a checkout, story 05-02); WITHDRAWN « Retiré »; REMOVED « Retiré par Binah Shelf » (story 10-04: every seller write is 409 LISTING_REMOVED) */
            state: components["schemas"]["MyListingState"];
            condition: components["schemas"]["BookCondition"];
            /** @example 2500 */
            priceXaf: number;
            /**
             * @description On hand; read only here, changed by a stock movement (story 05-01)
             * @example 1
             */
            quantity: number;
            /**
             * @description Held for a checkout (story 05-02), « Réservé » « n · paiement en cours »; at most `quantity`. A correction may not go below it (409 STOCK_RESERVED)
             * @example 0
             */
            reservedQuantity: number;
            /**
             * @description « Alerte stock bas à » (story 05-04): 0 = never; changed by PUT /v1/seller/listings/{id}/stock-threshold
             * @example 1
             */
            lowStockThreshold: number;
            /** @description Where its stock stands (story 05-04), the definition the summary counts: LOW « Stock bas » (published, threshold above 0, some on hand, available at or below the threshold); SOLD_OUT « Épuisé » (published, none on hand); IN_STOCK; OFF_SALE (a draft or a withdrawn copy) */
            stockState: components["schemas"]["StockState"];
            description: string | null;
            sellerRef: string | null;
            /**
             * Format: date-time
             * @description Its first publication; null for a draft never published
             */
            publishedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** @description « Supprimer » is offered: a draft never published (readers never saw it), whose stock was never corrected (story 05-01: its history is kept) */
            deletable: boolean;
            book: components["schemas"]["MyListingBookDto"];
            edition: components["schemas"]["MyListingEditionDto"];
            /** @description In order, the first the main one */
            photos: components["schemas"]["MyListingPhotoDto"][];
            /** @description The other-language title this copy vouches for (story 15-03), while it is live */
            otherTitle: components["schemas"]["OtherTitleDto"] | null;
            /** @description « Utiliser cette couverture » (story 15-01): the seller keeps the edition's cover */
            useEditionCover: boolean;
            /** @description Why the owner removed it (story 10-04); null unless REMOVED */
            removal: components["schemas"]["ListingRemovalDto"] | null;
        };
        MyListingsDto: {
            /** @description Every copy of the caller's shop, newest first, unpaged */
            items: components["schemas"]["MyListingDto"][];
        };
        UpdateListingDto: {
            /** @description « Le livre », whole: found or created with the rules of `POST`; the emptied work or edition a shop made is deleted */
            book?: components["schemas"]["BookFieldsDto"];
            /**
             * Format: uuid
             * @description With `book`: the suggestion tapped, a hint only
             */
            fromEditionId?: string;
            /** @description « Ce livre existe aussi en anglais sous le titre… » (story 15-03): the title it was published under in another language, published at once as one of the book's titles, vouched for by this copy; null: none (an edit drops the copy's). 400 ALIAS_SAME_AS_TITLE when it is the book's own title */
            otherTitle?: components["schemas"]["OtherTitleDto"] | null;
            condition?: components["schemas"]["BookCondition"];
            /**
             * @description Whole francs CFA; live at once on a published copy
             * @example 3000
             */
            priceXaf?: number;
            /** @description « Votre description », trimmed; null clears it; blank is left unchanged */
            description?: string | null;
            /** @description « Votre référence », trimmed; null clears it */
            sellerRef?: string | null;
            /** @description The new list of photos in order: the copy's own (`photos[].id`) and new ready uploads of the shop. The current main photo stays main if it stays, and the choice is cleared if it is removed (story 15-02) */
            photoUploadIds?: string[];
            /**
             * Format: uuid
             * @description « Photo principale » (story 15-02): one of the photos the copy has after this change (`photoUploadIds` when sent, else its current ones), else 400 `MAIN_PHOTO_NOT_IN_PHOTOS`; null: no choice, the first photo is the main one. Left out: the current choice is kept while its photo stays
             */
            mainUploadId?: string | null;
            /** @description « Utiliser cette couverture » (story 15-01): with no photo of its own the copy shows its edition's cover, and may be published with it alone while that cover is FOUND (`GET /v1/seller/editions/cover`). unchanged when left out */
            useEditionCover?: boolean;
        };
        IsbnSuggestionDto: {
            /**
             * Format: uuid
             * @description The edition
             */
            editionId: string;
            /**
             * @description ISBN-13, 13 digits
             * @example 9782708701236
             */
            isbn: string;
            /**
             * @description The work's title as published (never translated)
             * @example Ville cruelle
             */
            title: string;
            /** @example Eza Boto */
            author: string;
            /** @example Présence Africaine */
            publisher: string | null;
            /** @example 1971 */
            publishedYear: number | null;
            /** @description The edition's cover kept at Cloudinary (FOUND), else null */
            coverUrl: string | null;
            /** @description « Déjà dans votre boutique »: the caller's shop has or had a copy of it (any status, sold included) */
            ownShop: boolean;
        };
        IsbnSuggestionsDto: {
            /** @description At most 3: the exact ISBN, then the shop's own, then the most copies on Binah, then the newest */
            suggestions: components["schemas"]["IsbnSuggestionDto"][];
            /**
             * @description Set when the typed digits were a complete ISBN with a wrong check digit: the suggestions are the catalogue ISBNs one typo away (« Vouliez-vous dire… »)
             * @example 9782708701231
             */
            typoOf: string | null;
        };
        /**
         * @description CATALOGUE: an edition Binah knows; FOUND: read at Open Library or corrected by the owner; NONE: nobody knows it (manual entry); UNKNOWN: could not ask now (manual entry, « Réessayer »)
         * @enum {string}
         */
        IsbnLookupStatus: "CATALOGUE" | "FOUND" | "NONE" | "UNKNOWN";
        /**
         * @description Whose facts: « D’après le catalogue Binah », « D’après Open Library », « D’après Binah » (the owner's correction)
         * @enum {string}
         */
        FactsOrigin: "CATALOGUE" | "OPEN_LIBRARY" | "ADMIN";
        SellerEditionDto: {
            /**
             * Format: uuid
             * @description The edition (`fromEditionId` of `POST /v1/seller/listings` once tapped)
             */
            id: string;
            /**
             * Format: uuid
             * @description Its work
             */
            workId: string;
            /** @example Ville cruelle */
            title: string;
            /** @example Eza Boto */
            author: string;
            /** @example Présence Africaine */
            publisher: string | null;
            format: components["schemas"]["BookFormat"] | null;
            /** @example 1971 */
            publishedYear: number | null;
            /**
             * @description ISBN-13, 13 digits
             * @example 9782708701236
             */
            isbn: string | null;
            /**
             * @description The work's language, ISO 639-1 (story 04-07: a tap fills it)
             * @example fr
             */
            language: string | null;
            /** @description The work's rayon, « Genre » */
            rayon: components["schemas"]["Rayon"] | null;
            /** @example 220 */
            pages: number | null;
        };
        BookFactsDto: {
            /**
             * @description As the source gives it: never translated nor re-cased
             * @example Can't Hurt Me
             */
            title: string | null;
            /**
             * @description Several authors joined « A, B » (3 at most)
             * @example David Goggins
             */
            author: string | null;
            /** @example Lioncrest Publishing */
            publisher: string | null;
            /** @example 2018 */
            publishedYear: number | null;
            /** @example 366 */
            pages: number | null;
            /**
             * @description ISO 639-1
             * @example en
             */
            language: string | null;
        };
        /**
         * @description The facts with a value: read-only in the studio, held by the server on every write
         * @enum {string}
         */
        FactName: "title" | "author" | "publisher" | "publishedYear" | "pages" | "language";
        IsbnFactsLookupDto: {
            /**
             * @description The ISBN-13 of what was typed (an ISBN-10 is turned into it)
             * @example 9781544512280
             */
            isbn13: string;
            /** @description CATALOGUE: an edition Binah knows; FOUND: read at Open Library or corrected by the owner; NONE: nobody knows it (manual entry); UNKNOWN: could not ask now (manual entry, « Réessayer ») */
            status: components["schemas"]["IsbnLookupStatus"];
            /** @description Whose facts: « D’après le catalogue Binah », « D’après Open Library », « D’après Binah » (the owner's correction) */
            source: components["schemas"]["FactsOrigin"] | null;
            /** @description The catalogue edition when CATALOGUE (`fromEditionId` once used) */
            edition: components["schemas"]["SellerEditionDto"] | null;
            facts: components["schemas"]["BookFactsDto"] | null;
            /** @description The facts with a value: read-only in the studio, held by the server on every write */
            locked: components["schemas"]["FactName"][];
        };
        /**
         * @description FOUND: a valid cover, in the catalogue (`url`, at Cloudinary) or fetched and held until a copy is published (`previewUrl`); PENDING: fetched in the background, ask again (the studio polls `…/cover/state`); NONE: none valid (photos required); UNKNOWN: not known now (the source failed twice, or none set): photos required, ask again later
         * @enum {string}
         */
        EditionCoverStatus: "FOUND" | "PENDING" | "NONE" | "UNKNOWN";
        EditionCoverDto: {
            /** @description FOUND: a valid cover, in the catalogue (`url`, at Cloudinary) or fetched and held until a copy is published (`previewUrl`); PENDING: fetched in the background, ask again (the studio polls `…/cover/state`); NONE: none valid (photos required); UNKNOWN: not known now (the source failed twice, or none set): photos required, ask again later */
            status: components["schemas"]["EditionCoverStatus"];
            /** @description The catalogue's cover at Cloudinary (never the source's own URL); null unless FOUND and in the catalogue */
            url: string | null;
            /** @description Story 15-08: the held cover's image, on this API (`/v1/seller/editions/cover/preview?isbn=`, sellers only); null unless FOUND and not yet in the catalogue */
            previewUrl: string | null;
        };
        SellerEditionsDto: {
            /** @description At most 10, the most relevant first; in stock anywhere or not */
            items: components["schemas"]["SellerEditionDto"][];
        };
        PriceRangeValueDto: {
            /** @example 2000 */
            minXaf: number;
            /** @example 3500 */
            maxXaf: number;
        };
        PriceRangeDto: {
            /** @description The lowest and highest price of the work (every edition, story 04-07) in this condition in 3 or more other approved shops (published, in stock); null below 3 shops */
            range: components["schemas"]["PriceRangeValueDto"] | null;
        };
        /** @enum {string} */
        TitleSuggestionKind: "ALIAS" | "CATALOGUE";
        TitleSuggestionDto: {
            /** @example Houseboy */
            title: string;
            /** @example en */
            language: string;
            kind: components["schemas"]["TitleSuggestionKind"];
        };
        TitleSuggestionsDto: {
            /** @description At most 10: the book's live titles in that language first, then catalogue books in that language by the same author */
            items: components["schemas"]["TitleSuggestionDto"][];
        };
        PhotoUploadsAvailabilityDto: {
            available: boolean;
            /**
             * @description Bytes, as Cloudinary stores the photo
             * @example 10485760
             */
            maxBytes: number;
            /**
             * @example [
             *       "jpg",
             *       "jpeg",
             *       "png",
             *       "webp",
             *       "heic"
             *     ]
             */
            formats: string[];
        };
        PhotoUploadTicketDto: {
            /**
             * Format: uuid
             * @description The upload, for `confirm` (and the listing’s `photoUploadIds`)
             */
            id: string;
            /** @example https://api.cloudinary.com/v1_1/demo/image/upload */
            uploadUrl: string;
            /** @example demo */
            cloudName: string;
            /** @description Cloudinary’s public API key (`api_key`) */
            apiKey: string;
            /**
             * @description Unix seconds, signed; Cloudinary accepts it for one hour
             * @example 1796411361
             */
            timestamp: number;
            /** @description `upload_preset` */
            uploadPreset: string;
            /**
             * @description `asset_folder`
             * @example binah-shelf/listings
             */
            assetFolder: string;
            /**
             * Format: uuid
             * @description `public_id`, chosen by the API
             */
            publicId: string;
            /** @description `signature` */
            signature: string;
        };
        ConfirmPhotoUploadDto: {
            /**
             * @description Cloudinary’s `version`
             * @example 1796411361
             */
            version: number;
            /**
             * @description Cloudinary’s `signature` of the answer (hex)
             * @example 912d90b6fe28aa6820cf928bc440a65a0f36e002
             */
            signature: string;
        };
        PhotoUploadDto: {
            /** Format: uuid */
            id: string;
            /** @description Its delivery URL (built by the API) */
            url: string;
            /** @example 1500 */
            width: number;
            /** @example 2000 */
            height: number;
        };
        TitleCandidateDto: {
            /** @example houseboy */
            slug: string;
            /** @example Houseboy */
            title: string;
            /** @example Ferdinand Oyono */
            author: string;
            /**
             * @description The title already joined to it; it cannot be picked
             * @example null
             */
            joinedWith: string | null;
        };
        TitleCandidatesDto: {
            /**
             * @description The title of the book asked about
             * @example Une vie de boy
             */
            title: string;
            /**
             * @description Its language, ISO 639-1; the list is in the other of fr and en
             * @example fr
             */
            language: string | null;
            /** @description Every one, by title; empty when the author names nobody or the language is neither fr nor en */
            items: components["schemas"]["TitleCandidateDto"][];
        };
        JoinTitlesDto: {
            /** @example une-vie-de-boy */
            slug: string;
            /** @example houseboy */
            otherSlug: string;
        };
        DraftBookDto: {
            title?: string | null;
            author?: string | null;
            publisher?: string | null;
            publishedYear?: number | null;
            /** @description The year as typed when it is no number (« mille neuf cent… »): kept, named in `errors`, `publishedYear` null */
            publishedYearText?: string | null;
            isbn?: string | null;
            language?: string | null;
            rayon?: components["schemas"]["Rayon"] | null;
            pages?: number | null;
            /** @description The pages as typed when they are no number: kept, named in `errors`, `pages` null */
            pagesText?: string | null;
        };
        DraftRequestDto: {
            /** Format: uuid */
            id: string;
            /** @description The catalogue book’s title when the request names one, else as the reader typed it */
            title: string;
            /**
             * @description The conditions the reader accepts
             * @enum {string}
             */
            acceptedCondition: "NEW_ONLY" | "USED" | "ANY";
            /** @description The request and every « moi aussi » */
            readers: number;
            /**
             * @description Why the draft as saved would be published alone, without answering: BOOK, another title than the book the request names; CONDITION, a condition its reader refuses; null: it answers
             * @enum {string|null}
             */
            mismatch: "BOOK" | "CONDITION" | null;
        };
        DraftCopyDto: {
            condition?: components["schemas"]["BookCondition"] | null;
            /** @description Whole francs CFA; 100–500 000 to publish */
            priceXaf?: number | null;
            /** @description The price as typed when it is no number (« deux mille »): kept, named in `errors`, `priceXaf` null */
            priceText?: string | null;
            description?: string | null;
            sellerRef?: string | null;
            /** @description A new copy only (its opening stock, 1 when left out); a change keeps the stock panel’s */
            quantity?: number | null;
        };
        DraftPhotoDto: {
            /** Format: uuid */
            id: string;
            url: string;
        };
        DraftOtherTitleDto: {
            title?: string | null;
            language?: string | null;
        };
        DraftIsbnLookupDto: {
            status: components["schemas"]["IsbnLookupStatus"];
            source: components["schemas"]["FactsOrigin"] | null;
        };
        /**
         * @description What « Publier » still needs, in the studio’s order; empty: ready
         * @enum {string}
         */
        DraftMissingCode: "TITLE" | "AUTHOR" | "CONDITION" | "PRICE" | "PICTURES" | "CONTACT_IN_TEXT" | "INVALID_FIELDS";
        DraftFieldErrorDto: {
            /**
             * @description As a 400 would name it: `book.title`, `priceXaf`, `description`, `otherTitle.title`…
             * @example book.title
             */
            field: string;
            /**
             * @example [
             *       "maxLength"
             *     ]
             */
            rules: string[];
            /**
             * @example {
             *       "max": 200
             *     }
             */
            limits?: {
                [key: string]: number;
            };
        };
        DraftDto: {
            /** Format: uuid */
            id: string;
            /**
             * Format: uuid
             * @description The copy this draft changes; null: a new copy
             */
            listingId: string | null;
            /** @description The changed copy’s status: « Publier les modifications » for PUBLISHED, « Publier sur ma vitrine » otherwise */
            listingStatus: components["schemas"]["ListingStatus"] | null;
            revision: number;
            book: components["schemas"]["DraftBookDto"];
            /** Format: uuid */
            fromEditionId: string | null;
            /**
             * Format: uuid
             * @description Story 11-09: the request this new copy answers once published; null: none
             */
            requestId: string | null;
            /** @description Story 11-09 review: the request as the studio shows it (« Pour la demande « … » »); null: none, or one the shop may no longer answer */
            request: components["schemas"]["DraftRequestDto"] | null;
            copy: components["schemas"]["DraftCopyDto"];
            /** @description In order; a photo no longer available is left out */
            photos: components["schemas"]["DraftPhotoDto"][];
            /** Format: uuid */
            mainUploadId: string | null;
            /** @description « Table des matières » (story 11-05), apart from `photos`; null: none, or no longer available */
            tableOfContents: components["schemas"]["DraftPhotoDto"] | null;
            useEditionCover: boolean;
            otherTitle: components["schemas"]["DraftOtherTitleDto"] | null;
            /** @description What the ISBN lookup said (story 15-07); null: none kept, the studio looks the ISBN up */
            isbnLookup: components["schemas"]["DraftIsbnLookupDto"] | null;
            /** @description What « Publier » still needs, in the studio’s order; empty: ready */
            missing: components["schemas"]["DraftMissingCode"][];
            /** @description Fields kept in the draft that break the create’s rules, each with its rules and limits */
            errors: components["schemas"]["DraftFieldErrorDto"][];
            createdAt: string;
            updatedAt: string;
        };
        DraftChangedDetailsDto: {
            draft: components["schemas"]["DraftDto"];
        };
        DraftIncompleteDetailsDto: {
            missing: components["schemas"]["DraftMissingCode"][];
        };
        DraftSummaryDto: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            listingId: string | null;
            /** @description As typed; null: « Sans titre » */
            title: string | null;
            /** @description The main photo, else the first */
            photoUrl: string | null;
            missing: components["schemas"]["DraftMissingCode"][];
            updatedAt: string;
        };
        DraftsDto: {
            /** @description The shop’s open drafts, last saved first: new copies and changes alike */
            items: components["schemas"]["DraftSummaryDto"][];
        };
        SaveDraftDto: {
            /** @description The revision this save starts from; another than the current one is 409 DRAFT_CHANGED */
            revision: number;
            /** @description The book fields changed: each one sent replaces the draft’s (null clears it), the others stay */
            book?: components["schemas"]["DraftBookDto"];
            /**
             * Format: uuid
             * @description The suggestion tapped, a hint as in a create; null drops it
             */
            fromEditionId?: string | null;
            /**
             * Format: uuid
             * @description Story 11-09: the reader’s request « Je l’ai » opened this draft for; publishing a new copy then answers it (checked at publish: an open request of the shop’s city, its book, a condition it accepts; else the copy is published alone). Null drops it; ignored on a change of a copy
             */
            requestId?: string | null;
            /** @description The copy fields changed, as `book` */
            copy?: components["schemas"]["DraftCopyDto"];
            /** @description The photos in order, replacing the draft’s: ready uploads of the shop (recent, or held by this draft, or the copy’s own), on no other listing and in no other draft; else 400 PHOTO_NOT_AVAILABLE */
            photoUploadIds?: string[];
            /**
             * Format: uuid
             * @description One of the photos (else 400 MAIN_PHOTO_NOT_IN_PHOTOS); null: none chosen
             */
            mainUploadId?: string | null;
            /**
             * Format: uuid
             * @description « Table des matières (si possible) » (story 11-05): one more ready upload, not among `photoUploadIds`, kept as the copy’s last photo; null drops it. A new copy’s only: a change keeps or drops the copy’s own (400 VALIDATION_FAILED otherwise)
             */
            tableOfContentsUploadId?: string | null;
            useEditionCover?: boolean;
            /** @description Replaces the draft’s; null: none */
            otherTitle?: components["schemas"]["DraftOtherTitleDto"] | null;
            /** @description Replaces the draft’s; null: none (the ISBN erased or changed) */
            isbnLookup?: components["schemas"]["DraftIsbnLookupDto"] | null;
        };
        FactsReportBodyDto: {
            /** @description The facts the shop finds wrong, one at least */
            fields: components["schemas"]["FactName"][];
            /** @description Optional; no phone, link, email or HTML (story 14-02) */
            note?: string | null;
        };
        ApplicantDto: {
            /** @example Aïcha Bello */
            name: string;
        };
        /** @enum {string} */
        ShopCheck: "IDENTITY" | "RCCM" | "STAND_PHOTO";
        ShopCheckStateDto: {
            check: components["schemas"]["ShopCheck"];
            seen: boolean;
        };
        QueuedShopDto: {
            /** Format: uuid */
            id: string;
            /** @example page-neuve */
            slug: string;
            /** @example Page Neuve */
            name: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            status: components["schemas"]["StoreStatus"];
            /** Format: date-time */
            submittedAt: string | null;
            /** Format: date-time */
            reviewedAt: string | null;
            owner: components["schemas"]["ApplicantDto"];
            activityType: components["schemas"]["StoreActivityType"] | null;
            checks: components["schemas"]["ShopCheckStateDto"][];
            /** @description Its owner verified the shop’s number by a WhatsApp code (story 03-02); false once the account is deleted. */
            phoneVerified: boolean;
            /** @description The admin’s own application: another admin decides it (décidé par l’humain le 02/12). */
            ownedByYou: boolean;
            /** @description The owner deleted their account: « Compte supprimé », only « Refuser » is offered. */
            ownerDeleted: boolean;
        };
        ShopApplicationListDto: {
            items: components["schemas"]["QueuedShopDto"][];
        };
        ApplicantDetailDto: {
            /** @example Aïcha Bello */
            name: string;
            /** @description Null once the account is deleted. Admin only. */
            email: string | null;
            deleted: boolean;
        };
        ShopCheckDto: {
            check: components["schemas"]["ShopCheck"];
            seen: boolean;
            /** Format: date-time */
            seenAt: string | null;
            /** @example Mireille */
            seenBy: string | null;
        };
        /** @enum {string} */
        ShopDecision: "APPROVED" | "REFUSED" | "CHANGES_REQUESTED" | "REOPENED" | "CHECK_SEEN" | "CHECK_CLEARED";
        ShopDecisionDto: {
            decision: components["schemas"]["ShopDecision"];
            /** Format: date-time */
            at: string;
            /**
             * @description Who decided (the owner, for a reopening); null for the platform itself (a deleted account).
             * @example Mireille
             */
            by: string | null;
            /** @description The reason or note, plain text. */
            reason: string | null;
            /** @description The check of a CHECK_SEEN or CHECK_CLEARED line. */
            check: components["schemas"]["ShopCheck"] | null;
        };
        PreviousNoteDto: {
            note: string;
            /** Format: date-time */
            at: string;
        };
        ShopApplicationDetailDto: {
            /** Format: uuid */
            id: string;
            /**
             * @description Null until the shop is approved.
             * @example page-neuve
             */
            slug: string | null;
            /** @example Page Neuve */
            name: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            tagline: string | null;
            address: string | null;
            specialities: components["schemas"]["StoreSpeciality"][];
            activityType: components["schemas"]["StoreActivityType"] | null;
            status: components["schemas"]["StoreStatus"];
            /** @description The admin’s reason for a refusal or a change request (story 03-04). */
            reviewNote: string | null;
            /** Format: date-time */
            submittedAt: string | null;
            /** Format: date-time */
            reviewedAt: string | null;
            /**
             * Format: date-time
             * @description The last save: « Enregistré automatiquement · 14:32 ».
             */
            updatedAt: string;
            owner: components["schemas"]["ApplicantDetailDto"];
            /**
             * @description The shop’s number, in full. Admin only.
             * @example +237699124021
             */
            phone: string | null;
            ownedByYou: boolean;
            /** @description As in the queue: its owner verified this number by a WhatsApp code. */
            phoneVerified: boolean;
            checks: components["schemas"]["ShopCheckDto"][];
            history: components["schemas"]["ShopDecisionDto"][];
            previousNote: components["schemas"]["PreviousNoteDto"] | null;
        };
        ApproveShopDto: {
            /** @example Boutique vue sur place le 2 décembre. */
            note?: string;
            /** @description The applicant’s name as the desk shows it, compared as sent: the approval records it for payouts (story 08-05) */
            ownerName?: string;
        };
        ReviewedShopDto: {
            /** Format: uuid */
            id: string;
            /** @example page-neuve */
            slug: string;
            /** @example Page Neuve */
            name: string;
            city: components["schemas"]["City"];
            /** @example Bastos */
            district: string;
            status: components["schemas"]["StoreStatus"];
            /** Format: date-time */
            submittedAt: string | null;
            /** Format: date-time */
            reviewedAt: string | null;
            owner: components["schemas"]["ApplicantDto"];
        };
        RefuseShopDto: {
            /** @example Le numéro ne répond pas et le RCCM est illisible. */
            reason: string;
        };
        RequestShopChangesDto: {
            /** @example Précisez le repère : quelle pharmacie ? */
            note: string;
        };
        SetShopCheckDto: {
            /** @example true */
            seen: boolean;
        };
        ShopChecksDto: {
            checks: components["schemas"]["ShopCheckDto"][];
        };
        CallbackRequestDto: {
            /**
             * Format: uuid
             * @description The request’s journal line.
             */
            id: string;
            /** Format: date-time */
            requestedAt: string;
            /** @example Aïcha Bello */
            name: string;
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            /**
             * @description In full, for « Appeler » (`tel:`).
             * @example +237699124021
             */
            phone: string;
        };
        CallbackRequestListDto: {
            items: components["schemas"]["CallbackRequestDto"][];
        };
        TranslationAuthorDto: {
            /** @example Librairie du Centre */
            shopName: string;
            /** @example 4200 */
            billedCharacters: number;
        };
        TranslationCircuitDto: {
            open: boolean;
            /**
             * @description Why it is open; null when closed
             * @enum {string|null}
             */
            reason: "quota" | "failures" | null;
            /**
             * Format: date-time
             * @description When calls resume; null when closed
             */
            until: string | null;
        };
        TranslationOverviewDto: {
            /** @description A provider is configured (a DeepL key in production) */
            configured: boolean;
            /** @description The owner's switch */
            enabled: boolean;
            /** Format: date-time */
            changedAt: string | null;
            /** @description Billed characters since the 1st of the month (UTC) */
            monthBilledCharacters: number;
            /** @example 500000 */
            monthlyBudget: number;
            todayBilledCharacters: number;
            /** @example 200000 */
            dailyBudget: number;
            /** @example 20000 */
            shopDailyBudget: number;
            /** @description Today's five most costly shops, most first */
            topShopsToday: components["schemas"]["TranslationAuthorDto"][];
            circuit: components["schemas"]["TranslationCircuitDto"];
        };
        PutTranslationSwitchDto: {
            enabled: boolean;
            /** @example Lancement de la version anglaise. */
            reason: string;
        };
        HideRequestDto: {
            /** @example Annonce déguisée */
            reason: string;
        };
        /** @enum {string} */
        JournalKind: "shops" | "callbacks" | "moderation" | "orders" | "payments" | "settings" | "security";
        JournalActorDto: {
            /**
             * @description « Vous », « Système », a name, or « Compte supprimé »
             * @enum {string}
             */
            type: "you" | "system" | "account" | "deleted";
            /**
             * @description First name and initial, for `account` only
             * @example Joël T.
             */
            name: string | null;
        };
        JournalSubjectDto: {
            /** @enum {string} */
            type: "shop" | "account" | "edition" | "order" | "setting" | "other";
            /** Format: uuid */
            id: string;
            /**
             * @description A shop's name, an account's first name and initial, an edition's ISBN; null for a deleted account or a setting
             * @example Librairie Le Baobab
             */
            name: string | null;
            /** @description A shop whose application waits in the guichet's queue: its name opens the detail */
            openable: boolean;
            /**
             * Format: uuid
             * @description An order line about a dispute (`DISPUTE_*`, story 09-05): the dispute the line opens in « Litiges »
             */
            disputeId?: string;
        };
        JournalChangeDto: {
            /** @example status */
            field: string;
            /** @example PENDING */
            before: string | null;
            /** @example APPROVED */
            after: string | null;
        };
        JournalLineDto: {
            /** Format: uuid */
            id: string;
            /** @example SHOP_APPROVED */
            action: string;
            /** @description Null: a code no chip lists */
            kind: components["schemas"]["JournalKind"] | null;
            actor: components["schemas"]["JournalActorDto"];
            subject: components["schemas"]["JournalSubjectDto"];
            reason: string | null;
            changes: components["schemas"]["JournalChangeDto"][];
            /** Format: date-time */
            createdAt: string;
        };
        JournalPageDto: {
            /** @description Newest first, at most 50 */
            items: components["schemas"]["JournalLineDto"][];
            /** @description « Plus ancien »: the cursor of the next page; null on the last one */
            nextCursor: string | null;
        };
        FactsReportFieldDto: {
            field: components["schemas"]["FactName"];
            /** @description How many shops named it */
            shops: number;
        };
        FactsReportRowDto: {
            /** @example 9781544512280 */
            isbn13: string;
            /** @description What sellers see today (the edition's, else the stored facts) */
            facts: components["schemas"]["BookFactsDto"];
            source: components["schemas"]["FactsOrigin"] | null;
            /** @description The editions of its work (a title corrected changes them all); 0 without an edition */
            editionsOfWork: number;
            fields: components["schemas"]["FactsReportFieldDto"][];
            /** @description Shops with an open report */
            shops: number;
            notes: string[];
            /**
             * Format: date-time
             * @description The oldest open report
             */
            since: string;
        };
        FactsReportListDto: {
            /** @description One per ISBN with open reports, the oldest first */
            items: components["schemas"]["FactsReportRowDto"][];
        };
        FactsCorrectionDto: {
            title: string;
            author: string;
            publisher: string | null;
            publishedYear: number | null;
            pages: number | null;
            /**
             * @description ISO 639-1
             * @example en
             */
            language: string | null;
            /** @description Required: why (journaled) */
            reason: string;
        };
        FactsDismissDto: {
            reason?: string | null;
        };
        OwnerOrderDto: {
            /** @example BNH-0712-0001 */
            ref: string;
            status: components["schemas"]["OrderStatus"];
            mode: components["schemas"]["HandoverMode"];
            /**
             * @description The shop, as the order froze it
             * @example Page 237
             */
            shopName: string;
            /** @example Bastos */
            shopDistrict: string;
            /**
             * @example [
             *       "L’Aventure ambiguë"
             *     ]
             */
            titles: string[];
            /** @example 13000 */
            totalXaf: number;
            /**
             * Format: date-time
             * @description « Colis prêt »
             */
            readyAt: string | null;
            /** Format: date-time */
            handedOverAt: string | null;
            /** @description Confirmed by the owner by hand */
            handedOverByAdmin: boolean;
            /** @description The code is blocked after 3 locks: only a new code, or the owner, ends it */
            handoverBlocked: boolean;
            /** @description New codes the reader may still ask (review 2, P3): 0 means only the owner can end a blocked code. Null unless READY_FOR_HANDOVER */
            renewalsLeft: number | null;
        };
        OwnerHandoverDto: {
            /** @example Client sans téléphone, remise vue en boutique */
            reason: string;
        };
        OwnerDisputeLastMessageDto: {
            side: components["schemas"]["DisputeSide"];
            kind: components["schemas"]["DisputeEntryKind"];
            /** @description Its first 140 characters, if it is a text */
            text: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        OwnerDisputeRowDto: {
            /** Format: uuid */
            id: string;
            orderRef: string;
            storeName: string;
            reason: components["schemas"]["DisputeReason"];
            escalatedBy: components["schemas"]["DisputeEscalatedBy"];
            /** Format: date-time */
            openedAt: string;
            /** Format: date-time */
            escalatedAt: string;
            lastMessage: components["schemas"]["OwnerDisputeLastMessageDto"] | null;
        };
        OwnerDisputeListDto: {
            /** @description Oldest escalation first, at most 200 */
            items: components["schemas"]["OwnerDisputeRowDto"][];
            /** @description Every escalated dispute, past the 200 rows */
            total: number;
        };
        OwnerDisputeCountDto: {
            /** @description Every escalated dispute */
            total: number;
        };
        OwnerOrderStepsDto: {
            status: components["schemas"]["OrderStatus"];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            paidAt: string | null;
            /** Format: date-time */
            acceptedAt: string | null;
            /** Format: date-time */
            readyAt: string | null;
            /** Format: date-time */
            handedOverAt: string | null;
            /** @description Confirmed by hand by Binah Shelf (story 09-03) */
            handedOverByAdmin: boolean;
        };
        /** @enum {string} */
        DisputeDecidedAgainst: "SHOP" | "READER" | "NONE";
        ReaderHistoryDto: {
            opened: number;
            refunded: number;
            decidedAgainst: number;
        };
        ShopHistoryDto: {
            received: number;
            refunded: number;
            decidedAgainst: number;
        };
        DisputeHistoryDto: {
            reader: components["schemas"]["ReaderHistoryDto"];
            shop: components["schemas"]["ShopHistoryDto"];
        };
        OwnerDisputeDto: {
            /** Format: uuid */
            id: string;
            orderRef: string;
            storeName: string;
            /** @description Null once the reader’s account is deleted */
            readerName: string | null;
            order: components["schemas"]["OwnerOrderStepsDto"];
            reason: components["schemas"]["DisputeReason"];
            status: components["schemas"]["DisputeStatus"];
            itemIds: string[];
            outcome: components["schemas"]["DisputeOutcome"] | null;
            refundItemIds: string[];
            escalatedBy: components["schemas"]["DisputeEscalatedBy"] | null;
            /** Format: date-time */
            openedAt: string;
            /** Format: date-time */
            escalatedAt: string | null;
            /** Format: date-time */
            decidedAt: string | null;
            decisionReason: string | null;
            decidedAgainst: components["schemas"]["DisputeDecidedAgainst"] | null;
            /** @description Story 18-01: the owner ticked a false statement against that side */
            badFaith: boolean;
            /** @description Every line of the order, with the listing’s photo and the copy’s photos today */
            items: components["schemas"]["DisputeItemDto"][];
            entries: components["schemas"]["DisputeEntryDto"][];
            history: components["schemas"]["DisputeHistoryDto"];
        };
        DecideDisputeDto: {
            /** @description REFUND_ALL, REFUND_ITEMS (books among the dispute’s) or NO_REFUND */
            outcome: components["schemas"]["DisputeOutcome"];
            /** @description REFUND_ITEMS: the books refunded, among the dispute’s; every line of the order is REFUND_ALL. None for NO_REFUND. */
            itemIds?: string[];
            /** @description A refund: SHOP or NONE; no refund: READER (« en faveur de la boutique ») or NONE (« sans suite ») */
            decidedAgainst: components["schemas"]["DisputeDecidedAgainst"];
            /** @description Story 18-01: that party made a false statement (its fault counts double). False when absent; with NONE, DISPUTE_DECISION_INVALID. */
            badFaith?: boolean;
            /** @example Les photos montrent des pages manquantes que l’annonce ne disait pas. */
            reason: string;
        };
        /** @enum {string} */
        PayoutReviewReason: "SHOP_REJECTED" | "NAME_MISMATCH" | "REFUSED_BEFORE" | "FLAGGED_BEFORE" | "NAME_CHANGED" | "NAME_UNRECORDED";
        OwnerPayoutNumberDto: {
            /** Format: uuid */
            id: string;
            storeName: string;
            /** @description The account of the shop’s owner; null once deleted */
            ownerName: string | null;
            /** @description The owner’s name when the shop was approved; null when none was recorded */
            approvedName: string | null;
            /** @description The account’s name is not the one recorded at approval */
            nameChanged: boolean;
            operator: components["schemas"]["PayoutOperator"];
            /**
             * @description Whole: the admin calls it
             * @example +237677123421
             */
            phone: string;
            holderName: string | null;
            reason: components["schemas"]["PayoutReviewReason"];
            /** @description It would take over from an earlier number, 72 h after a confirmation */
            change: boolean;
            /** @example +237 6•• •• •• 21 */
            currentPhoneMasked: string | null;
            /** Format: date-time */
            askedAt: string;
        };
        OwnerPayoutNumberListDto: {
            items: components["schemas"]["OwnerPayoutNumberDto"][];
        };
        /**
         * @description Paid now, or about to be (72 h)
         * @enum {string}
         */
        PayablePayoutStatus: "ACTIVE" | "SCHEDULED";
        PayablePayoutNumberDto: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            storeId: string;
            /** @description Paid now, or about to be (72 h) */
            status: components["schemas"]["PayablePayoutStatus"];
            operator: components["schemas"]["PayoutOperator"];
            /** @example +237 6•• •• •• 21 */
            phoneMasked: string;
            holderName: string | null;
            /** Format: date-time */
            activeFrom: string;
        };
        PayablePayoutNumberListDto: {
            items: components["schemas"]["PayablePayoutNumberDto"][];
        };
        BlockPayoutNumberDto: {
            /** @example La boutique a appelé : ce numéro n’est pas le sien. */
            reason: string;
        };
        /** @enum {string} */
        PayoutNumberStatus: "CODE_SENT" | "HOLDER_PENDING" | "AWAITING_SHOP" | "NEEDS_OWNER" | "SCHEDULED" | "ACTIVE" | "REPLACED" | "CANCELLED" | "REFUSED";
        DecidedPayoutNumberDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["PayoutNumberStatus"];
        };
        DecidePayoutNumberDto: {
            /** @description true: this number may be paid; false: refused */
            confirm: boolean;
            /** @example Appel à la boutique : le numéro est bien celui de la propriétaire. */
            reason: string;
        };
        PricingExampleDto: {
            /** @example 10000 */
            booksXaf: number;
            /** @example 11300 */
            readerPaysXaf: number;
            /** @example 10000 */
            shopReceivesXaf: number;
            /**
             * @description Our commission
             * @example 1000
             */
            commissionXaf: number;
            /**
             * @description The provider’s fee expected
             * @example 300
             */
            providerFeeXaf: number;
        };
        PricingHistoryLineDto: {
            id: string;
            commissionRateBps: number;
            providerFeeBps: number;
            buyerShareBps: number;
            reason: string;
            actor: components["schemas"]["JournalActorDto"];
            /** Format: date-time */
            createdAt: string;
        };
        PricingSettingsDto: {
            /** @description The current setting; null while the env values apply. Sent back as `basedOnId` */
            id: string | null;
            /** @enum {string} */
            source: "SETTING" | "DEFAULT";
            /** Format: date-time */
            changedAt: string | null;
            /** @description Basis points (1 000 = 10 %) */
            commissionRateBps: number;
            providerFeeBps: number;
            /** @description The reader’s part of the total fee (10 000 = all of it) */
            buyerShareBps: number;
            example: components["schemas"]["PricingExampleDto"];
            /** @description The last 20 changes, newest first */
            history: components["schemas"]["PricingHistoryLineDto"][];
        };
        PutPricingDto: {
            /** @example 800 */
            commissionRateBps: number;
            /** @example 300 */
            providerFeeBps: number;
            /** @example 5000 */
            buyerShareBps: number;
            /** @example Tarif pilote. */
            reason: string;
            /**
             * Format: uuid
             * @description The `id` the form read; null while the env values apply
             */
            basedOnId: string | null;
        };
        OwnerEntryDto: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "FEE" | "WITHDRAWAL";
            amountXaf: number;
            /** Format: date */
            periodFrom: string | null;
            /** Format: date */
            periodTo: string | null;
            reason: string;
            actor: components["schemas"]["JournalActorDto"];
            /** Format: date-time */
            createdAt: string;
            /**
             * Format: uuid
             * @description The row this one undoes
             */
            reversesId: string | null;
            /**
             * Format: date-time
             * @description When that row was written
             */
            reversesAt: string | null;
            /**
             * Format: date-time
             * @description When this row was undone
             */
            undoneAt: string | null;
        };
        OwnerEntriesDto: {
            /** @description « À vous », never below 0: what a withdrawal may take */
            yourShareXaf: number;
            /** @description What is missing when the share would be below 0, else 0 */
            shortXaf: number;
            /**
             * Format: date
             * @description Yesterday in Douala: the last day a fee may cover
             */
            lastOverDay: string;
            /**
             * Format: date
             * @description The first finished day no fee covers since the first money received: a fee can be recorded back to it
             */
            firstUncoveredDay: string | null;
            /**
             * Format: date
             * @description That same day when more than 7 finished days are left uncovered in all, to be warned of
             */
            feesNotRecordedSince: string | null;
            /** @description Newest first, 30 a page */
            items: components["schemas"]["OwnerEntryDto"][];
            nextCursor: string | null;
        };
        OwnerEntryRefusalDto: {
            /** @enum {string} */
            code: "ABOVE_YOUR_SHARE" | "ABOVE_CASH";
            /** @description The most that can be recorded */
            amountXaf: number;
        };
        OwnerEntryExpectedDto: {
            expectedXaf: number;
            /** @description The amount typed less expected */
            gapXaf: number;
        };
        OwnerEntryPreviewDto: {
            yourShareXaf: number;
            yourShareAfterXaf: number;
            refusal: components["schemas"]["OwnerEntryRefusalDto"] | null;
            /** @description A fee with its days only */
            expected: components["schemas"]["OwnerEntryExpectedDto"] | null;
        };
        ExpectedFeeDto: {
            /** @description Each order paid in the period: its books at the rate kept on it, half up, summed */
            expectedXaf: number;
            /** @description The fees recorded whose days are all in the period, undone ones left out */
            recordedXaf: number;
            /** @description Recorded less expected. A gap is normal and never alerts */
            gapXaf: number;
        };
        CreateOwnerEntryDto: {
            /**
             * Format: uuid
             * @description Chosen by the page before the first tap, sent again with a retry
             */
            id: string;
            /** @enum {string} */
            kind: "FEE" | "WITHDRAWAL";
            /** @example 3000 */
            amountXaf: number;
            /**
             * Format: date
             * @description A fee only: its first day, in Douala
             */
            periodFrom?: string;
            /**
             * Format: date
             * @description A fee only: its last day, yesterday at the latest, 92 days at most from the first
             */
            periodTo?: string;
            /** @example Relevé du tableau de bord. */
            reason: string;
            /** @description It is another operation, though the same amount was recorded within 24 h */
            confirmed?: boolean;
        };
        UndoOwnerEntryDto: {
            /**
             * Format: uuid
             * @description Chosen by the page before the first tap, sent again with a retry
             */
            id: string;
            /** @example Relevé du tableau de bord. */
            reason: string;
        };
        LateOrderDto: {
            /** @example BNH-1612-0042 */
            ref: string;
            shopName: string;
            /** Format: date-time */
            paidAt: string;
            /** @description Whole CFA francs held for the order, from the ledger */
            heldXaf: number;
            /** @description A dispute is open on the order */
            disputeOpen: boolean;
        };
        LateOrderListDto: {
            /** @description Every such order, past the rows sent */
            total: number;
            /** @description The oldest payment first, at most 100 */
            orders: components["schemas"]["LateOrderDto"][];
        };
        LateOrderCountDto: {
            /** @description Every paid order not handed over after 7 days, its money held */
            total: number;
        };
        LaterStopDto: {
            /** @description A cause journaled since the last restart */
            code: string;
            /** Format: date-time */
            at: string;
        };
        MoneyOutQueuedDto: {
            /** @description The transfers waiting, payouts and refunds alike */
            count: number;
            /** @description What of them was not paid yet, whole CFA francs */
            amountXaf: number;
        };
        MoneyOutDto: {
            /** @description `MONEY_OUT`: off, nothing leaves whatever the gate says */
            enabled: boolean;
            stopped: boolean;
            stopCode: string | null;
            /** Format: uuid */
            stopId: string | null;
            /** Format: date-time */
            stoppedAt: string | null;
            /** @description `RESTORE` only, which stays on screen: the latest other cause journaled since the last restart */
            laterStop: components["schemas"]["LaterStopDto"] | null;
            /**
             * Format: date-time
             * @description `DAILY_LIMIT` only: before then, a restart stops again at once
             */
            roomAt: string | null;
            queued: components["schemas"]["MoneyOutQueuedDto"];
            /** @description The most that may leave in 24 h (`MONEY_OUT_DAILY_MAX_XAF`) */
            dailyMaxXaf: number;
        };
        RestartMoneyOutDto: {
            /** @example Numéro vérifié au téléphone avec la boutique. */
            reason: string;
            /**
             * Format: uuid
             * @description The stop the page showed (`stopId`): no other is lifted
             */
            stopId: string | null;
        };
        /** @enum {string} */
        DeskPayoutStatus: "QUEUED" | "HELD" | "UNKNOWN" | "PAID" | "FAILED";
        /**
         * @description What the desk may do now; the API checks again
         * @enum {string}
         */
        DeskPayoutAction: "resume" | "cancel" | "clearNumber";
        /** @enum {string} */
        PayoutPartState: "SENDING" | "ACCEPTED" | "PENDING" | "SUCCEEDED" | "CANCELLED" | "UNKNOWN" | "REQUIRES_REVIEW";
        PayoutPartDto: {
            amountXaf: number;
            state: components["schemas"]["PayoutPartState"];
            /** Format: date-time */
            at: string;
        };
        DeskPayoutDto: {
            /** Format: uuid */
            id: string;
            shopName: string;
            /**
             * Format: date
             * @description Its day in Douala
             */
            day: string;
            amountXaf: number;
            /** @description What MMGate confirmed as paid so far */
            sentXaf: number;
            /** @example +237 6•• •• •• 21 */
            numberMasked: string;
            status: components["schemas"]["DeskPayoutStatus"];
            /** @description Why it is held or failed */
            reason: string | null;
            /** @description What the desk may do now; the API checks again */
            actions: components["schemas"]["DeskPayoutAction"][];
            /** @description Held, and the shop cannot be paid on this number now (« Relancer » is not offered); or refused (`REFUSED`), and the shop cannot be paid on any number now */
            notPayable: boolean;
            /** @description Held, and what is left is above the whole 24 h limit: « Relancer » is not offered */
            overDailyMax: boolean;
            /** @description Held, and what is left does not fit in the 24 h now: « Relancer » is not offered, it would stop every send */
            noRoom: boolean;
            /**
             * Format: date-time
             * @description `noRoom` only: from when it fits, if nothing else is queued; null when no time alone frees it
             */
            roomAt: string | null;
            /** @description Queued, and nothing of it leaves now: the gate stopped or `MONEY_OUT` off */
            waiting: boolean;
            /** @description Each call to MMGate, oldest first */
            parts: components["schemas"]["PayoutPartDto"][];
        };
        DeskPayoutListDto: {
            /** @description Newest first, 20 a page */
            items: components["schemas"]["DeskPayoutDto"][];
            nextCursor: string | null;
            /** @description How many need a decision, whatever the filter */
            attentionCount: number;
        };
        DeskReasonDto: {
            /** @example Numéro vérifié au téléphone avec la boutique. */
            reason: string;
        };
        /** @enum {string} */
        ReconciliationVerdict: "MATCH" | "IN_FLIGHT" | "FEES" | "DRIFT";
        /** @enum {string} */
        ReconciliationFailure: "UNREACHABLE" | "REFUSED" | "NOT_A_BALANCE" | "MOVING";
        MoneyRunDto: {
            /**
             * Format: date-time
             * @description When it was last tried
             */
            at: string;
            verdict: components["schemas"]["ReconciliationVerdict"] | null;
            failure: components["schemas"]["ReconciliationFailure"] | null;
            /** @description A failed night with no try left (08:00 passed, or an earlier day) */
            final: boolean;
            /** @description A night comparison older than the last one due: the job has not run since */
            stale: boolean;
            /** @description MMGate’s balance, rounded down */
            soldeXaf: number | null;
            /** @description What the ledger says MMGate holds */
            cashXaf: number | null;
            /** @description Paid by MMGate, not yet written in the ledger */
            paidNotBookedXaf: number | null;
            inFlightOutXaf: number | null;
            inFlightInXaf: number | null;
            /** @description The most MMGate’s fees not recorded can be */
            feeMaxXaf: number | null;
            /** @description SOLDE − (ledger − paid not written): below 0, MMGate has less */
            differenceXaf: number | null;
            /** @description Payments received with no entry */
            unbooked: number;
            /** @description Entries with no such payment */
            stray: number;
            /** @description Ended payouts or refunds wrongly written */
            payouts: number;
        };
        MoneyTotalsDto: {
            heldXaf: number;
            setAsideXaf: number;
            /** @description The sum of the shops’ balances above 0 */
            availableXaf: number;
            /** @description The sum of the shops’ balances below 0, as a positive figure */
            owedByShopsXaf: number;
            inFlightXaf: number;
            refundsXaf: number;
            revenueXaf: number;
            providerFeesXaf: number;
            withdrawnXaf: number;
            /** @description Earned − MMGate’s fees − withdrawn − owed by shops, never below 0 */
            yoursXaf: number;
        };
        MoneyCountsDto: {
            /** @description Payouts and refunds held or unknown */
            sendingsWaiting: number;
            /** @description Payments in doubt that wait for a check */
            operationsToCheck: number;
            /** @description Payments received too late this month */
            latePayments: number;
        };
        MoneyViewDto: {
            /** @description The provider is the simulated one: its balance says nothing real */
            simulated: boolean;
            /** @description The last night’s comparison */
            night: components["schemas"]["MoneyRunDto"] | null;
            /** @description A comparison by hand newer than the night’s */
            byHand: components["schemas"]["MoneyRunDto"] | null;
            /**
             * Format: date-time
             * @description The last comparison MMGate answered
             */
            lastComparedAt: string | null;
            /** @description When the night has no verdict: the last comparison that had one, a night’s or one by hand, made before or after it */
            answeredNight: components["schemas"]["MoneyRunDto"] | null;
            /**
             * Format: date-time
             * @description When the night has no verdict: when MMGate last answered a comparison
             */
            silentSince: string | null;
            totals: components["schemas"]["MoneyTotalsDto"];
            counts: components["schemas"]["MoneyCountsDto"];
        };
        ShopMoneyDto: {
            storeId: string;
            name: string;
            heldXaf: number;
            availableXaf: number;
            owedXaf: number;
            inFlightXaf: number;
        };
        ShopMoneyListDto: {
            /** @description Those that owe first, then by what is available; 50 at most */
            shops: components["schemas"]["ShopMoneyDto"][];
            /** @description For the next page; null on the last one */
            nextCursor: string | null;
        };
        MoneyComparedDto: {
            run: components["schemas"]["MoneyRunDto"];
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    HealthController_check: {
        parameters: {
            query?: {
                /** @description 1: check the database too (1 s at most) */
                deep?: "1";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The API answers (and its database, with deep=1) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description With deep=1: the database does not answer */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    BooksController_getBookPage: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language, fr or en (anything else reads as fr): each offer's description comes in it when translated */
                "accept-language"?: string;
            };
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookPageDto"];
                };
            };
            /** @description Unknown book */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SearchController_search: {
        parameters: {
            query?: {
                /** @description Title, author, publisher or ISBN; trimmed, 1 to 100 characters. Optional only when a filter is set. */
                q?: string;
                /** @description One rayon */
                rayon?: components["schemas"]["Rayon"];
                /** @description Any of these conditions; repeat the field (`condition=NEW&condition=GOOD`) */
                condition?: ("NEW" | "LIKE_NEW" | "VERY_GOOD" | "GOOD" | "ACCEPTABLE")[];
                /** @description Whole CFA francs; at most `priceMax` */
                priceMin?: number;
                /** @description Whole CFA francs */
                priceMax?: number;
                /** @description ISO 639-1 */
                language?: string;
                /** @description The reader's page language (story 15-03): at an equal match, its books come first. Never a filter. */
                lang?: "fr" | "en";
                city?: components["schemas"]["City"];
                /** @description A shop's slug; an unknown one leaves no result */
                store?: string;
                sort?: components["schemas"]["SearchSort"];
                page?: number;
                /** @description The `next` of the previous page: continue right after its last book (the continued list). Not with `page`. */
                after?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SearchResultsDto"];
                };
            };
            /** @description `INVALID_QUERY` (out of bounds, or absent with no filter), `INVALID_FILTER` (an unknown or malformed filter or sort, a minimum price above the maximum), `INVALID_CURSOR` (an `after` that is not a `next`, with `page`, or made for another sort), or `VALIDATION_FAILED` for an unknown field or a bad page */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description `SEARCH_TOO_SLOW`: the database stopped the search at its time limit */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SearchController_copies: {
        parameters: {
            query?: {
                /** @description Title, author, publisher or ISBN; trimmed, 1 to 100 characters. Optional only when a filter is set. */
                q?: string;
                /** @description One rayon */
                rayon?: components["schemas"]["Rayon"];
                /** @description Any of these conditions; repeat the field (`condition=NEW&condition=GOOD`) */
                condition?: ("NEW" | "LIKE_NEW" | "VERY_GOOD" | "GOOD" | "ACCEPTABLE")[];
                /** @description Whole CFA francs; at most `priceMax` */
                priceMin?: number;
                /** @description Whole CFA francs */
                priceMax?: number;
                /** @description ISO 639-1 */
                language?: string;
                /** @description The reader's page language (story 15-03): at an equal match, its books come first. Never a filter. */
                lang?: "fr" | "en";
                city?: components["schemas"]["City"];
                /** @description A shop's slug; an unknown one leaves no result */
                store?: string;
                sort?: components["schemas"]["SearchSort"];
                page?: number;
                /** @description The `next` of the previous page: continue right after its last book (the continued list). Not with `page`. */
                after?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CopyResultsDto"];
                };
            };
            /** @description `INVALID_FILTER` (no `store`, an unknown or malformed filter or sort), `INVALID_QUERY` (out of bounds), `INVALID_CURSOR` (an `after` that is not a `next` of this list, with `page`, or made for another sort or search), or `VALIDATION_FAILED` for an unknown field or a bad page */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description `SEARCH_TOO_SLOW`: the database stopped the search at its time limit */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SearchController_suggest: {
        parameters: {
            query: {
                /** @description Title, author or ISBN; trimmed, 2 to 100 characters */
                q: string;
                /** @description The reader's page language (story 15-03), as for the full search */
                lang?: "fr" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cached for 30 s (Cache-Control, shared caches included). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SuggestResultsDto"];
                };
            };
            /** @description `INVALID_QUERY` (fewer than 2 or more than 100 characters), or `VALIDATION_FAILED` for an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description `SEARCH_TOO_SLOW`: the database stopped the search at its time limit */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    HomeController_home: {
        parameters: {
            query?: {
                /** @description The reader's page language (story 15-14): the titles and covers of its language. Without it, French. */
                lang?: "fr" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cached for 60 s (Cache-Control, shared caches included). Not rate-limited. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HomeDto"];
                };
            };
            /** @description `VALIDATION_FAILED`: a language other than fr or en, or an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description `HOME_TOO_SLOW`: the database stopped the home at its time limit */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DiscoverController_shelves: {
        parameters: {
            query?: {
                /** @description The reader's page language (story 15-14): the titles and covers of its language. Without it, French. */
                lang?: "fr" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cached for 60 s (Cache-Control, shared caches included). Not rate-limited. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DiscoverDto"];
                };
            };
            /** @description `VALIDATION_FAILED`: a language other than fr or en, or an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description `DISCOVER_TOO_SLOW`: the database stopped the shelves at their time limit */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SitemapBooksController_list: {
        parameters: {
            query?: {
                /** @description The previous page's `nextCursor` */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookSitemapPageDto"];
                };
            };
            /** @description `VALIDATION_FAILED`: a cursor that is not a slug, or an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_register: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegisterDto"];
            };
        };
        responses: {
            /** @description Signed in: sets the session cookies */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionUserDto"];
                };
            };
            /** @description TERMS_REQUIRED (the box not ticked), or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TERMS_VERSION_CHANGED (another version than the current one), or EMAIL_TAKEN */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_login: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginDto"];
            };
        };
        responses: {
            /** @description Signed in: sets the session cookies */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionUserDto"];
                };
            };
            /** @description INVALID_CREDENTIALS */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: five failures a minute per address and email, 30 attempts a minute per address */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_refresh: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Renewed: sets new session cookies */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionUserDto"];
                };
            };
            /** @description UNAUTHENTICATED: no session to renew; the cookies are cleared */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed out, or was not signed in */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_forgotPassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ForgotPasswordDto"];
            };
        };
        responses: {
            /** @description Asked: a link is on its way if an account exists */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 3 requests in 15 minutes per email and per address */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_resetPassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResetPasswordDto"];
            };
        };
        responses: {
            /** @description Password changed; every session revoked, the cookies cleared */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description RESET_TOKEN_INVALID (unknown, used or expired link), or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_changePassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangePasswordDto"];
            };
        };
        responses: {
            /** @description Password set; the other sessions revoked, this one renewed (or, without its refresh cookie, signed out) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PasswordChangedDto"];
                };
            };
            /** @description INVALID_CREDENTIALS (wrong current password), or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REAUTH_REQUIRED: a first password needs a Google or Facebook sign-in of less than 10 minutes */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: five wrong passwords a minute per address and email */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_sendConfirmation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResendConfirmationDto"];
            };
        };
        responses: {
            /** @description A link is on its way, unless the address is already confirmed */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 3 requests in 15 minutes per email and per address */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_confirmEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmEmailDto"];
            };
        };
        responses: {
            /** @description Address confirmed */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description CONFIRM_TOKEN_INVALID (unknown, used or expired link), or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AuthController_me: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionUserDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    MeController_me: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    MeController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeleteAccountDto"];
            };
        };
        responses: {
            /** @description Account deleted, signed out everywhere */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description INVALID_CREDENTIALS (wrong or missing current password), or VALIDATION_FAILED (neither « SUPPRIMER » nor « DELETE » typed) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REAUTH_REQUIRED: sign in with Google or Facebook again first */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    MeController_update: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateProfileDto"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountDto"];
                };
            };
            /** @description VALIDATION_FAILED: an empty name or one over 80 characters, a language other than fr or en, or neither sent */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    MeController_acceptTerms: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AcceptTermsDto"];
            };
        };
        responses: {
            /** @description The current terms are recorded as accepted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description TERMS_REQUIRED (the box not ticked), or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TERMS_VERSION_CHANGED: another version than the current one was shown */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    MeController_sessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceSessionDto"][];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    MeController_signOutDevice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description That device is signed out */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SESSION_NOT_FOUND: not one of the reader’s live sessions */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    MeController_signOutOthers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Every other device is signed out */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SocialController_providers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The configured sign-in services; none without keys */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SocialProvidersDto"];
                };
            };
        };
    };
    SocialController_pending: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SocialPendingDto"];
                };
            };
        };
    };
    SocialController_start: {
        parameters: {
            query?: {
                /** @description Where to go once signed in: a path of this site */
                next?: unknown;
            };
            header?: never;
            path: {
                provider: components["schemas"]["SocialProvider"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description To the provider’s consent page */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description NOT_FOUND: an unknown or unconfigured provider */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SocialController_callback: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                provider: components["schemas"]["SocialProvider"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description To `next`, `/complete-email` or `/login?social=cancelled|failed|email_exists|already_linked&social_provider=…` */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description NOT_FOUND: an unknown or unconfigured provider */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SocialController_requestEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SocialEmailDto"];
            };
        };
        responses: {
            /** @description A link is on its way; this browser’s pending cookie holds its hash (same expiry) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SOCIAL_LINK_INVALID (no sign-in waiting in this browser), or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 3 requests in 15 minutes per email and per address */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SocialController_confirmEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SocialEmailConfirmDto"];
            };
        };
        responses: {
            /** @description Signed in: sets the session cookies */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SocialSignedInDto"];
                };
            };
            /** @description SOCIAL_LINK_INVALID (another browser, a stale or wrong link), or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SOCIAL_ALREADY_LINKED (details.provider): that account has another account of this provider */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SecondFactorController_status: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SecondFactorStatusDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SecondFactorController_setup: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A new secret, pending until its first code; replaces an unconfirmed one */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SecondFactorSetupDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_ENROLLED */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 5 setups in 15 minutes per account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SecondFactorController_confirm: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SecondFactorCodeDto"];
            };
        };
        responses: {
            /** @description Enrolled; this session holds the second factor; the recovery codes, shown once */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SecondFactorEnrolledDto"];
                };
            };
            /** @description SECOND_FACTOR_INVALID or VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED: an access token naming no session; renew it first */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_NOT_ENROLLED (no setup) or SECOND_FACTOR_ENROLLED */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 5 wrong codes in 15 minutes per account, then locked 15 minutes, or 24 hours for the third lock within a day (retryAfterSeconds gives the real wait) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SecondFactorController_verify: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SecondFactorVerifyDto"];
            };
        };
        responses: {
            /** @description This session holds the second factor for 12 hours */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SecondFactorVerifiedDto"];
                };
            };
            /** @description SECOND_FACTOR_INVALID, or VALIDATION_FAILED (neither or both of code and recoveryCode) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED: an access token naming no session; renew it first */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_NOT_ENROLLED */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 5 wrong codes in 15 minutes per account, then locked 15 minutes, or 24 hours for the third lock within a day (retryAfterSeconds gives the real wait) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShelfController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShelfDto"];
                };
            };
            /** @description VALIDATION_FAILED: a field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShelfController_seeDrops: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SeeDropsDto"];
            };
        };
        responses: {
            /** @description The drops shown are seen (the others stay); the alerts themselves are not changed */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED: a field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShelfController_keep: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                listingId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["NoFieldsDto"];
            };
        };
        responses: {
            /** @description Already kept: nothing changed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Kept */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED: a field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHELF_FULL: 500 copies kept already */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShelfController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                listingId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["NoFieldsDto"];
            };
        };
        responses: {
            /** @description No longer kept (also when it was not) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED: a field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    NotificationPreferencesController_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyNotificationsDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    NotificationPreferencesController_set: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SetNotificationKindDto"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyNotificationsDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    NotificationPreferencesController_consent: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GiveNotificationConsentDto"];
            };
        };
        responses: {
            /** @description Yes said for the verified number: the four kinds are on */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyNotificationsDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PHONE_NOT_VERIFIED: no number verified within 30 days; PHONE_CHANGED: not the number the page showed (verifiedAt) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    NotificationPreferencesController_withdraw: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Nothing is sent any more */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ReaderRequestsController_list: {
        parameters: {
            query?: {
                tab?: "popular" | "recent" | "found";
                /** @description One city; none: every city */
                city?: components["schemas"]["City"];
                /** @description The `nextCursor` of the previous page */
                cursor?: string;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Anonymous: never a reader’s id or name. Hidden requests left out; open ones only before their 60 days */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicRequestsDto"];
                };
            };
            /** @description INVALID_CURSOR: a `cursor` that is not a `nextCursor`; VALIDATION_FAILED: an unknown tab, city or field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ReaderRequestsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateRequestDto"];
            };
        };
        responses: {
            /** @description Published at once, OPEN for 60 days, seen by the approved shops of its city */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyRequestDto"];
                };
            };
            /** @description VALIDATION_FAILED, `details` naming each field: title 2–120 characters once trimmed, author ≤ 80, details ≤ 160, no hidden character, no phone, link, email or HTML (`TEXT_CONTAINS_*`, story 14-02); city one of `City`; an unknown field (story 11-09: a budget too). BOOK_NOT_FOUND: `bookSlug` names no book */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_OPEN_REQUESTS: 10 open requests already (owner decision 7) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 10 requests a minute from one account (`Retry-After`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ReaderRequestsController_mine: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyRequestsDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ReaderRequestsController_support: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « moi aussi »: idempotent, counted once */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestSupportDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REQUEST_NOT_FOUND: no such open request */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_REQUEST: the caller’s own request */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 60 a minute from one account (`Retry-After`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ReaderRequestsController_unsupport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « vous aussi » withdrawn: idempotent */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestSupportDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REQUEST_NOT_FOUND: no such open request */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 60 a minute from one account (`Retry-After`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerRequestsController_list: {
        parameters: {
            query?: {
                /** @description popular: every open request; mine-shelves: the green dot; school; answered: « Mes réponses » */
                tab?: "popular" | "mine-shelves" | "school" | "answered";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The open requests of the shop’s city in the tab (story 11-05), most wanted first, with the four tabs’ counts; never the reader. Opening it is the shop’s visit: the navigation’s count starts again */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerRequestsDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown tab */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerRequestsController_count: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Demandes » in the navigation (story 11-05): new open requests of the city since the shop’s last visit, not answered */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerRequestsCountDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerRequestsController_report: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Signaler » (story 11-05): the owner reads it in the journal; the request stays (only the owner hides one). Reported twice: one line */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REQUEST_NOT_FOUND: unknown, of another city, no longer open, hidden, or past its 60 days */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 10 reports a minute from one account (`Retry-After`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ConnectedHomeController_connectedHome: {
        parameters: {
            query?: {
                /** @description The reader's page language (story 15-14): the titles and covers of its language. Without it, French. */
                lang?: "fr" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The reader’s own home; `Cache-Control: private, no-store`. A block that fails is left out. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConnectedHomeDto"];
                };
            };
            /** @description VALIDATION_FAILED: a language other than fr or en, or an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ConnectedHomeController_putTastes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutTastesDto"];
            };
        };
        responses: {
            /** @description The reader’s tastes now; the picks follow at once (outside the weekly stability) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TastesDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown taste, one twice, or another field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 30 saves a minute from one account (`perUserTastes`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ConnectedHomeController_recordView: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RecordViewDto"];
            };
        };
        responses: {
            /** @description Recorded, at most once per book and Douala day; never shown to shops */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description BOOK_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 300 a day from one account (`perUserView`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    IdeasController_send: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PostIdeaDto"];
            };
        };
        responses: {
            /** @description Saved; the same text again within a minute answers the same idea */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IdeaSentDto"];
                };
            };
            /** @description VALIDATION_FAILED: text of 10 to 1 000 characters, page a path of the site */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 5 ideas a day per account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminIdeasController_list: {
        parameters: {
            query?: {
                state?: "unread" | "all";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IdeaListDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminIdeasController_unreadCount: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IdeaUnreadCountDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminIdeasController_markRead: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Read (again: nothing changes) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description IDEA_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminShopsController_list: {
        parameters: {
            query?: {
                /** @description A part of the name or the district, without case or accents */
                q?: string;
                /** @description Both when absent */
                status?: "approved" | "suspended";
                /** @description The `nextCursor` of the previous page */
                cursor?: string;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminShopListDto"];
                };
            };
            /** @description VALIDATION_FAILED; INVALID_CURSOR */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminShopsController_suspend: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ShopModerationReasonDto"];
            };
        };
        responses: {
            /** @description Suspended (or already): hidden from every public page, its owner’s writes refused */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopStandingDto"];
                };
            };
            /** @description VALIDATION_FAILED: a reason of 5 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_SUSPENDABLE: the shop is pending, refused, a draft or awaiting changes */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminShopsController_reinstate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ShopModerationReasonDto"];
            };
        };
        responses: {
            /** @description Approved again (or already): public again, as it was */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopStandingDto"];
                };
            };
            /** @description VALIDATION_FAILED: a reason of 5 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_SUSPENDABLE: the shop is pending, refused, a draft or awaiting changes */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminListingsController_list: {
        parameters: {
            query?: {
                /** @description A part of the title, the author or the shop’s name, without case or accents; empty: the newest */
                q?: string;
                /** @description One shop’s copies only */
                shop?: string;
                /** @description online: published copies; removed: copies the owner removed */
                status?: "online" | "removed";
                /** @description The `nextCursor` of the previous page */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminListingListDto"];
                };
            };
            /** @description VALIDATION_FAILED; INVALID_CURSOR */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminListingsController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ListingModerationReasonDto"];
            };
        };
        responses: {
            /** @description REMOVED (or already): out of every public read, its seller’s writes refused, its stock and holds untouched */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModeratedListingDto"];
                };
            };
            /** @description VALIDATION_FAILED: a reason of 5 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminListingsController_restore: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ListingModerationReasonDto"];
            };
        };
        responses: {
            /** @description Back to the status it had when removed (or unchanged when not removed) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModeratedListingDto"];
                };
            };
            /** @description VALIDATION_FAILED: a reason of 5 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminReportsController_queue: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportedCopyListDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminReportsController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                listingId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ListingModerationReasonDto"];
            };
        };
        responses: {
            /** @description The copy REMOVED (10-04, journaled with the reason) and its open reports closed REMOVED, together; a copy already REMOVED stays so, its reports closed with one REPORT_CLOSED_REMOVED line carrying the reason */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportsClosedDto"];
                };
            };
            /** @description VALIDATION_FAILED: a reason of 5 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND; REPORT_NOT_FOUND: no open report left on the copy (nothing changed) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminReportsController_dismiss: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                listingId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Its open reports closed DISMISSED, one REPORT_DISMISSED journal line; the copy stays as it is */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportsClosedDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND; REPORT_NOT_FOUND: no open report left on the copy */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ReportsController_report: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PostListingReportDto"];
            };
        };
        responses: {
            /** @description The reader’s open report of this copy: no second row */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ListingReportSentDto"];
                };
            };
            /** @description Saved */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ListingReportSentDto"];
                };
            };
            /** @description VALIDATION_FAILED: a reason of the list; a note of 1 to 300 characters, required for OTHER */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or not on sale (draft, withdrawn, removed, shop not approved) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_LISTING: a copy of the reader’s own shop */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: 10 reports a day per account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DisputesController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The latest dispute of the order (or null), and the reasons open now */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DisputesController_open: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OpenDisputeDto"];
            };
        };
        responses: {
            /** @description Opened (OPEN; ESCALATED at once for CODE_CONTESTED or a 4th dispute in 90 days) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description VALIDATION_FAILED (a reason of the list, a text of 10 to 1 000 characters without contact details); DISPUTE_ITEMS_INVALID; PHOTO_NOT_AVAILABLE */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_WINDOW_CLOSED: outside the reason’s window; DISPUTE_ALREADY_OPEN; DISPUTE_ALREADY_SETTLED: the order was refunded or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_PHOTO_REQUIRED: WRONG_BOOK, CONDITION_NOT_AS_DESCRIBED and DAMAGED_OR_PAGES_MISSING need a photo */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DisputesController_message: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DisputeMessageDto"];
            };
        };
        responses: {
            /** @description The message added to the thread */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description VALIDATION_FAILED; PHOTO_NOT_AVAILABLE */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DisputesController_resolve: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description RESOLVED with no refund (the reader settles, or confirms the shop’s « résolu ») */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_ALREADY_ESCALATED: Binah Shelf decides; DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DisputesController_escalate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ESCALATED: Binah Shelf looks at it (story 09-05) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_TOO_EARLY: before 24 h after the opening; DISPUTE_ALREADY_ESCALATED; DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDisputesController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The latest dispute of the parcel (or null), with each book’s picking tick and its copy’s photos */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another shop’s */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDisputesController_message: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DisputeMessageDto"];
            };
        };
        responses: {
            /** @description The message added; the shop’s first answer turns the dispute SHOP_ANSWERED */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description VALIDATION_FAILED; PHOTO_NOT_AVAILABLE */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another shop’s; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDisputesController_refund: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RefundDisputeDto"];
            };
        };
        responses: {
            /** @description RESOLVED by the shop: REFUND_ALL (every line) or REFUND_ITEMS (lines of the dispute). No money moves here (epic 08) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description VALIDATION_FAILED; DISPUTE_REFUND_INVALID: neither the whole order nor lines of the dispute */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another shop’s; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_ALREADY_ESCALATED: Binah Shelf decides; DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDisputesController_disagree: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DisagreeDisputeDto"];
            };
        };
        responses: {
            /** @description « Je ne suis pas d’accord »: SHOP_ANSWERED */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description VALIDATION_FAILED; PHOTO_NOT_AVAILABLE */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another shop’s; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDisputesController_resolve: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Marquer comme résolu »: proposed; the reader confirms it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another shop’s; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_ALREADY_ESCALATED: Binah Shelf decides; DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDisputesController_escalate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ESCALATED: Binah Shelf looks at it (story 09-05) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DisputeViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another shop’s; DISPUTE_NOT_FOUND: no dispute on this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_TOO_EARLY: before 24 h after the opening; DISPUTE_ALREADY_ESCALATED; DISPUTE_CLOSED: the latest dispute is settled or decided */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    RatingsController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The reader’s own rating of the shop, and whether one may still be sent */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderRatingDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another reader's, or not paid */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    RatingsController_rate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SendShopRatingDto"];
            };
        };
        responses: {
            /** @description Sent, final; public at once when the shop has already rated */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderRatingDto"];
                };
            };
            /** @description VALIDATION_FAILED: 1 to 5 stars, the reader’s tags, a comment of 500 characters at most without contact details nor HTML */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another reader's, or not paid */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATING_OWN_SHOP; RATING_WINDOW_CLOSED: not handed over, or more than 7 days ago; RATING_ALREADY_SENT */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    RatingsController_received: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The tags shops gave the caller, from 3 shops on; read by the caller only */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReceivedTagsDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerRatingsController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The shop’s own rating of the reader, and whether one may still be sent */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderRatingDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another shop’s, or not paid */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerRatingsController_rate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SendReaderRatingDto"];
            };
        };
        responses: {
            /** @description Sent, final; public at once when the reader has already rated */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderRatingDto"];
                };
            };
            /** @description VALIDATION_FAILED: at least one of the shop’s tags, nothing else */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another shop’s, or not paid */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATING_OWN_SHOP; RATING_WINDOW_CLOSED: not handed over, more than 7 days ago, or the reader’s account is gone; RATING_ALREADY_SENT */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerRatingsController_list: {
        parameters: {
            query?: {
                /** @description The previous page’s `next` */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What the shop’s public page says, each comment with its order’s ref */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerRatingsDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown cursor */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerRatingsController_reply: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReplyRatingDto"];
            };
        };
        responses: {
            /** @description The shop’s one answer, public */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerRatingDto"];
                };
            };
            /** @description VALIDATION_FAILED: 1 to 500 characters without contact details nor HTML */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATING_NOT_FOUND: unknown, another shop’s, without a comment, not published or hidden */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATING_ALREADY_ANSWERED */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_REQUESTS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    StoreRatingsController_list: {
        parameters: {
            query?: {
                /** @description The previous page’s `next` */
                cursor?: string;
            };
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Comments; the mean and tags from 3 readers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreRatingsDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown cursor */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description STORE_NOT_FOUND: unknown, or not approved */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminRatingsController_hide: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HideRatingDto"];
            };
        };
        responses: {
            /** @description Hidden, journaled with the reason; already hidden: the same answer, no second line */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HiddenRatingDto"];
                };
            };
            /** @description VALIDATION_FAILED: a reason of 5 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATING_NOT_FOUND: no published comment of this id */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CartController_read: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CartDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CartController_clear: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The cart is empty */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED: an unknown field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 30 cart writes a minute from one account (`Retry-After`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CartController_count: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CartCountDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CartController_put: {
        parameters: {
            query?: {
                /** @description true: empty a cart of another shop first, in the same transaction */
                replace?: "true" | "false";
            };
            header?: never;
            path: {
                listingId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutCartItemDto"];
            };
        };
        responses: {
            /** @description The line is set (added if new); the cart as it now is */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CartDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CART_OTHER_SHOP: the cart holds another shop's copies, `details.store` ({ slug, name } of the cart's shop, or null); COPY_UNAVAILABLE: not for sale, or none available; QUANTITY_UNAVAILABLE: fewer available than asked, `details.available`; SHOP_PAUSED: the shop paused its orders today (story 07-03) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 30 cart writes a minute from one account (`Retry-After`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CartController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                listingId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The line is gone (or was never there) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED: an unknown field was sent (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 30 cart writes a minute from one account (`Retry-After`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CheckoutController_read: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutDto"];
                };
            };
            /** @description VALIDATION_FAILED: any query field (the reader comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    OrdersController_list: {
        parameters: {
            query?: {
                /** @description The tab: `active` (unpaid, paid, in preparation, ready), `received` (epic 09: none yet), `all` */
                status?: "all" | "active" | "received";
                /** @description The `nextCursor` of the previous page */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Mes commandes » (story 07-05): the reader’s orders of a tab, newest first, 20 a page, the tabs’ counts; overdue unpaid orders are expired first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderListDto"];
                };
            };
            /** @description INVALID_CURSOR: a `cursor` that is not a `nextCursor`; VALIDATION_FAILED: an unknown tab or field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    OrdersController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlaceOrderDto"];
            };
        };
        responses: {
            /** @description This key already made this order: the same one, nothing new */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderDto"];
                };
            };
            /** @description Created from the cart, awaiting payment, its copies held 15 minutes; the cart is emptied */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderDto"];
                };
            };
            /** @description VALIDATION_FAILED: a missing key, terms not accepted, a field the mode does not take or lacks, a phone not from Cameroon (« Numéro camerounais attendu (6XX XX XX XX). »), or an unknown field (the buyer comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CART_EMPTY; COPIES_UNAVAILABLE (`details.listingIds`); TOO_MANY_PENDING_ORDERS (3 orders already await payment with live holds); SHOP_PAUSED (`details.until`); HANDOVER_CHANGED: the zone, fee, district, slot or saved address no longer matches the shop’s options (`details.options`, as `GET /v1/checkout`): nothing written, the cart kept; CART_CHANGED: the books total now (a line or a price changed since the page) is not `booksXaf`, or the lines and their copies’ languages are not those of `cartKey` (`details.booksXaf`): nothing written, the cart kept; SERVICE_FEE_CHANGED (story 08-03): the service fee at the rates of now is not `serviceFeeXaf` (`details.serviceFeeXaf`): nothing written, the cart kept */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED (`Retry-After`): more than 20 orders a minute from one client, or more than 5 attempts a minute or 20 an hour from one account; nothing written */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    OrdersController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderDto"];
                };
            };
            /** @description VALIDATION_FAILED: a missing key, terms not accepted, a field the mode does not take or lacks, a phone not from Cameroon (« Numéro camerounais attendu (6XX XX XX XX). »), or an unknown field (the buyer comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    OrdersController_cancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NoFieldsDto"];
            };
        };
        responses: {
            /** @description Cancelled (story 07-05): its holds released, its copies back on the shelf; already cancelled: the same answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderDto"];
                };
            };
            /** @description VALIDATION_FAILED: a missing key, terms not accepted, a field the mode does not take or lacks, a phone not from Cameroon (« Numéro camerounais attendu (6XX XX XX XX). »), or an unknown field (the buyer comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_CANCELLABLE: no longer awaiting payment (paid, or its 15 minutes over: it expired); ORDER_PAYMENT_UNDER_WAY: a payment is asked, unknown or received */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    OrdersController_renewHandoverCode: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NoFieldsDto"];
            };
        };
        responses: {
            /** @description « Obtenir un nouveau code » (story 09-03): the order with its new `handoverCode`; the old one no longer hands over, the lock and the block are cleared */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderDto"];
                };
            };
            /** @description VALIDATION_FAILED: a missing key, terms not accepted, a field the mode does not take or lacks, a phone not from Cameroon (« Numéro camerounais attendu (6XX XX XX XX). »), or an unknown field (the buyer comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_READY: not waiting for its handover; HANDOVER_CODE_RENEW_LIMIT: 3 new codes already asked (nothing changes) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED (`Retry-After`): more than 10 new codes a minute from one account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    OrdersController_backToCart: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NoFieldsDto"];
            };
        };
        responses: {
            /** @description « Remettre dans le panier » (story 07-05): the copies still available are in the cart, each up to what is available; the others are named */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BackToCartDto"];
                };
            };
            /** @description VALIDATION_FAILED: a missing key, terms not accepted, a field the mode does not take or lacks, a phone not from Cameroon (« Numéro camerounais attendu (6XX XX XX XX). »), or an unknown field (the buyer comes from the session) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_RESTORABLE: not expired nor cancelled; CART_OTHER_SHOP (`details.store`): the cart holds another shop’s copies; SHOP_PAUSED */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrdersController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « À accepter » (PAID, nearest deadline first) and « À préparer » (ACCEPTED), with their counts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOrdersDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrdersController_count: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The « Colis » count of the seller navigation: `toAccept + toPrepare` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOrderCountsDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrdersController_parcel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The parcel (story 07-07): steps, books with the shelf note, buyer (phone only once accepted), money */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerParcelDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another shop’s, or not paid (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrdersController_pick: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
                itemId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PickItemDto"];
            };
        };
        responses: {
            /** @description The book is ticked (in hand) or unticked; saved per book, so every device of the owner sees it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerParcelDto"];
                };
            };
            /** @description VALIDATION_FAILED: `picked` is not a boolean */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND; ORDER_ITEM_NOT_FOUND: not a book of this order */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PARCEL_NOT_IN_PREPARATION: the order is not ACCEPTED (not yet accepted, or already ready) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrdersController_ready: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Colis prêt »: READY_FOR_HANDOVER (or already was) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerParcelDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ITEMS_NOT_PICKED: a book is not ticked; PARCEL_NOT_IN_PREPARATION: not yet accepted */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrdersController_handover: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HandOverDto"];
            };
        };
        responses: {
            /** @description « Valider la remise »: HANDED_OVER (or already was, with the same code) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerParcelDto"];
                };
            };
            /** @description VALIDATION_FAILED: `code` is not exactly four digits (never counted as a try) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another shop’s, or not paid */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_READY: not « Colis prêt » yet; ORDER_ALREADY_HANDED_OVER: handed over, and this is not its code */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description HANDOVER_CODE_WRONG: not the reader’s code; `details.triesLeft` before the lock */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description HANDOVER_CODE_BLOCKED (story 09-03): the code was locked 3 times; refused, the right code too, until the reader asks a new code */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description HANDOVER_CODE_LOCKED: 5 wrong codes within 15 minutes, `details.until` when a try is possible again; RATE_LIMITED: the per-account limit */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrdersController_accept: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Accepted (or already was): now « À préparer » */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOrderRowDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another shop’s, or not paid (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_ACCEPTABLE: past « À préparer » (ready for handover) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    StockHistoryController_listing: {
        parameters: {
            query?: {
                /** @description The `next` of the previous page: the lines right after its last one */
                cursor?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One copy's movements, newest first, 20 a page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StockHistoryPageDto"];
                };
            };
            /** @description INVALID_CURSOR: `cursor` is not a `next` of this history; VALIDATION_FAILED: an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or one never approved (not approved and no copy listed) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    StockMovementsController_correct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateStockMovementDto"];
            };
        };
        responses: {
            /** @description The stock moved: its new quantity and the movement (author, reason, note, quantity after) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StockCorrectionDto"];
                };
            };
            /** @description VALIDATION_FAILED, `details` naming each field: `delta` a whole number, not 0, keeping `expectedQuantity + delta` within 0–999; `reason` one of StockReason fitting the sign of `delta`; `note` 1–200 characters, no hidden character; `expectedQuantity` 0–999; an unknown field. Nothing is written */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description STOCK_CHANGED « Le stock de ce livre vient de changer. »: the stock no longer holds `expectedQuantity` (a double tap, a stale screen). STOCK_RESERVED « n exemplaire(s) réservé(s) par un paiement en cours. »: the stock would go below the copies held for a checkout (story 05-02), `details.reservedQuantity` says how many. Nothing is written */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    StockHistoryController_shop: {
        parameters: {
            query?: {
                /** @description The `next` of the previous page: the lines right after its last one */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The shop's movements, newest first, 20 a page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StockHistoryPageDto"];
                };
            };
            /** @description INVALID_CURSOR: `cursor` is not a `next` of this history; VALIDATION_FAILED: an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or one never approved (not approved and no copy listed) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    StockAlertsController_summary: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's shop: how many copies are low, sold out, held */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StockSummaryDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    StockAlertsController_setThreshold: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StockThresholdDto"];
            };
        };
        responses: {
            /** @description Saved: the copy's threshold and where its stock now stands. No stock movement is written */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StockThresholdResultDto"];
                };
            };
            /** @description VALIDATION_FAILED: `threshold` not a whole number within 0–99, or an unknown field. Nothing is written */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PaymentsController_pay: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayOrderDto"];
            };
        };
        responses: {
            /** @description The payer is asked: a request on their phone (MTN), a code to dial (Orange, `dial`); while a payment is open, unknown or done, the same payment and nothing sent */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown operator or field, a number that is not a Cameroon mobile number */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_PAYABLE: no longer awaiting payment, or its reservation ended; PAYMENT_TOO_LATE: less than 2 minutes of reservation left (4 for Orange); ORDER_SHOP_UNAVAILABLE: the shop was suspended since the order; PAYMENT_DUPLICATE_WAIT: the same number and amount were just asked (this order’s 600, or another order of the account under way for less than 10 minutes); PAYMENT_DUPLICATE_CONFIRM: send it again with `confirmDuplicate` (and `confirmOther` as shown). Both carry `details` `{ here, secondsLeft, other }`, `here`: this order has its own refusal; …_WAIT also carries `payableAfterWait`: the reservation still leaves time to pay once the wait is over, and `orangeSecondsLeft`: how long an Orange number can still be asked. Nothing sent */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYMENT_CONSENT_REQUIRED: an Orange payment without `consent: true`. Nothing written nor sent */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED (`Retry-After`): more than 10 payments an hour from one account; without `Retry-After`, `details.limit` = `payingNumber`: more than 5 requests an hour to one number whatever the account, or 3 from this one */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PaymentsController_current: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Where the payment stands, as the page reads it every 3 s */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown operator or field, a number that is not a Cameroon mobile number */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's; PAYMENT_NOT_FOUND: nothing asked yet */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPayoutNumberController_read: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The number paid, the one on its way, the last one refused; also while the shop is suspended or not approved (`canEdit` false) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayoutNumberViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPayoutNumberController_submit: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SubmitPayoutNumberDto"];
            };
        };
        responses: {
            /** @description A code left for this number; an unconfirmed number typed before is void */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayoutNumberViewDto"];
                };
            };
            /** @description VALIDATION_FAILED; INVALID_PHONE; INVALID_CREDENTIALS: the current password, wrong or missing */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop; EMAIL_NOT_CONFIRMED where a code is sent; REAUTH_REQUIRED: an account without a password signs in with Google or Facebook again first */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_UNCHANGED; PAYOUT_NUMBER_CHANGE_PENDING: cancel the waiting change first */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_OPERATOR_UNKNOWN; PHONE_NOT_ON_WHATSAPP; PHONE_REFUSED */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_CODES, NUMBER_TOO_MANY_CODES, RESEND_TOO_SOON (`details.retryAfter`), RATE_LIMITED */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PHONE_PROVIDER_UNAVAILABLE */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPayoutNumberController_resend: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A new code to the number on its way */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayoutNumberViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop; EMAIL_NOT_CONFIRMED where a code is sent */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_NOT_FOUND: unknown, or another shop's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_STALE: no longer at this step */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_CODES, NUMBER_TOO_MANY_CODES, RESEND_TOO_SOON, RATE_LIMITED */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPayoutNumberController_verify: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayoutCodeDto"];
            };
        };
        responses: {
            /** @description The code spent; the holder’s name read, or `HOLDER_CHECK` while the operator does not answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayoutNumberViewDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop; EMAIL_NOT_CONFIRMED where a code is sent */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_NOT_FOUND: unknown, or another shop's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_STALE: no longer at this step */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CODE_DEAD: expired, spent, three tries, replaced */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CODE_INVALID (`details.attemptsLeft`) */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPayoutNumberController_answer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayoutAnswerDto"];
            };
        };
        responses: {
            /** @description Confirmed (active, or in 72 h), or left to the admin */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayoutNumberViewDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop; EMAIL_NOT_CONFIRMED where a code is sent */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_NOT_FOUND: unknown, or another shop's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_STALE: no longer at this step; PAYOUT_NUMBER_EXPIRED: « Oui » 7 days after the name was read, the number is void */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPayoutNumberController_cancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The number on its way dropped; also while the shop is suspended or not approved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayoutNumberViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_NOT_FOUND: unknown, or another shop's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_ALREADY_ACTIVE: its 72 h ended; PAYOUT_NUMBER_STALE: no longer at this step */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: the cancel’s own limit (`details.limit` perUserPayoutCancel), or too many ids with nothing to drop (perUserPayoutCancelMiss) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    EscrowController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Held, held for a dispute or a refund due, released or refunded; no amount */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderEscrowViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEscrowController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As the reader’s route; a suspended shop still reads */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderEscrowViewDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another shop’s, or not paid */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPayoutsController_next: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What leaves at the next 10:00, or why nothing does; also while the shop is suspended. Every number masked */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NextPayoutDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved or suspended shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    OrderRefundsController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What is given back on the reader’s own order */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderRefundsDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, or another reader's */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerOrderRefundsController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What was refunded from the order’s money, and what the shop still receives; a suspended shop still reads */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOrderRefundsDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved
             *
             *     FORBIDDEN
             */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND: unknown, another shop’s, or not paid */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhoneVerificationController_mine: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The number this account verified within 30 days, or null */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyPhoneDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhoneVerificationController_request: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestPhoneCodeDto"];
            };
        };
        responses: {
            /** @description Sent on WhatsApp; earlier codes of the account die */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhoneCodeSentDto"];
                };
            };
            /** @description VALIDATION_FAILED; INVALID_PHONE (Cameroon only) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EMAIL_NOT_CONFIRMED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PHONE_NOT_ON_WHATSAPP; PHONE_REFUSED (WhatsApp refuses the number) */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_CODES (3 an hour per account), NUMBER_TOO_MANY_CODES (5 an hour per number) or RESEND_TOO_SOON (60 s), with details.retryAfter in seconds; RATE_LIMITED */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PHONE_PROVIDER_UNAVAILABLE: not counted, unless WhatsApp timed out (the code may have arrived) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhoneVerificationController_current: {
        parameters: {
            query?: {
                id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The account’s sent code `id` (or its latest) and its WhatsApp delivery status (the code step polls it after a send) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CurrentPhoneCodeDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NO_CURRENT_CODE: no such sent code for this account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhoneVerificationController_check: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CheckPhoneCodeDto"];
            };
        };
        responses: {
            /** @description The right code: the number is verified */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhoneVerifiedDto"];
                };
            };
            /** @description VALIDATION_FAILED: not six digits (no try counted) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CODE_DEAD: expired, spent, 3 wrong tries or replaced */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CODE_INVALID, with details.attemptsLeft */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhoneVerificationController_callback: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PhoneCallbackDto"];
            };
        };
        responses: {
            /** @description Recorded for the team, one number a day per account (replaced: another number earlier that day): « L’équipe vous rappelle sous 24 h. » */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhoneCallbackRequestedDto"];
                };
            };
            /** @description VALIDATION_FAILED; INVALID_PHONE */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EMAIL_NOT_CONFIRMED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CALLBACK_NOT_NEEDED: no failed WhatsApp send to this number in 24 h */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PricingController_read: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicPricingDto"];
                };
            };
        };
    };
    ReliabilityController_mine: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The reader’s own level, counted orders and faults; `Cache-Control: no-store` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReliabilityDto"];
                };
            };
            /** @description VALIDATION_FAILED: the route takes no parameter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerReliabilityController_shop: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The shop’s own level, counted orders and faults; `Cache-Control: no-store` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReliabilityDto"];
                };
            };
            /** @description VALIDATION_FAILED: the route takes no parameter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /**
             * @description UNAUTHENTICATED
             *
             *     UNAUTHENTICATED
             */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN: not a seller; SHOP_NOT_APPROVED: no approved or suspended shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationController_find: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopApplicationDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NO_APPLICATION */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationController_create: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language (fr or en): the tagline's, when the account has none (story 12-06) */
                "accept-language"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateShopApplicationDto"];
            };
        };
        responses: {
            /** @description The draft (DRAFT), created at step 2’s first « Continuer » */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopApplicationDto"];
                };
            };
            /** @description VALIDATION_FAILED; INVALID_SHOP_TEXT (a control or format character in a text); INVALID_SHOP_NAME (no Latin letter or digit) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_EXISTS: one shop per account */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationController_update: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language (fr or en): the tagline's, when the account has none (story 12-06) */
                "accept-language"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateShopApplicationDto"];
            };
        };
        responses: {
            /** @description Saved; only while DRAFT or CHANGES_REQUESTED */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopApplicationDto"];
                };
            };
            /** @description VALIDATION_FAILED; INVALID_SHOP_TEXT; INVALID_SHOP_NAME */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NO_APPLICATION */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_LOCKED: sent, or reviewed */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationController_reopen: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Modifier ma demande » after a refusal: DRAFT again, the reason kept, the history journaled (story 03-04) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopApplicationDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NO_APPLICATION */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_REFUSED: only a refused application is reopened */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationController_submit: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SubmitShopApplicationDto"];
            };
        };
        responses: {
            /** @description Sent: PENDING until an admin reviews it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopApplicationDto"];
                };
            };
            /** @description VALIDATION_FAILED; APPLICATION_INCOMPLETE (details name each missing field); INVALID_PHONE (Cameroon only) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EMAIL_NOT_CONFIRMED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NO_APPLICATION */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_LOCKED: already sent, or reviewed; PHONE_NOT_VERIFIED: verify the number by WhatsApp code first; PHONE_IN_USE: an approved shop of another account has it */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PublicStoresController_list: {
        parameters: {
            query?: {
                city?: components["schemas"]["City"];
                speciality?: components["schemas"]["StoreSpeciality"];
                /** @description Only the shops with such a copy in stock */
                condition?: components["schemas"]["StockCondition"];
            };
            header?: {
                /** @description The page's language, fr or en (anything else reads as fr): each tagline comes in it when the translation memory holds it */
                "accept-language"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicStoreListDto"];
                };
            };
            /** @description `VALIDATION_FAILED`: an unknown city, speciality or condition, or an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PublicStoresController_findOne: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language, fr or en (anything else reads as fr): the tagline and « À propos » come in it when translated */
                "accept-language"?: string;
            };
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicStoreDto"];
                };
            };
            /** @description STORE_NOT_FOUND: unknown, or not approved */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SitemapStoresController_list: {
        parameters: {
            query?: {
                /** @description The previous page's `nextCursor` */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SitemapPageDto"];
                };
            };
            /** @description `VALIDATION_FAILED`: a cursor that is not a slug, or an unknown field */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerPingController_ping: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RolePingDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerStoreController_store: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The live shop */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerStoreDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NO_STORE: the session’s user has no approved shop */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerStoreController_update: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language (fr or en): the tagline's and « À propos »'s, when the account has none (story 12-06) */
                "accept-language"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateStorefrontDto"];
            };
        };
        responses: {
            /** @description The shop as it is now live: the fields that differed are written and journaled (SHOP_PROFILE_CHANGED) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerStoreDto"];
                };
            };
            /** @description VALIDATION_FAILED; NO_CHANGE; INVALID_SHOP_NAME */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the shop is suspended (story 10-03) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NO_STORE: the session’s user has no approved shop */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerStoreController_suspension: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The suspension: since when, and the reason as the owner typed it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerSuspensionDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_SUSPENDED: the session’s user has no suspended shop */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDeliveryController_settings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Zones, pickup address, note, weekly hours, pause */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerDeliveryDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDeliveryController_zones: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutDeliveryZonesDto"];
            };
        };
        responses: {
            /** @description The zones replaced, in the order sent */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerDeliveryDto"];
                };
            };
            /** @description VALIDATION_FAILED; DISTRICT_TWICE (a district, or the rest of a city, in two places) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDeliveryController_pickup: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutPickupDto"];
            };
        };
        responses: {
            /** @description The pickup note and weekly hours replaced */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerDeliveryDto"];
                };
            };
            /** @description VALIDATION_FAILED (a day twice, closing not after opening) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerDeliveryController_pause: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutOrdersPauseDto"];
            };
        };
        responses: {
            /** @description The pause saved, or lifted with null */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerDeliveryDto"];
                };
            };
            /** @description VALIDATION_FAILED (from after until, until past or more than 60 days ahead) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SHOP_NOT_APPROVED: the session’s user owns no approved shop */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Mes livres »: every copy of the caller's shop, newest first, with where it stands */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyListingsDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still reads its copies) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_create: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language (fr or en): the description's, when the account has none (story 12-04) */
                "accept-language"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateListingDto"];
            };
        };
        responses: {
            /** @description PUBLISHED (public at once) or DRAFT */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerListingDto"];
                };
            };
            /** @description VALIDATION_FAILED, `details` naming each field: `book.title` and `book.author` required, `book.*` within their bounds, price 100–500 000 whole, quantity 1–999, description ≤ 500 characters, reference ≤ 40, no hidden character, `photoUploadIds` at most 6 distinct uuids; an unknown field (`storeId`, `status`, `editionId`…). ISBN_INVALID: `book.isbn` is no ISBN-10 or ISBN-13. PHOTO_REQUIRED: published without a photo, whatever the condition (story 04-07). PHOTO_NOT_AVAILABLE: a photo unknown, another shop’s, not ready, removed, older than 23 h or on a listing already. MAIN_PHOTO_NOT_IN_PHOTOS: `mainUploadId` not among the copy’s photos (story 15-02). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ISBN_OTHER_BOOK: `book.isbn` is a book Binah knows under another title or author, `details.edition` naming it; nothing written. REFERENCE_DECIDED: races lost on every run (another shop wrote the same book at that instant): search it again */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 30 listings a minute from one account (`Retry-After`); or the ISBN never looked up could not be, the account's own Open Library share spent this minute (story 15-07): retry in a minute, nothing written */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_shop: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The shop the copies go to, as the preview names it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ListingShopDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_one: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One copy of the caller's shop, for its edit view */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyListingDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still reads its copies) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The draft is gone, its photos destroyed; the work and edition a shop made for it alone go with it */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_DELETABLE: published once (published, withdrawn, or back to draft): withdraw it instead. STOCK_HISTORY_KEPT: its stock was corrected (story 05-01), its history is kept. REFERENCE_DECIDED: the copy changed meanwhile (an edit moved it) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_update: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language (fr or en): the description's, when the account has none (story 12-04) */
                "accept-language"?: string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateListingDto"];
            };
        };
        responses: {
            /** @description Changed; a published copy's change is public at once */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyListingDto"];
                };
            };
            /** @description VALIDATION_FAILED: the rules of `POST` (`details` naming each field; `quantity`, `status` or any unknown field refused). ISBN_INVALID: `book.isbn` is no ISBN. PHOTO_REQUIRED: a published copy left without a photo, whatever its condition; a copy published before story 04-07 without one is asked for one at its next save. PHOTO_NOT_AVAILABLE: a new photo unknown, another shop's, not ready or on a listing already. MAIN_PHOTO_NOT_IN_PHOTOS: `mainUploadId` not among the copy’s photos (story 15-02). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ISBN_OTHER_BOOK: `book.isbn` is another book (`details.edition` naming it); an edition the shop made, holding this copy alone, gives its ISBN up instead and the copy moves. BOOK_SHARED: another `book.language` or `book.rayon` asked for a work other copies (or the catalogue) share, `details` naming the field; a work this copy holds alone takes them, except a language a source or the owner gave (kept, story 15-07). REFERENCE_DECIDED: the copy changed meanwhile (another edit of it) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: the ISBN never looked up could not be, the account's own Open Library share spent this minute (story 15-07): retry in a minute, nothing written */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_withdraw: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Retirer »: WITHDRAWN, in no reader answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyListingDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PUBLISHED: a draft, or withdrawn already */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerListingsController_publish: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Publier » a draft, « Remettre en ligne » a withdrawn copy: PUBLISHED, public at once (no book sheet is reviewed, story 04-08) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyListingDto"];
                };
            };
            /** @description PHOTO_REQUIRED: a copy without a photo, whatever its condition (story 04-07) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ALREADY_PUBLISHED */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionsController_isbnPrefix: {
        parameters: {
            query: {
                /** @description The ISBN typed so far, 4 to 13 characters once spaces and hyphens are dropped; digits only, an X only as the 10th */
                digits: unknown;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « L'ISBN se complète en tapant » (story 15-09): at most 3 catalogue editions whose ISBN starts with the digits (an old ISBN-10 also as 978 + digits; a complete one exactly); nothing when more than 50 match and none is the shop's own. A complete ISBN with a wrong check digit: the ISBNs one typo away, `typoOf` set. The catalogue only: never the facts kept from Open Library, never Open Library */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IsbnSuggestionsDto"];
                };
            };
            /** @description ISBN_PREFIX_INVALID: fewer than 4 or more than 13 characters, or not an ISBN's */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 120 a minute for this account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SEARCH_TOO_SLOW */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionsController_byIsbn: {
        parameters: {
            query: {
                /** @description An ISBN-10 or ISBN-13 with a valid check digit (hyphens and spaces allowed) */
                isbn: unknown;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « L'ISBN d'abord » (story 15-07): the catalogue edition, else the facts kept, else one lookup at Open Library within 8 s and the process's budget; the facts found are locked (`locked`), and held by the server on every write */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IsbnFactsLookupDto"];
                };
            };
            /** @description ISBN_INVALID: not a valid ISBN-10 or ISBN-13; nothing is sent */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 10 ISBN lookups a minute for this account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionsController_cover: {
        parameters: {
            query: {
                /** @description An ISBN-13 with a valid check digit (hyphens and spaces allowed); an ISBN-10 is refused */
                isbn: unknown;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Couverture de l'édition » (story 15-01, 15-08): answered at once from what is stored, never calling Open Library in the request. An ISBN nobody fetched is queued, fetched in the background (60 s, one retry) and PENDING; the cover found is held until a copy of that ISBN is published, then copied to Cloudinary. Queuing spends one of the account's 10 Open Library requests a minute (facts lookups included) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EditionCoverDto"];
                };
            };
            /** @description ISBN_INVALID: not an ISBN-13 with a valid check digit; nothing is queued */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 10 cover lookups a minute for this account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionsController_coverState: {
        parameters: {
            query: {
                /** @description An ISBN-13 with a valid check digit */
                isbn: unknown;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Story 15-08: where the cover of an ISBN already looked up stands, for the studio's polling while it is PENDING. Never queues a fetch: what the lookup would queue is UNKNOWN */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EditionCoverDto"];
                };
            };
            /** @description ISBN_INVALID: not an ISBN-13 with a valid check digit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 30 cover states or previews a minute for this account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionsController_coverPreview: {
        parameters: {
            query: {
                /** @description An ISBN-13 with a valid check digit */
                isbn: unknown;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Story 15-08: the image of a cover fetched and held until a copy of the ISBN is published, as stored (never Open Library's URL: the browser never calls it); `Cache-Control: private` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": string;
                    "image/png": string;
                    "image/webp": string;
                };
            };
            /** @description ISBN_INVALID: not an ISBN-13 with a valid check digit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": components["schemas"]["ApiErrorDto"];
                    "image/png": components["schemas"]["ApiErrorDto"];
                    "image/webp": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": components["schemas"]["ApiErrorDto"];
                    "image/png": components["schemas"]["ApiErrorDto"];
                    "image/webp": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description COVER_NOT_FOUND: no cover held for this ISBN (none fetched, already dropped, or taken down) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": components["schemas"]["ApiErrorDto"];
                    "image/png": components["schemas"]["ApiErrorDto"];
                    "image/webp": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 30 cover states or previews a minute for this account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": components["schemas"]["ApiErrorDto"];
                    "image/png": components["schemas"]["ApiErrorDto"];
                    "image/webp": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionsController_find: {
        parameters: {
            query: {
                /** @description Title, author or ISBN, 1–100 characters */
                q: unknown;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description At most 10 suggestions: any shop's editions (story 04-08: no review), with every field a tap fills */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerEditionsDto"];
                };
            };
            /** @description INVALID_QUERY */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SEARCH_TOO_SLOW */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionsController_priceRange: {
        parameters: {
            query: {
                condition: components["schemas"]["BookCondition"];
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Autres « bon état » : 2 000 – 3 500 F » (story 04-06): the edition's work, every edition counted (story 04-07); other shops only, 3 at least */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PriceRangeDto"];
                };
            };
            /** @description VALIDATION_FAILED: `condition` missing or unknown */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EDITION_NOT_FOUND: unknown, or one the shop may not see */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    SellerEditionTitlesController_suggestions: {
        parameters: {
            query: {
                /** @description The language of the other title, ISO 639-1 */
                language: "fr" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Empty for an unknown edition */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TitleSuggestionsDto"];
                };
            };
            /** @description VALIDATION_FAILED: `language` missing or not ISO 639-1, or an id that is not a UUID */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhotoUploadsController_availability: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Whether the form can offer photos */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhotoUploadsAvailabilityDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhotoUploadsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A pending upload and the parameters the API signed */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhotoUploadTicketDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_UPLOADS: per shop, 60 an hour, 150 a day, or 30 on no listing (removed ones included, until the daily cleanup) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description IMAGES_NOT_CONFIGURED: photos are not configured on this API */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhotoUploadsController_confirm: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmPhotoUploadDto"];
            };
        };
        responses: {
            /** @description Ready: verified, then checked with Cloudinary’s own report */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhotoUploadDto"];
                };
            };
            /** @description VALIDATION_FAILED; UPLOAD_NOT_VERIFIED (the answer’s signature, public id, version or folder, or a side over 2000 px: not sent through the preset); PHOTO_TOO_LARGE (over 10 MB); PHOTO_FORMAT_REFUSED (not JPEG, PNG, WebP or HEIC). A refused upload is removed and its asset destroyed */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UPLOAD_NOT_FOUND: unknown, removed or refused, or not the caller’s shop’s */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description IMAGES_NOT_CONFIGURED: photos are not configured on this API; IMAGES_UNAVAILABLE: Cloudinary did not answer */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    PhotoUploadsController_discard: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed from the form: the asset destroyed (or left for the daily cleanup) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UPLOAD_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PHOTO_ATTACHED: on a listing already */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description IMAGES_NOT_CONFIGURED: photos are not configured on this API */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    RequestPhotoUploadsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A pending upload and the parameters the API signed */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhotoUploadTicketDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TOO_MANY_UPLOADS: per reader, 10 an hour, 20 a day, or 3 on no request */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description IMAGES_NOT_CONFIGURED: photos are not configured on this API */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    RequestPhotoUploadsController_confirm: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmPhotoUploadDto"];
            };
        };
        responses: {
            /** @description Ready: verified, then checked with Cloudinary’s own report */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhotoUploadDto"];
                };
            };
            /** @description VALIDATION_FAILED; UPLOAD_NOT_VERIFIED; PHOTO_TOO_LARGE (over 10 MB); PHOTO_FORMAT_REFUSED (not JPEG, PNG, WebP or HEIC) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UPLOAD_NOT_FOUND: unknown, removed or refused, or another reader’s */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description IMAGES_NOT_CONFIGURED: photos are not configured on this API; IMAGES_UNAVAILABLE: Cloudinary did not answer */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    RequestPhotoUploadsController_discard: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed from the form: the asset destroyed (or left for the daily cleanup) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UPLOAD_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PHOTO_ATTACHED: on a request already */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description IMAGES_NOT_CONFIGURED: photos are not configured on this API */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    TitleAliasesController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed from every printing of the book, with the linked books' reverse titles; one `TITLE_ALIAS_REMOVED` journal line */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ALIAS_NOT_FOUND: unknown, or already removed */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    TitleLinksController_candidates: {
        parameters: {
            query: {
                slug: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TitleCandidatesDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description BOOK_NOT_FOUND: no book at that address */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    TitleLinksController_join: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["JoinTitlesDto"];
            };
        };
        responses: {
            /** @description The two are one book, by the owner’s link; one `TITLE_ALIAS_ADDED` journal line, none when the owner had joined them already */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description BOOK_NOT_FOUND: no book at one of the two addresses */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description TITLES_NOT_LINKABLE, TITLE_ALREADY_JOINED */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    EditionCoversController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The edition's cover is REMOVED (never looked up again), its Cloudinary copy destroyed, the journal names the admin (`EDITION_COVER_REMOVED`). Copies published with it alone stay published and show the generated cover */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EDITION_NOT_FOUND: unknown, or an edition without ISBN */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DraftsController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « À compléter »: the shop's open drafts, last saved first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftsDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still saves its drafts) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DraftsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Ajouter un livre »: an empty draft of a new copy, private to the shop */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_LIMIT: the shop already holds 100 open drafts */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: counted with the listing creations (`perUserListing`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DraftsController_openForListing: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Modifier »: the copy's open draft, else a new one filled with the copy; the copy is untouched until « Publier » */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_LIMIT: the shop already holds 100 open drafts. LISTING_REMOVED: the owner removed the copy (story 10-04) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: counted with the listing creations (`perUserListing`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DraftsController_one: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still saves its drafts) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_NOT_FOUND: unknown, or another shop's draft (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DraftsController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description « Abandonner les modifications » (the copy is untouched) or « Supprimer le brouillon »: gone, the photos it alone held destroyed */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still saves its drafts) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_NOT_FOUND: unknown, or another shop's draft (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DraftsController_save: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveDraftDto"];
            };
        };
        responses: {
            /** @description Saved, half filled allowed: the next revision, `missing` and the fields' `errors` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftDto"];
                };
            };
            /** @description VALIDATION_FAILED: a field of another type or past what a draft stores (an unknown field too). PHOTO_NOT_AVAILABLE: a new photo unknown, another shop's, not ready, old, on a listing or in another draft. MAIN_PHOTO_NOT_IN_PHOTOS */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still saves its drafts) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_NOT_FOUND: unknown, or another shop's draft (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_CHANGED: saved meanwhile from elsewhere; `details.draft` is the draft as it now is (DraftChangedDetailsDto). LISTING_REMOVED: a change of a copy the owner removed (story 10-04), nothing saved */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 120 saves a minute from one account (`perUserDraftSave`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    DraftsController_publish: {
        parameters: {
            query?: never;
            header?: {
                /** @description The page's language (fr or en): the description's, when the account has none (story 12-04) */
                "accept-language"?: string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Published: a new copy created, or the copy changed (and published when it was a draft or withdrawn); the draft is gone */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyListingDto"];
                };
            };
            /** @description The create or update refusals (ISBN_INVALID, PHOTO_NOT_AVAILABLE, ALIAS_SAME_AS_TITLE…) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_NOT_FOUND: unknown, or another shop's draft (its existence is not said) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DRAFT_INCOMPLETE: `details.missing` lists what is still missing (DraftIncompleteDetailsDto), nothing written. DRAFT_CHANGED: saved meanwhile with another ISBN the lookup before the publish never asked about, `details.draft` the draft as it now is (story 15-07), nothing written. LISTING_RESERVED: a change of edition while the copy is held in a checkout. ISBN_OTHER_BOOK, BOOK_SHARED, REFERENCE_DECIDED: as a create or an update. LISTING_REMOVED: a change of a copy the owner removed (story 10-04), nothing written, the draft kept */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: the ISBN never looked up could not be, the account's own Open Library share spent this minute (story 15-07): retry in a minute, nothing written */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    IsbnFactsReportsController_report: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                isbn: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FactsReportBodyDto"];
            };
        };
        responses: {
            /** @description Sent again: the shop's open report of this ISBN updated, still one */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The shop's first open report of this ISBN */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description ISBN_INVALID; VALIDATION_FAILED: no fact named, an unknown one, a note over 300 characters or holding a phone, link, email or HTML */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FACTS_NOT_FOUND: Binah shows no facts for this ISBN */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RATE_LIMITED: more than 10 reports a day for this account */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPingController_ping: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RolePingDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationsController_list: {
        parameters: {
            query?: {
                status?: components["schemas"]["StoreStatus"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopApplicationListDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown status */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationsController_detail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Every field, the owner, the full number, the checks and the history */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopApplicationDetailDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationsController_approve: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApproveShopDto"];
            };
        };
        responses: {
            /** @description Approved: the shop is public, its owner a seller, emailed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewedShopDto"];
                };
            };
            /** @description VALIDATION_FAILED: a note too long or with a hidden character */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_APPLICATION: the admin’s own application, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already reviewed, or not sent); OWNER_GONE (account deleted); PHONE_IN_USE; OWNER_NAME_CHANGED: not the applicant’s name the desk showed (`ownerName`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationsController_refuse: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RefuseShopDto"];
            };
        };
        responses: {
            /** @description Refused with its reason, journaled, the owner emailed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewedShopDto"];
                };
            };
            /** @description VALIDATION_FAILED: no reason, or not 10 to 500 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_APPLICATION: the admin’s own application, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already reviewed, or not sent) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationsController_requestChanges: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestShopChangesDto"];
            };
        };
        responses: {
            /** @description Sent back to its owner with the note, journaled, emailed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewedShopDto"];
                };
            };
            /** @description VALIDATION_FAILED: no note, or not 10 to 500 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_APPLICATION: the admin’s own application, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already reviewed, or not sent); OWNER_GONE (account deleted) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    ShopApplicationsController_setCheck: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                check: components["schemas"]["ShopCheck"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SetShopCheckDto"];
            };
        };
        responses: {
            /** @description The checks of the application, with who ticked them and when */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopChecksDto"];
                };
            };
            /** @description VALIDATION_FAILED; CHECK_NOT_APPLICABLE (another kind of shop) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_APPLICATION: the admin’s own application, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description APPLICATION_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already reviewed, or not sent) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CallbackRequestsController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CallbackRequestListDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    CallbackRequestsController_done: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Closed, the admin journaled */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CALLBACK_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CALLBACK_CLOSED: already done, or replaced by a newer request */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    TranslationController_overview: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TranslationOverviewDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    TranslationController_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutTranslationSwitchDto"];
            };
        };
        responses: {
            /** @description The switch set, journaled with the reason (nothing journaled when already in that state) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TranslationOverviewDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminRequestsController_hide: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HideRequestDto"];
            };
        };
        responses: {
            /** @description Hidden from every list, the shops’ included; journaled with the owner and the reason (hidden twice: one line) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VALIDATION_FAILED: no reason, or not 3 to 500 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN: not an admin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REQUEST_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    JournalController_page: {
        parameters: {
            query?: {
                /** @description A chip; absent: « Tout » */
                kind?: components["schemas"]["JournalKind"];
                /** @description Only the lines about this shop or account */
                subject?: string;
                /** @description The `nextCursor` of the previous page */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JournalPageDto"];
                };
            };
            /** @description VALIDATION_FAILED: an unknown kind, subject or cursor */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FORBIDDEN: not an admin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    IsbnFactsController_reports: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FactsReportListDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    IsbnFactsController_correct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                isbn: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FactsCorrectionDto"];
            };
        };
        responses: {
            /** @description Corrected in one transaction: the stored facts and the edition become the owner's (`ADMIN`), the work's title, author and language change for every edition (slug kept), the open reports CORRECTED, one journal line ISBN_FACTS_CORRECTED */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description ISBN_INVALID; VALIDATION_FAILED: a fact out of its rules, or no reason */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FACTS_REPORT_NOT_FOUND: no open report for this ISBN */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FACTS_SAME_AS_OTHER_BOOK: the title and author (normalised) are another work's; nothing written */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    IsbnFactsController_dismiss: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                isbn: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FactsDismissDto"];
            };
        };
        responses: {
            /** @description Every open report of the ISBN DISMISSED, journaled ISBN_FACTS_REPORT_DISMISSED */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description ISBN_INVALID */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description FACTS_REPORT_NOT_FOUND: no open report for this ISBN */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminOrdersController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerOrderDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminOrdersController_confirm: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OwnerHandoverDto"];
            };
        };
        responses: {
            /** @description HANDED_OVER by the owner: « Remise confirmée par Binah Shelf » on both order pages; journaled with the reason */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerOrderDto"];
                };
            };
            /** @description VALIDATION_FAILED: no reason, or not 10 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_READY: not « Colis prêt » yet; ORDER_ALREADY_HANDED_OVER; OWN_ORDER: the admin is the buyer or owns the shop */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminDisputesController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The escalated disputes, oldest escalation first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerDisputeListDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminDisputesController_count: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The escalated disputes, counted: the desk's « N litiges à trancher » */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerDisputeCountDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminDisputesController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerDisputeDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminDisputesController_decide: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DecideDisputeDto"];
            };
        };
        responses: {
            /** @description DECIDED: the outcome for epic 08, journaled with the reason; both parties told */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerDisputeDto"];
                };
            };
            /** @description VALIDATION_FAILED: the reason not 10 to 500 characters, an unknown outcome or side; DISPUTE_DECISION_INVALID: a book outside the dispute, a book twice, an outcome and a side that do not go together */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description DISPUTE_ALREADY_DECIDED; DISPUTE_NOT_ESCALATED: the parties are still settling it, or settled it; OWN_ORDER: the admin is the buyer or owns the shop */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutNumbersController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The numbers waiting for a decision, oldest first, at most 100 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerPayoutNumberListDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutNumbersController_payable: {
        parameters: {
            query: {
                storeId: string[];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The numbers of these shops that are paid or about to be, masked */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayablePayoutNumberListDto"];
                };
            };
            /** @description VALIDATION_FAILED: at most 100 shop ids, each a UUID */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutNumbersController_block: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BlockPayoutNumberDto"];
            };
        };
        responses: {
            /** @description REFUSED: nothing is paid to it; journaled with the reason, the shop told. Asked again, the same */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecidedPayoutNumberDto"];
                };
            };
            /** @description VALIDATION_FAILED: the reason not 10 to 500 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_STALE: neither paid nor about to be */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutNumbersController_decide: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DecidePayoutNumberDto"];
            };
        };
        responses: {
            /** @description ACTIVE, SCHEDULED (a change, 72 h) or REFUSED; journaled with the reason */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecidedPayoutNumberDto"];
                };
            };
            /** @description VALIDATION_FAILED: the reason not 10 to 500 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_ALREADY_DECIDED; PAYOUT_NUMBER_STALE: the shop has not answered, or cancelled it; OWN_SHOP: the admin owns the shop; SHOP_NOT_APPROVED: no confirmation for a shop suspended since */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPricingController_read: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PricingSettingsDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPricingController_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutPricingDto"];
            };
        };
        responses: {
            /** @description Saved and journaled (`PRICING_CHANGED`) with the reason */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PricingSettingsDto"];
                };
            };
            /** @description VALIDATION_FAILED: a rate out of its bounds or off its step, or a reason not of 10 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PRICING_STALE: the rates changed since `basedOnId` was read (`details`: as the GET, the rates of now); PRICING_UNCHANGED: these are the current rates. Nothing written */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminOwnerEntriesController_list: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the page before */
                after?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerEntriesDto"];
                };
            };
            /** @description VALIDATION_FAILED: a cursor this route did not write */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminOwnerEntriesController_record: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateOwnerEntryDto"];
            };
        };
        responses: {
            /** @description Recorded, booked and journaled; or already, when the same id and content were: nothing is written then */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerEntriesDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ENTRY_ID_TAKEN: the id holds another content; SAME_ENTRY_RECENTLY (`details.amountXaf`): the same kind and amount within 24 h, send again with `confirmed`; PERIOD_OVERLAP; PERIOD_NOT_OVER; ABOVE_YOUR_SHARE or ABOVE_CASH (`details.amountXaf`: the most possible). Nothing written */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminOwnerEntriesController_preview: {
        parameters: {
            query: {
                kind: "FEE" | "WITHDRAWAL";
                amountXaf: number;
                from?: string;
                to?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What recording would do; nothing is written */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerEntryPreviewDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminOwnerEntriesController_expectedFee: {
        parameters: {
            query: {
                from: string;
                to: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpectedFeeDto"];
                };
            };
            /** @description VALIDATION_FAILED: a day missing or wrong, the days backwards, or more than 92 */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminOwnerEntriesController_undo: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UndoOwnerEntryDto"];
            };
        };
        responses: {
            /** @description A new row undoes this one, its reverse entry booked and journaled */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerEntriesDto"];
                };
            };
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ENTRY_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ENTRY_ALREADY_UNDONE; ENTRY_NOT_UNDOABLE: the row undoes another; ENTRY_ID_TAKEN. Nothing written */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminEscrowController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The paid orders not handed over after 7 days, with the money held for each */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LateOrderListDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminEscrowController_count: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The same orders, counted: the desk's « N commandes payées, pas encore remises » */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LateOrderCountDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminMoneyOutController_read: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MoneyOutDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminMoneyOutController_restart: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RestartMoneyOutDto"];
            };
        };
        responses: {
            /** @description The gate after: open; already open, the same, nothing written */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MoneyOutDto"];
                };
            };
            /** @description VALIDATION_FAILED: the reason not 10 to 300 characters, or no `stopId` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description STOP_CHANGED: a newer cause since the one shown; nothing restarts */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutsController_list: {
        parameters: {
            query?: {
                /** @description `attention`: held, unknown, and a refused number still blocking its shop */
                state?: "attention" | "all";
                /** @description The `nextCursor` of the page before */
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeskPayoutListDto"];
                };
            };
            /** @description VALIDATION_FAILED: another state, or a cursor this route did not write */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutsController_resume: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeskReasonDto"];
            };
        };
        responses: {
            /** @description Queued again: only what was not paid leaves */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeskPayoutDto"];
                };
            };
            /** @description VALIDATION_FAILED: the reason not 10 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NOT_HELD; PAYOUT_NOT_PAYABLE: the shop cannot be paid to this number now; PAYOUT_ABOVE_DAILY_LIMIT or PAYOUT_NO_ROOM: what is left does not fit in the 24 h; OWN_SHOP. Nothing written */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutsController_cancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeskReasonDto"];
            };
        };
        responses: {
            /** @description Failed, CANCELLED: what was not paid is the shop’s again */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeskPayoutDto"];
                };
            };
            /** @description VALIDATION_FAILED: the reason not 10 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NOT_CANCELLABLE: sent, ended or unknown; OWN_SHOP. Nothing written */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminPayoutsController_clearNumber: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeskReasonDto"];
            };
        };
        responses: {
            /** @description The batch may pay the same number again, from its next pass */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeskPayoutDto"];
                };
            };
            /** @description VALIDATION_FAILED: the reason not 10 to 300 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PAYOUT_NUMBER_NOT_REFUSED: not the shop’s latest payout with a refused number, or already said good; OWN_SHOP */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminMoneyController_view: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The totals, the last comparisons and what waits, all of one instant */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MoneyViewDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminMoneyController_shops: {
        parameters: {
            query?: {
                /** @description `nextCursor` of the page before */
                after?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Each shop with money: those that owe first, then by what is available, 50 a page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopMoneyListDto"];
                };
            };
            /** @description VALIDATION_FAILED: `after` is not a cursor of this list */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminMoneyController_compare: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One comparison by hand, telling nobody; the night’s does not move */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MoneyComparedDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description RECONCILIATION_TOO_SOON: one a minute for everyone; `details.retryAt` says when */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
    AdminRefundsController_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As the reader’s route, for any order; never a number */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderRefundsDto"];
                };
            };
            /** @description SECOND_FACTOR_REQUIRED */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ORDER_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
        };
    };
}
