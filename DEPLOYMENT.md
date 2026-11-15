# Public deployment checklist

This project currently supports a **college demonstration only**. Bids do not create a sale, and the app has no payments or shipping. The code is prepared for a single-instance deployment, but do not open registration to the public until the decisions and checks below are complete.

## Decisions required before public access

1. Choose the final brand, domain, hosting provider, PostgreSQL provider, and data region. Update the [Privacy Policy](client/src/LegalPages.tsx) with the real providers and data location. The operator is currently identified as Anushka Mookim, Bengaluru, Karnataka, India.
2. Have the Privacy Policy and Terms reviewed for the actual audience and launch date. The Indian Digital Personal Data Protection Act and Rules have phased commencement dates; recheck the current requirements before launch. Keep the service demo-only unless the product, legal, and operational design is revised for real transactions.
3. Decide how users will verify email addresses and recover lost passwords before open self-registration. These flows are **not implemented** yet. For a private college demonstration, use a small known audience instead of claiming public account readiness.
4. Choose a durable image storage volume and database backup strategy. Test a restore into a separate environment. The app cannot recover lost data without the provider's backups.
5. Choose one application instance. Socket.IO rooms and rate-limit counters are currently process-local. Multiple instances require a shared Socket.IO adapter and shared rate-limit store before scaling.

## Production configuration

Use a reverse proxy or hosting platform that terminates HTTPS and forwards requests to one Node server. Serve the React build and API from the same public origin. Set these environment variables in the hosting platform's secret/config system; do not commit a production `.env` file:

| Variable | Requirement |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | PostgreSQL connection string with provider-required TLS settings |
| `JWT_SECRET` | Random secret of at least 32 characters, stored securely and backed up |
| `PUBLIC_ORIGIN` | Exact HTTPS origin, e.g. `https://auction.example.com` (no trailing slash) |
| `HOST` | Interface supplied by the host, often `0.0.0.0` |
| `PORT` | Port supplied by the host |
| `UPLOAD_DIR` | Absolute path on a durable, backed-up volume |
| `TRUST_PROXY_HOPS` | Number of trusted proxy hops; configure for the actual platform |
| `LEGAL_REVIEWED` | Set to `true` only after the legal pages match the deployed service |
| `OPERATOR_USER_ID` | ID of your own registered account from Account settings; enables the private operator page |

Production startup refuses missing HTTPS origin, missing durable upload path, unreviewed legal pages, or an unbuilt frontend. `db:seed` refuses to run in production so demo passwords cannot be introduced by accident.

## Release procedure

1. Require the GitHub `Verify` workflow to pass for changes. Rebase or resolve conflicts before merging; no process can guarantee future branches will never conflict.
2. Back up PostgreSQL and uploaded images. Verify the backup is usable in a separate environment.
3. Run `npm ci`, `npm run build`, `npx tsc --noEmit -p client/tsconfig.json`, and `npm test` in CI.
4. Set the production environment and run `npm run db:setup`. This applies the idempotent schema changes; run it after the backup.
   To show the fictional sample listings on a fresh deployment, run `npm run db:catalog` after schema setup. This seed can run in production and creates a locked demo seller. Do not run `db:seed` in production; it contains known-password demo accounts.
5. Start `npm run start -w server` behind HTTPS. Check `/api/health` for process liveness and `/api/ready` for database connectivity.
6. Check registration, Terms acceptance, upload, bid concurrency, closing, logout, export, deletion, and reconnect on a staging copy before public traffic.
7. Monitor 5xx errors, database availability, disk capacity, and backups. Keep a documented rollback and incident contact.

## Privacy and operational notes

- Passwords are stored as bcrypt hashes. Sessions are signed cookies backed by revocable PostgreSQL session rows. Logout deletes the server session.
- New auction images are uploaded to this app, limited to 5 MB and 25 megapixels, checked by file signature, resized, re-encoded as WebP without EXIF metadata, and served only while a listing references them. The app does not load seller-selected external images for new listings.
- Account export provides the user's profile, auctions, and bids. Account deletion removes direct identifiers and sessions, closes and scrubs listings, and preserves anonymized bid amounts and timestamps for demo integrity.
- The operator page exposes names, emails, registration dates, last successful sign-ins, and valid session counts only to the configured account ID. It does not record a complete login history or show live browser presence.
- The 20 catalog listings are invented examples with original local vector artwork and clear demo labels. No physical goods are offered through them. Review all content before public launch.
- The rate limiter uses process memory. It is appropriate for one app instance, not a distributed deployment.
- The app has no email verification, password reset, audit-log retention policy, or tested backup/restore procedure. Address these before a wider public launch.

Official sources to recheck for India: [DPDP Act](https://www.indiacode.nic.in/indiacode/handle/123456789/22037?view_type=browse), [DPDP Rules and commencement notification](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025686cadad39.pdf), and [IT intermediary rules](https://upload.indiacode.nic.in/showfile?actid=AC_CEN_45_76_00001_200021_1517807324077&filename=information_technology_%28intermediary_guidelines_and_digital_media_ethics_code%29_rules%2C_2021_%28updated_06.04.2023%29-.pdf&type=rule).
