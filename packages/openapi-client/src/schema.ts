// Generated from apps/api/openapi.json by `pnpm generate:api`. Do not edit.
export interface paths {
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
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        StoreSummaryDto: {
            /** @example page-237 */
            slug: string;
            /** @example Page 237 */
            name: string;
            /** @example Bastos */
            district: string;
        };
        /** @enum {string} */
        BookCondition: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
        ListingDto: {
            store: components["schemas"]["StoreSummaryDto"];
            /**
             * @description Price in whole CFA francs (XAF)
             * @example 7500
             */
            priceXaf: number;
            condition: components["schemas"]["BookCondition"];
            /** @example 3 */
            quantity: number;
        };
        BookPageDto: {
            /** @example les-impatientes */
            slug: string;
            /** @example Les Impatientes */
            title: string;
            /** @example Djaïli Amadou Amal */
            author: string;
            isbn: string | null;
            listing: components["schemas"]["ListingDto"] | null;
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
    BooksController_getBookPage: {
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
                    "application/json": components["schemas"]["BookPageDto"];
                };
            };
            /** @description Unknown book */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
}
