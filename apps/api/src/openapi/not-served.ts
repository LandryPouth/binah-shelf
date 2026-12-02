/**
 * Imported first by `export.ts`, before the app's modules: the OpenAPI export builds the app but
 * never serves it, sends a code or an email, nor hashes a code. With no NODE_ENV (CI has none, and
 * no apps/api/.env) it runs as development, so the startup refusals that guard a real server
 * (WhatsApp variables, PHONE_CODE_PEPPER, the mail key) do not ask the export for production
 * secrets. An explicit NODE_ENV is kept; `main.ts` never imports this file, so an API started
 * without NODE_ENV still counts as production and still refuses to start without its secrets.
 */
process.env.NODE_ENV ||= 'development';

export {};
