# PocketFlow PHP + MySQL (XAMPP)

## Local setup

1. Start Apache and MySQL in the XAMPP Control Panel. Create a MySQL database named `pocketflow` using `utf8mb4` and MySQL 8.0 or newer.
2. Copy `.env.example` to `.env` in this directory and set the local database password. Keep `.env` private; never commit it.
3. In XAMPP Apache configuration, point a local virtual host at `server-php/public` and use port `8080` (or set `VITE_API_PROXY_TARGET` to the host/port you choose). The public directory is the document root; enable `mod_rewrite` and `AllowOverride All`.
4. Use PHP 8.1 or newer and enable `pdo_mysql`, `curl`, `openssl`, and `mbstring`; `pdo_sqlite` is needed only for importing a SQLite source, and `pdo_pgsql` only for importing a PostgreSQL source.
5. Apply the schema once with `php server-php/bin/migrate.php` from the project root. The migration is versioned, safe to rerun, and never drops tables.
6. Copy `web/.env.example` to `web/.env.local`. Set `VITE_API_PROXY_TARGET=http://127.0.0.1:8080`. Start the Vite app normally. The Vite `/api` proxy forwards to PHP; all app data remains in MySQL.

For a PHP-capable production host, publish the Vite `web/dist` build and configure the PHP host to serve `server-php/public` at the same origin under `/api`, or set `VITE_API_BASE_URL` to the PHP API origin and allow that exact origin in `POCKETFLOW_APP_ORIGINS`. Prefer a same-site frontend/API deployment: browsers may block session cookies when the API is on a different site even if CORS is configured. For a cross-site API, set `POCKETFLOW_COOKIE_SAMESITE=None` and use HTTPS; third-party-cookie restrictions may still prevent sign-in. Configure MySQL with a private, least-privilege account and TLS; do not expose the database port publicly. This PHP API is not served by the current Vercel project. Vercel is used only for the optional AI function.

## Google sign-in

`POCKETFLOW_GOOGLE_CLIENT_ID` on PHP (and on Vercel while the legacy Go API remains active) and `VITE_GOOGLE_CLIENT_ID` in the web build must be the same Google OAuth Web client ID. In Google Cloud Console, add the exact browser origins (for example `http://localhost:5173` and your real HTTPS website origin) under **Authorized JavaScript origins**. Origins contain a scheme and hostname, never a path. Android signing certificate fingerprints belong to the Android OAuth client and do not authorize a browser origin. The Google sign-in endpoint verifies the ID token audience, issuer, expiry, and verified email server-side.

## AI Assistant

The browser sends only the typed question; account records, shopping items, and preferences are not attached. PHP issues a short-lived signed token after verifying the signed-in account. Set the same random `POCKETFLOW_AI_AUTH_SECRET` only in the PHP host environment and Vercel project environment, plus `POCKETFLOW_WEB_ORIGIN` on Vercel and `VITE_AI_ENDPOINT_URL` in the web build when the frontend is hosted separately. For a Vercel-hosted frontend, the default endpoint is `/api/assistant`; for local development, set the URL to the deployed function. Vercel AI Gateway handles model access; do not add provider API keys. AI is unavailable in an offline-only session, and only the question text is sent to the model through AI Gateway. The PHP-issued token expires after two minutes.

## Non-destructive legacy import

Take a backup of the source database first and do not remove or reset it. Import supports SQLite and PostgreSQL source DSNs when the matching PDO extension is enabled. Set `POCKETFLOW_SOURCE_DSN`, `POCKETFLOW_SOURCE_USER`, and `POCKETFLOW_SOURCE_PASSWORD` in the environment for the one-time CLI run. The importer only inserts missing rows, skips exact duplicates, aborts on conflicting duplicates, imports shopping and finance data and existing password hashes, and intentionally does not transfer login sessions. Run a dry-run first, inspect the counts, then repeat without `--dry-run`. Do not point `VITE_API_BASE_URL` at the MySQL host until the imported counts and representative records have been verified.
