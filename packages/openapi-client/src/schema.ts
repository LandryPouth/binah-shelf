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
        patch: operations["MeController_rename"];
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
    "/v1/shelf/{listingId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["ShelfController_kept"];
        put: operations["ShelfController_keep"];
        post?: never;
        delete: operations["ShelfController_remove"];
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
        patch?: never;
        trace?: never;
    };
    "/v1/seller/store/change-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerStoreController_history"];
        put?: never;
        post: operations["SellerStoreController_request"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/store/change-requests/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["SellerStoreController_cancel"];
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
    "/v1/seller/editions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["SellerEditionsController_find"];
        put?: never;
        post: operations["SellerEditionsController_propose"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller/editions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["SellerEditionsController_correct"];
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
    "/v1/admin/store-change-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["StoreChangeRequestsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/store-change-requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["StoreChangeRequestsController_detail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/store-change-requests/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["StoreChangeRequestsController_approve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/store-change-requests/{id}/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["StoreChangeRequestsController_refuse"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/book-references": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["BookReferencesController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/book-references/merge-targets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["BookReferencesController_mergeTargets"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/book-references/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["BookReferencesController_detail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/book-references/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["BookReferencesController_approve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/book-references/{id}/correct": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["BookReferencesController_correct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/book-references/{id}/merge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["BookReferencesController_merge"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/book-references/{id}/refuse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["BookReferencesController_refuse"];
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
             * @description User-safe message, in French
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
        /** @enum {string} */
        Rayon: "ROMANS" | "SCOLAIRE" | "JEUNESSE" | "BUSINESS" | "BD_MANGAS" | "RELIGION" | "ESSAIS";
        /** @enum {string} */
        BookFormat: "BROCHE" | "POCHE" | "RELIE";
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
        ListingDto: {
            /**
             * Format: uuid
             * @description The copy shown; the page's address names it (`?listing=`)
             */
            id: string;
            store: components["schemas"]["CopyStoreDto"];
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 7500
             */
            priceXaf: number;
            condition: components["schemas"]["BookCondition"];
            /**
             * @description 0: sold out at this shop
             * @example 3
             */
            quantity: number;
            /** @description The seller's photo of this copy, under the rules of `SearchItemDto.photoUrl`; null: the web draws a cover */
            photoUrl: string | null;
            /** @description « L'exemplaire » (story 04-03): the copy's photos in order, the first `photoUrl`, under the same rules; empty: the web draws a cover */
            photos: string[];
            /** @description Only when the work has more than one edition: this copy's edition, to label it */
            edition?: components["schemas"]["EditionLabelDto"];
        };
        OtherCopyDto: {
            /**
             * Format: uuid
             * @description `/books/{slug}?listing={listingId}` opens this copy
             */
            listingId: string;
            store: components["schemas"]["CopyStoreDto"];
            condition: components["schemas"]["BookCondition"];
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 4500
             */
            priceXaf: number;
            /** @description Only when the work has more than one edition: this copy's edition, to label it */
            edition?: components["schemas"]["EditionLabelDto"];
        };
        SameShopCopyDto: {
            /**
             * Format: uuid
             * @description `/books/{slug}?listing={listingId}` opens this copy
             */
            listingId: string;
            condition: components["schemas"]["BookCondition"];
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 7500
             */
            priceXaf: number;
            /** @description Only when the work has more than one edition: this copy's edition, to label it */
            edition?: components["schemas"]["EditionLabelDto"];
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
             * @description The seller's photo of this copy: an uploaded image of the platform's Cloudinary cloud (https://res.cloudinary.com/<cloud>/image/upload/…), or a dev-seed file (/seed/listings/<name>.webp, development only), nothing else; null: the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 3000
             */
            priceXaf: number;
            /** @description Only in an ISBN search: this copy is of another edition of the work than the ISBN's (listed after the ISBN's own copies, « Autres éditions de ce livre »); its edition, to label it */
            edition?: components["schemas"]["EditionLabelDto"];
        };
        BookPageDto: {
            /** @example les-impatientes */
            slug: string;
            /** @example Les Impatientes */
            title: string;
            /** @example Djaïli Amadou Amal */
            author: string;
            /**
             * @description The copy's edition's ISBN-13, 13 digits
             * @example 9782708701231
             */
            isbn: string | null;
            rayon: components["schemas"]["Rayon"];
            /**
             * @description ISO 639-1
             * @example fr
             */
            language: string;
            /** @example Emmanuelle Collas */
            publisher: string | null;
            /** @example 2020 */
            publishedYear: number | null;
            format: components["schemas"]["BookFormat"] | null;
            /** @example 240 */
            pages: number | null;
            summary: string | null;
            /** @description null: no approved shop has ever listed the book (copies of a shop not approved are never shown, story 03-01) */
            listing: components["schemas"]["ListingDto"] | null;
            /** @description The copy shown is the last copy of the book at its shop (the shop's copies add up to 1) */
            lastCopy: boolean;
            /**
             * @description Only when `lastCopy`: how many OTHER shops have the book in stock
             * @example 2
             */
            otherShopsCount?: number;
            /** @description Only when the shop has none left: other shops' copies in stock, cheapest first, at most 5 */
            otherCopies?: components["schemas"]["OtherCopyDto"][];
            /** @description Only when the copy shown is sold out and its shop has another copy of the book in stock: that one (its cheapest) */
            sameShopCopy?: components["schemas"]["SameShopCopyDto"];
            /** @description Copies in stock of other books of the same rayon, one per book (its cheapest), each naming its shop; at most 8 */
            sameRayon: components["schemas"]["SearchItemDto"][];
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
            /** @example 3 */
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
            /** @description At most 30 shops, the most copies first, plus the chosen one (`store`) even when it is not among them */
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
             * @description Copies in stock that match
             * @example 38
             */
            total: number;
            /**
             * @description Distinct books among them
             * @example 20
             */
            books: number;
            /**
             * @description Distinct shops among them
             * @example 9
             */
            shops: number;
            /** @description Pass as `after` for the page that follows; null on the last page */
            next: string | null;
            items: components["schemas"]["SearchItemDto"][];
            /** @description For an address (a page number); null on a continued page (`after`) */
            facets: components["schemas"]["SearchFacetsDto"] | null;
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
             * @description Copies in stock that match: the full search's `total`
             * @example 37
             */
            total: number;
            /** @description The first 4 copies of the full search, in its order */
            items: components["schemas"]["SearchItemDto"][];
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
            /** @description True: every item was published in the last 7 days (Africa/Douala calendar days, today included) and there are at least 4. False: the most recent copies, whatever their week */
            thisWeek: boolean;
            /** @description Copies in stock, one per book (its newest copy), newest first, at most 12 */
            items: components["schemas"]["SearchItemDto"][];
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
            /** @description A used copy in stock (one with a photo first), the example of « Le principe »; null when there is none */
            example: components["schemas"]["SearchItemDto"] | null;
            /** @description Up to 6 shops with copies in stock, in a turn that changes each Africa/Douala calendar day (not always the biggest) */
            stores: components["schemas"]["HomeStoreDto"][];
        };
        RegisterDto: {
            /** @example aicha@example.com */
            email: string;
            password: string;
            /** @example Aïcha Bello */
            name: string;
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
        };
        LoginDto: {
            /** @example aicha@example.com */
            email: string;
            password: string;
        };
        ForgotPasswordDto: {
            /** @example aicha@example.com */
            email: string;
        };
        ResetPasswordDto: {
            /** @description The token of the `/reset-password?token=` link */
            token: string;
            password: string;
        };
        ChangePasswordDto: {
            current?: string;
            new: string;
        };
        PasswordChangedDto: {
            staysSignedIn: boolean;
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
        };
        UpdateProfileDto: {
            /** @example Aïcha Ngono */
            name: string;
        };
        DeleteAccountDto: {
            /**
             * @description The reader typed « SUPPRIMER »
             * @enum {string}
             */
            confirmation: "SUPPRIMER";
            current?: string;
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
        };
        SocialEmailConfirmDto: {
            /** @description The token of the `/complete-email?token=` link */
            token: string;
        };
        SocialSignedInDto: {
            /** @example /books/le-ventre-de-l-atlantique */
            next: string;
        };
        ListingCopyDto: {
            /**
             * Format: uuid
             * @description The listing: `/books/{slug}?listing={listingId}` opens this copy
             */
            listingId: string;
            book: components["schemas"]["SearchBookDto"];
            condition: components["schemas"]["BookCondition"];
            /**
             * @description The seller's photo of this copy: an uploaded image of the platform's Cloudinary cloud (https://res.cloudinary.com/<cloud>/image/upload/…), or a dev-seed file (/seed/listings/<name>.webp, development only), nothing else; null: the web draws a cover
             * @example /seed/listings/open-book-apples.webp
             */
            photoUrl: string | null;
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 3000
             */
            priceXaf: number;
            /** @description Only in an ISBN search: this copy is of another edition of the work than the ISBN's (listed after the ISBN's own copies, « Autres éditions de ce livre »); its edition, to label it */
            edition?: components["schemas"]["EditionLabelDto"];
            /** @description The copy's shop; null: the shop is not approved (pending, refused…), never named, and the copy is not in stock */
            store: components["schemas"]["StoreSummaryDto"] | null;
            /** @description At least one copy left at this shop (rule P3), in an approved shop; false: sold out, or its shop is not approved; the copy still opens its page */
            inStock: boolean;
            /** @description Its shop withdrew it (story 04-06): « Plus disponible », not in stock, and no page to buy it from; it stays on the reader's shelf */
            withdrawn: boolean;
        };
        ShelfDto: {
            /** @description The reader's kept copies, newest first; a sold-out one stays, `inStock: false`, and so does one of a shop no longer approved (`inStock: false`, `store: null`) */
            items: components["schemas"]["ListingCopyDto"][];
        };
        KeptDto: {
            /** @description This copy is on the reader's shelf */
            kept: boolean;
        };
        NoFieldsDto: Record<string, never>;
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
        /** @enum {string} */
        StoreSpeciality: "LITTERATURE_AFRICAINE" | "JEUNESSE" | "NEUF" | "OCCASION" | "SCOLAIRE" | "BD_MANGAS" | "UNIVERSITAIRE" | "ANGLAIS";
        /** @enum {string} */
        StoreActivityType: "SHOP_WITH_PREMISES" | "MARKET_STAND";
        /** @enum {string} */
        StoreStatus: "DRAFT" | "PENDING" | "APPROVED" | "REFUSED" | "CHANGES_REQUESTED";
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
            /**
             * @description One sentence, at most 120 characters
             * @example Librairie de quartier à Bastos.
             */
            tagline: string | null;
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
            /**
             * @description One sentence, at most 120 characters
             * @example Librairie de quartier à Bastos.
             */
            tagline: string | null;
            specialities: components["schemas"]["StoreSpeciality"][];
            /**
             * @description Copies in stock (the sum of their quantities)
             * @example 25
             */
            inStock: number;
            /** @description Address and landmark, as the seller writes them */
            address: string | null;
            /** @description « À propos »: plain text, paragraphs kept (story 03-07) */
            about: string | null;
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
        RolePingDto: {
            /**
             * @example ADMIN
             * @enum {string}
             */
            role: "READER" | "SELLER" | "ADMIN";
        };
        /** @enum {string} */
        StoreChangeStatus: "PENDING" | "APPROVED" | "REFUSED" | "CANCELLED";
        ProposedChangesDto: {
            name?: string;
            tagline?: string;
            about?: string | null;
            city?: components["schemas"]["City"];
            district?: string;
            address?: string;
            hours?: string | null;
            specialities?: components["schemas"]["StoreSpeciality"][];
            activityType?: components["schemas"]["StoreActivityType"];
        };
        StoreChangeRequestDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["StoreChangeStatus"];
            proposed: components["schemas"]["ProposedChangesDto"];
            reason: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            reviewedAt: string | null;
            /** @description The admin’s reason for a refusal, plain text. */
            reviewNote: string | null;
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
            /** @description The latest request, whatever its status: pending, or refused with its reason until the next one. */
            request: components["schemas"]["StoreChangeRequestDto"] | null;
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
        CreateStoreChangeRequestDto: {
            changes: components["schemas"]["StoreChangesDto"];
            /** @example Nous avons déménagé */
            reason: string;
        };
        StoreChangeRequestListDto: {
            items: components["schemas"]["StoreChangeRequestDto"][];
        };
        CreateListingDto: {
            condition: components["schemas"]["BookCondition"];
            /**
             * @description Whole francs CFA
             * @example 2500
             */
            priceXaf: number;
            /**
             * @description The opening quantity; changes wait for epic 05
             * @example 1
             */
            quantity: number;
            /**
             * @description « Défauts à signaler », trimmed; required when the condition is ACCEPTABLE. Empty is none; null is refused
             * @example Coin inférieur corné, couverture légèrement pâlie
             */
            description?: string;
            /**
             * @description « Votre référence », trimmed; never shown to a reader. Empty is none
             * @example RAYON-B3
             */
            sellerRef?: string;
            /** @description The copy's photos in order, the first the main one (story 04-03): ready uploads of the caller's shop (`POST /v1/seller/photo-uploads`), on no other listing. At least one to publish, unless the condition is NEW */
            photoUploadIds?: string[];
            /** @description true: PUBLISHED now (public at once, or « En attente de vérification » on a reference not yet approved); false: DRAFT (« Garder en brouillon ») */
            publish: boolean;
            /**
             * Format: uuid
             * @description The edition this copy is (`GET /v1/seller/editions`): approved, or proposed by the caller's shop
             */
            editionId: string;
        };
        /** @enum {string} */
        ListingStatus: "DRAFT" | "PUBLISHED" | "WITHDRAWN";
        SellerListingBookDto: {
            /** @example ville-cruelle */
            slug: string;
            /** @example Ville cruelle */
            title: string;
        };
        SellerListingDto: {
            /** @description PUBLISHED on a reference Binah Shelf has not approved yet: « En attente de vérification », public by itself once approved (story 04-04) */
            waitingReview: boolean;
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
         * @description DRAFT « Brouillon »; WAITING_REVIEW « En attente de vérification » (published, its reference not approved yet); ONLINE « En ligne »; SOLD_OUT « Épuisé » (published, quantity 0); WITHDRAWN « Retiré »; REFUSED « Fiche refusée » (its reference was refused: `refusalReason`)
         * @enum {string}
         */
        MyListingState: "DRAFT" | "WAITING_REVIEW" | "ONLINE" | "SOLD_OUT" | "WITHDRAWN" | "REFUSED";
        MyListingBookDto: {
            /** @example ville-cruelle */
            slug: string;
            /** @example Ville cruelle */
            title: string;
            /** @example Eza Boto */
            author: string;
        };
        /**
         * @description The reference's own status, or its work's when that one is not approved
         * @enum {string}
         */
        ReferenceStatus: "PENDING_REVIEW" | "APPROVED" | "REFUSED";
        MyListingEditionDto: {
            /** Format: uuid */
            id: string;
            /** @example Présence Africaine */
            publisher: string | null;
            format: components["schemas"]["BookFormat"] | null;
            /** @example 1971 */
            publishedYear: number | null;
            /** @description ISBN-13; null when it has none (a refused one gave it back) */
            isbn: string | null;
            /** @description The reference's own status, or its work's when that one is not approved */
            status: components["schemas"]["ReferenceStatus"];
        };
        MyListingPhotoDto: {
            /**
             * Format: uuid
             * @description The upload, to keep it in `photoUploadIds`
             */
            id: string;
            url: string;
        };
        MyListingDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["ListingStatus"];
            /** @description DRAFT « Brouillon »; WAITING_REVIEW « En attente de vérification » (published, its reference not approved yet); ONLINE « En ligne »; SOLD_OUT « Épuisé » (published, quantity 0); WITHDRAWN « Retiré »; REFUSED « Fiche refusée » (its reference was refused: `refusalReason`) */
            state: components["schemas"]["MyListingState"];
            /** @description REFUSED: the desk's reason, when it gave one */
            refusalReason: string | null;
            condition: components["schemas"]["BookCondition"];
            /** @example 2500 */
            priceXaf: number;
            /**
             * @description Read only here (epic 05 changes it)
             * @example 1
             */
            quantity: number;
            description: string | null;
            sellerRef: string | null;
            /**
             * Format: date-time
             * @description Its first publication; null for a draft never published
             */
            publishedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** @description « Supprimer » is offered: a draft never published, or a copy not public of a refused reference (readers never saw it) */
            deletable: boolean;
            book: components["schemas"]["MyListingBookDto"];
            edition: components["schemas"]["MyListingEditionDto"];
            /** @description In order, the first the main one */
            photos: components["schemas"]["MyListingPhotoDto"][];
        };
        MyListingsDto: {
            /** @description Every copy of the caller's shop, newest first, unpaged */
            items: components["schemas"]["MyListingDto"][];
        };
        UpdateListingDto: {
            /**
             * Format: uuid
             * @description A draft only: another edition the shop may see (approved, or its own pending one)
             */
            editionId?: string;
            condition?: components["schemas"]["BookCondition"];
            /**
             * @description Whole francs CFA; live at once on a published copy
             * @example 3000
             */
            priceXaf?: number;
            /** @description « Défauts à signaler », trimmed; null clears it (refused while the condition is ACCEPTABLE); blank is left unchanged */
            description?: string | null;
            /** @description « Votre référence », trimmed; null clears it */
            sellerRef?: string | null;
            /** @description The new list of photos in order, the first the main one: the copy's own (`photos[].id`) and new ready uploads of the shop */
            photoUploadIds?: string[];
        };
        /**
         * @description PENDING_REVIEW: proposed by the caller's shop, waiting for Binah Shelf; its copies wait too
         * @enum {string}
         */
        SellerEditionStatus: "APPROVED" | "PENDING_REVIEW";
        SellerEditionDto: {
            /**
             * Format: uuid
             * @description The edition (`editionId` of `POST /v1/seller/listings`)
             */
            id: string;
            /**
             * Format: uuid
             * @description Its work (`workId` of `POST /v1/seller/editions`, « Une autre édition de ce livre »)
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
            /** @description PENDING_REVIEW: proposed by the caller's shop, waiting for Binah Shelf; its copies wait too */
            status: components["schemas"]["SellerEditionStatus"];
        };
        SellerEditionsDto: {
            /** @description At most 10, the most relevant first; in stock anywhere or not */
            items: components["schemas"]["SellerEditionDto"][];
        };
        ProposedWorkDto: {
            /** @example Sous l’orage */
            title: string;
            /** @example Seydou Badian */
            author: string;
            /**
             * @description ISO 639-1, two lower-case letters
             * @example fr
             */
            language: string;
            rayon: components["schemas"]["Rayon"];
            summary?: string;
        };
        ProposedEditionDto: {
            /**
             * @description ISBN-10 or ISBN-13 with a valid check digit (else 400 ISBN_INVALID); stored as 13 digits
             * @example 978-2-7087-0123-6
             */
            isbn?: string;
            /** @example Présence Africaine */
            publisher?: string;
            /** @example 1963 */
            publishedYear?: number;
            format?: components["schemas"]["BookFormat"];
            pages?: number;
        };
        ProposeEditionDto: {
            /** @description A new book: its work. Not with `workId` */
            work?: components["schemas"]["ProposedWorkDto"];
            /**
             * Format: uuid
             * @description « Une autre édition de ce livre »: an approved work (`SellerEdition.workId`). Not with `work`
             */
            workId?: string;
            /** @description The edition; every field optional */
            edition?: components["schemas"]["ProposedEditionDto"];
            /** @description « Ce n'est pas celui-ci »: the similar references were seen; create anyway */
            notADuplicate?: boolean;
            /** @description The seller's copy, with the rules of `POST /v1/seller/listings` */
            copy: components["schemas"]["ListingCopyDto"];
        };
        /** @enum {string} */
        EditionProposalOutcome: "PROPOSED" | "ISBN_UNDER_REVIEW";
        ProposedListingDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["ListingStatus"];
            /** @description true for a published copy: « En attente de vérification » */
            waitingReview: boolean;
        };
        EditionProposalDto: {
            outcome: components["schemas"]["EditionProposalOutcome"];
            /** @description The proposed reference (PENDING_REVIEW); null for ISBN_UNDER_REVIEW */
            edition: components["schemas"]["SellerEditionDto"] | null;
            listing: components["schemas"]["ProposedListingDto"];
        };
        EditionPatchDto: {
            title?: string;
            author?: string;
            /** @example fr */
            language?: string;
            rayon?: components["schemas"]["Rayon"];
            summary?: string | null;
            /** @description ISBN-10 or ISBN-13 (400 ISBN_INVALID otherwise) */
            isbn?: string | null;
            publisher?: string | null;
            publishedYear?: number | null;
            format?: components["schemas"]["BookFormat"] | null;
            pages?: number | null;
            /** @description « Ce n'est pas celui-ci »: a new title or author is close to references the seller saw; save anyway */
            notADuplicate?: boolean;
        };
        PriceRangeValueDto: {
            /** @example 2000 */
            minXaf: number;
            /** @example 3500 */
            maxXaf: number;
        };
        PriceRangeDto: {
            /** @description The lowest and highest price of the edition in this condition in 3 or more other approved shops (published, in stock); null below 3 shops */
            range: components["schemas"]["PriceRangeValueDto"] | null;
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
        ChangedStoreDto: {
            /** Format: uuid */
            id: string;
            slug: string;
            /** @description Its live name. */
            name: string;
            city: components["schemas"]["City"];
            district: string;
        };
        /**
         * @description In the storefront’s order.
         * @enum {string}
         */
        StoreChangeField: "name" | "tagline" | "about" | "city" | "district" | "address" | "hours" | "specialities" | "activityType";
        QueuedStoreChangeDto: {
            /** Format: uuid */
            id: string;
            store: components["schemas"]["ChangedStoreDto"];
            /** Format: date-time */
            createdAt: string;
            /** @description In the storefront’s order. */
            fields: components["schemas"]["StoreChangeField"][];
            /** @description A request on the admin’s own shop: another admin decides it. */
            ownedByYou: boolean;
        };
        StoreChangeQueueDto: {
            items: components["schemas"]["QueuedStoreChangeDto"][];
        };
        StoreProfileDto: {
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
        };
        StoreChangeDetailDto: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["StoreChangeStatus"];
            proposed: components["schemas"]["ProposedChangesDto"];
            reason: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            reviewedAt: string | null;
            /** @description The admin’s reason for a refusal, plain text. */
            reviewNote: string | null;
            store: components["schemas"]["ChangedStoreDto"];
            /**
             * @description The shop’s owner; empty once the account is deleted.
             * @example Brice Ndongo
             */
            ownerName: string;
            ownedByYou: boolean;
            /** @description The live values, read now. */
            current: components["schemas"]["StoreProfileDto"];
            /** @description The shop’s other requests, newest first. */
            history: components["schemas"]["StoreChangeRequestDto"][];
        };
        RefuseStoreChangeDto: {
            /** @example Le nouveau nom ressemble trop à une autre boutique. */
            reason: string;
        };
        ProposingShopDto: {
            /** Format: uuid */
            id: string;
            /** @example Kiosque Mokolo */
            name: string;
        };
        DuplicateReferenceDto: {
            /** Format: uuid */
            editionId: string;
            /** Format: uuid */
            workId: string;
            /** @example 92 */
            score: number;
            title: string;
            author: string;
            isbn: string | null;
            publisher: string | null;
            publishedYear: number | null;
            format: components["schemas"]["BookFormat"] | null;
            /** @description APPROVED: a merge target; else another proposal */
            status: components["schemas"]["ReferenceStatus"];
        };
        QueuedReferenceDto: {
            /**
             * Format: uuid
             * @description The edition
             */
            id: string;
            /** Format: uuid */
            workId: string;
            /** @example Sous l’orage */
            title: string;
            /** @example Seydou Badian */
            author: string;
            /** @description Null: « ISBN manquant » */
            isbn: string | null;
            /** @description The check line of a row with no likely duplicate */
            publisher: string | null;
            publishedYear: number | null;
            /** Format: date-time */
            submittedAt: string;
            /** @description A new book; false: « une autre édition » of an approved work */
            newWork: boolean;
            shop: components["schemas"]["ProposingShopDto"];
            duplicate: components["schemas"]["DuplicateReferenceDto"] | null;
            /** @description Copies attached, any shop, any status */
            copies: number;
            /** @description Up to 3 main photos of the attached copies */
            thumbnails: string[];
            /** @description Proposed by the admin’s own shop: another admin decides it */
            ownedByYou: boolean;
        };
        ReferenceQueueDto: {
            items: components["schemas"]["QueuedReferenceDto"][];
            /** @description How many references wait in all; more than `items` when the queue is capped */
            total: number;
        };
        ReferenceWorkDto: {
            title: string;
            author: string;
            /** @example fr */
            language: string;
            rayon: components["schemas"]["Rayon"];
            summary: string | null;
            status: components["schemas"]["ReferenceStatus"];
        };
        ReferenceEditionDto: {
            isbn: string | null;
            /** @description The ISBN a refusal gave back; desk only */
            refusedIsbn: string | null;
            publisher: string | null;
            publishedYear: number | null;
            format: components["schemas"]["BookFormat"] | null;
            pages: number | null;
            status: components["schemas"]["ReferenceStatus"];
            /** Format: date-time */
            reviewedAt: string | null;
            /** @description The refusal’s reason */
            reviewNote: string | null;
        };
        DeskCopyDto: {
            /** Format: uuid */
            id: string;
            condition: components["schemas"]["BookCondition"];
            priceXaf: number;
            status: components["schemas"]["ListingStatus"];
            photoUrl: string | null;
            /** @description Every photo of the copy, in order (story 04-03); the first is `photoUrl` */
            photos: string[];
            shopName: string;
        };
        /** @enum {string} */
        ReferenceDecision: "APPROVED" | "CORRECTED" | "MERGED" | "REFUSED";
        ReferenceHistoryDto: {
            decision: components["schemas"]["ReferenceDecision"];
            /** Format: date-time */
            at: string;
            /** @example Mireille */
            by: string;
            reason: string | null;
        };
        ReferenceDetailDto: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            workId: string;
            /** Format: date-time */
            submittedAt: string;
            newWork: boolean;
            work: components["schemas"]["ReferenceWorkDto"];
            edition: components["schemas"]["ReferenceEditionDto"];
            shop: components["schemas"]["ProposingShopDto"];
            copies: components["schemas"]["DeskCopyDto"][];
            duplicate: components["schemas"]["DuplicateReferenceDto"] | null;
            history: components["schemas"]["ReferenceHistoryDto"][];
            ownedByYou: boolean;
        };
        DecidedReferenceDto: {
            /**
             * Format: uuid
             * @description The reference decided (a merged one no longer exists)
             */
            id: string;
            decision: components["schemas"]["ReferenceDecision"];
            /**
             * Format: uuid
             * @description The edition its copies are on now
             */
            editionId: string;
            /**
             * Format: uuid
             * @description That edition’s work
             */
            workId: string;
        };
        CorrectReferenceDto: {
            title?: string;
            author?: string;
            /** @example fr */
            language?: string;
            rayon?: components["schemas"]["Rayon"];
            summary?: string | null;
            /** @description ISBN-10 or ISBN-13 (400 ISBN_INVALID otherwise) */
            isbn?: string | null;
            publisher?: string | null;
            publishedYear?: number | null;
            format?: components["schemas"]["BookFormat"] | null;
            pages?: number | null;
        };
        /**
         * @description EDITION: `targetId` is an approved edition; WORK: an approved work
         * @enum {string}
         */
        MergeLevel: "EDITION" | "WORK";
        MergeReferenceDto: {
            /** @description EDITION: `targetId` is an approved edition; WORK: an approved work */
            level: components["schemas"]["MergeLevel"];
            /** Format: uuid */
            targetId: string;
        };
        RefuseReferenceDto: {
            /** @example Fiche en double, photo illisible. */
            reason: string;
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
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The API and its database answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The database does not answer */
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
            query?: {
                /** @description The copy to show. Unknown, of another book, or not a UUID: the default copy (in stock and cheapest, then the oldest; else the most recently sold out). The response's `listing.id` says which */
                listing?: string;
            };
            header?: never;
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
                city?: components["schemas"]["City"];
                /** @description A shop's slug; an unknown one leaves no result */
                store?: string;
                sort?: components["schemas"]["SearchSort"];
                page?: number;
                /** @description The `next` of the previous page: continue right after its last copy (the continued list). Not with `page`. */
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
    SearchController_suggest: {
        parameters: {
            query: {
                /** @description Title, author or ISBN; trimmed, 2 to 100 characters */
                q: string;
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
            query?: never;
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
            /** @description VALIDATION_FAILED */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EMAIL_TAKEN */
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
        requestBody?: never;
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
            /** @description INVALID_CREDENTIALS (wrong or missing current password), or VALIDATION_FAILED (« SUPPRIMER » not typed) */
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
    MeController_rename: {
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
            /** @description VALIDATION_FAILED: an empty name or one over 80 characters */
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
    ShelfController_kept: {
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
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["KeptDto"];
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
            /** @description LISTING_NOT_FOUND: not a listing id */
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
            header?: never;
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
            header?: never;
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
            header?: never;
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
            /** @description The live shop and its latest change request */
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
    SellerStoreController_history: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreChangeRequestListDto"];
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
    SellerStoreController_request: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateStoreChangeRequestDto"];
            };
        };
        responses: {
            /** @description PENDING, holding only the fields that differ from the live shop */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreChangeRequestDto"];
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
            /** @description CHANGE_PENDING: another request waits */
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
    SellerStoreController_cancel: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description CANCELLED */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreChangeRequestDto"];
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
            /** @description NO_STORE: the session’s user has no approved shop; NO_PENDING_CHANGE */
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
            header?: never;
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
            /** @description VALIDATION_FAILED, `details` naming each field: price 100–500 000 whole, quantity 1–99, defects required for ACCEPTABLE and ≤ 500 characters, reference ≤ 40, no hidden character, `photoUploadIds` at most 6 distinct uuids; an unknown field (`storeId`, `status`…). PHOTO_REQUIRED: a used copy (not NEW) published without a photo. PHOTO_NOT_AVAILABLE: a photo unknown, another shop’s, not ready, removed, older than 23 h or on a listing already */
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
            /** @description EDITION_NOT_FOUND (unknown, or a reference the caller's shop may not see) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REFERENCE_DECIDED: the shop's pending reference was refused or merged away by the desk meanwhile (story 04-05) */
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
            /** @description The draft, or the copy of a refused reference, is gone, its photos destroyed */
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
            /** @description LISTING_NOT_DELETABLE: published once (published, withdrawn, or back to draft) and its reference not refused: withdraw it instead */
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
            header?: never;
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
            /** @description VALIDATION_FAILED: the rules of `POST` (`details` naming each field; `quantity`, `status` or any unknown field refused; defects required for ACCEPTABLE). PHOTO_REQUIRED: a published used copy left without a photo. PHOTO_NOT_AVAILABLE: a new photo unknown, another shop's, not ready or on a listing already */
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
            /** @description LISTING_NOT_FOUND: unknown, or another shop's copy (its existence is not said); EDITION_NOT_FOUND: an edition the shop may not see */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EDITION_LOCKED: a copy once published keeps its edition (but a withdrawn copy of a refused reference); REFERENCE_DECIDED: its edition or the new pending one was decided meanwhile */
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
            /** @description « Publier » a draft, « Remettre en ligne » a withdrawn copy: PUBLISHED (WAITING_REVIEW while its reference is pending) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyListingDto"];
                };
            };
            /** @description PHOTO_REQUIRED: a used copy without a photo */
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
            /** @description ALREADY_PUBLISHED; REFERENCE_REFUSED: its reference was refused (pick another edition first); REFERENCE_DECIDED: decided by the desk meanwhile */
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
            /** @description Approved editions, and the caller's shop's own pending ones (`status`) */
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
    SellerEditionsController_propose: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProposeEditionDto"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EditionProposalDto"];
                };
            };
            /** @description VALIDATION_FAILED (`details` naming each field; exactly one of `work` and `workId`); ISBN_INVALID: not an ISBN-10 or ISBN-13, or a wrong check digit */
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
            /** @description WORK_NOT_FOUND: `workId` is not an approved work */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description ISBN_EXISTS: `details.edition` holds this ISBN (pick it); SIMILAR_EXISTS: `details.suggestions`, up to 5 similar references (pick one, or send again with `notADuplicate: true`). Nothing is created */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description PROPOSAL_LIMIT: the shop proposed 20 references in the last 24 hours */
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
    SellerEditionsController_correct: {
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
                "application/json": components["schemas"]["EditionPatchDto"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerEditionDto"];
                };
            };
            /** @description VALIDATION_FAILED; ISBN_INVALID */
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
            /** @description FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved; NOT_YOUR_REFERENCE: proposed by another shop, or the catalogue's own */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description EDITION_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING: already approved or refused (or the work of « une autre édition », approved); ISBN_EXISTS; ISBN_UNDER_REVIEW; SIMILAR_EXISTS: a new title or author is close to `details.suggestions` (send again with `notADuplicate: true`); REFERENCE_SHARED: another shop has a copy of it, so its ISBN, title, author and format no longer change */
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
            /** @description « Autres « bon état » : 2 000 – 3 500 F » (story 04-06): other shops only, 3 at least */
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
            /** @description UNAUTHENTICATED */
            401: {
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
            /** @description NOT_PENDING (already reviewed, or not sent); OWNER_GONE (account deleted); PHONE_IN_USE */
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
            /** @description UNAUTHENTICATED */
            401: {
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
            /** @description UNAUTHENTICATED */
            401: {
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
            /** @description UNAUTHENTICATED */
            401: {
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
    StoreChangeRequestsController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The pending requests, oldest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreChangeQueueDto"];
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
    StoreChangeRequestsController_detail: {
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
                    "application/json": components["schemas"]["StoreChangeDetailDto"];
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
            /** @description CHANGE_NOT_FOUND */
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
    StoreChangeRequestsController_approve: {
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
            /** @description Approved: the values are live, journaled, the seller emailed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreChangeRequestDto"];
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
            /** @description OWN_REQUEST: a request on the admin’s own shop, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CHANGE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (decided, or cancelled by the seller); CHANGE_INVALID (values the storefront rules no longer allow: refuse it) */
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
    StoreChangeRequestsController_refuse: {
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
                "application/json": components["schemas"]["RefuseStoreChangeDto"];
            };
        };
        responses: {
            /** @description Refused with its reason, journaled, the seller emailed; the shop untouched */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreChangeRequestDto"];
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
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_REQUEST: a request on the admin’s own shop, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description CHANGE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (decided, or cancelled by the seller) */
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
    BookReferencesController_list: {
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
                    "application/json": components["schemas"]["ReferenceQueueDto"];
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
    BookReferencesController_mergeTargets: {
        parameters: {
            query: {
                /** @description A title, an author or an ISBN */
                q: unknown;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Approved editions of approved works only, the most relevant first */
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
    BookReferencesController_detail: {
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
                    "application/json": components["schemas"]["ReferenceDetailDto"];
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
            /** @description REFERENCE_NOT_FOUND (unknown, or the catalogue’s own edition) */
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
    BookReferencesController_approve: {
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
            /** @description « Valider » / « Garder séparée »: approved with its work, its waiting copies public, journaled */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecidedReferenceDto"];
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
            /** @description OWN_REFERENCE: proposed by the admin’s own shop, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REFERENCE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already approved, refused or merged, or the catalogue’s own edition); DECISION_CROSSED (another decision touched the same works at the same instant) */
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
    BookReferencesController_correct: {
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
                "application/json": components["schemas"]["CorrectReferenceDto"];
            };
        };
        responses: {
            /** @description « Corriger puis valider »: the fields changed, then approved; before and after journaled */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecidedReferenceDto"];
                };
            };
            /** @description VALIDATION_FAILED; ISBN_INVALID; NOTHING_TO_CORRECT (no field changes) */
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
            /** @description OWN_REFERENCE: proposed by the admin’s own shop, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REFERENCE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already approved, refused or merged, or the catalogue’s own edition); DECISION_CROSSED (another decision touched the same works at the same instant); ISBN_EXISTS (`details.editionId` and `details.status`: an approved one, merge instead; a pending one, decide it first); WORK_APPROVED (the work of « une autre édition » is not corrected here) */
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
    BookReferencesController_merge: {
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
                "application/json": components["schemas"]["MergeReferenceDto"];
            };
        };
        responses: {
            /** @description « Fusionner »: the copies follow, the pending reference is folded in, journaled, the shop emailed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecidedReferenceDto"];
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
            /** @description OWN_REFERENCE: proposed by the admin’s own shop, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REFERENCE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already approved, refused or merged, or the catalogue’s own edition); DECISION_CROSSED (another decision touched the same works at the same instant); MERGE_TARGET_NOT_APPROVED (unknown, gone or not approved); WORK_APPROVED (WORK level for « une autre édition »); WORK_HAS_EDITIONS (the pending work holds another edition) */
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
    BookReferencesController_refuse: {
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
                "application/json": components["schemas"]["RefuseReferenceDto"];
            };
        };
        responses: {
            /** @description Refused with its reason, its ISBN given back, its copies drafted, journaled, the shop emailed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecidedReferenceDto"];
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
            /** @description UNAUTHENTICATED */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description OWN_REFERENCE: proposed by the admin’s own shop, another admin decides it */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description REFERENCE_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApiErrorDto"];
                };
            };
            /** @description NOT_PENDING (already approved, refused or merged, or the catalogue’s own edition); DECISION_CROSSED (another decision touched the same works at the same instant) */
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
}
