# Going, Going — Real-Time Bidding Platform

A learning and demonstration auction app built with React, Express, Socket.IO, and PostgreSQL. Prices are in **USD**. The app does not collect payments or arrange shipping.

## What it does

- Visitors browse active and closed auctions, including bid history and winners.
- Registered users create auctions and bid on other users' active auctions.
- Accepted bids appear live in every browser viewing the auction.
- Closed auctions reject bids and show the highest bidder, or no winner if there were no bids.
- Browser reconnects fetch the saved auction state over HTTP.
- The catalog contains 20 clearly fictional listings with original SVG illustrations. It does not use web photos, brands, provenance claims, or real items for sale.

## Requirements

- Node.js 22 or newer
- PostgreSQL 14 or newer for a persistent local installation
- npm

For a quick disposable demo, run `npm install` and then `npm run demo`. This starts an embedded PostgreSQL server, creates the schema and demo accounts, and launches both app servers. Open the local URL printed by the command. Press Ctrl+C to stop. Normal shutdown removes the demo data; if the process is killed abruptly, `npm run demo:clean` removes stale demo clusters, and the next demo launch also cleans them. The embedded server comes from the open-source `embedded-postgres` package and runs locally, without an external database account.

For a **persistent local app**, run `npm run dev:persistent` instead and open the URL it prints. It chooses free local ports, so it can run alongside another development server. It keeps PostgreSQL data in the ignored `.local-postgres/dev` directory. Account and auction data survives restarts. The database password and session signing secret are generated on first run and stored in ignored `.local-postgres/dev-config.json`. Do not delete these files if you want to keep the local database and existing sessions.

Both local demo commands add the 20 sample listings automatically. The catalog seed is idempotent: restarting does not duplicate them or reset accepted bids. The embedded persistent database is separate from the `DATABASE_URL` in `server/.env`. To add the fictional catalog to the PostgreSQL database named by that URL, run `npm run db:setup` first, then `npm run db:catalog`. The catalog seed creates a demo seller account with an unknown random password and no login access. `npm run db:seed` is a separate local-only command for the three known-password demo accounts and one camera listing.

When someone registers, the server writes their name, normalized email, a bcrypt password hash, and the legal version they accepted to the PostgreSQL `users` table. The plaintext password is never stored. Their browser receives an HTTP-only signed session cookie backed by a revocable database session. Bid and auction records are stored in PostgreSQL. Uploaded images are stored under `.local-postgres/uploads` in persistent local mode. For a deployed app, records go to the PostgreSQL database specified by `DATABASE_URL` and images to the configured `UPLOAD_DIR`.

The site includes a Privacy Policy, Terms and Conditions, and account data export and deletion controls. Read [DEPLOYMENT.md](DEPLOYMENT.md) before any public launch; hosting, legal review, backups, and email recovery remain launch decisions.

### Private operator page

The private `/operator` page lists registered accounts, registration dates, last successful sign-ins, and unexpired session counts. Sign-ins before this feature was added appear as **Not recorded** until that user signs in again. Session counts do **not** show who currently has a browser open. The app does not keep a full history of every past sign-in.

For the persistent local app, register your own account first. Its ID appears on **Account settings**. Stop the app, then start it with that ID in PowerShell:

```powershell
$env:OPERATOR_USER_ID = 'your-account-id'
npm.cmd run dev:persistent
```

Sign in to that account and open **Operator** in the navigation. Other accounts receive HTTP 403 from the operator API, even if they type the URL directly. Keep this ID tied to your account; do not choose a seed account or someone else's ID. For a standard server setup, set `OPERATOR_USER_ID` in `server/.env`; for deployment, set it in the host's environment. If unset, no account has operator access. The account ID is used instead of an email address because this demo does not verify email ownership.

## Setup

1. Create a local database, for example with `createdb rtb_demo`, or in `psql`:

   ```sql
   CREATE DATABASE rtb_demo;
   ```

2. Copy `server/.env.example` to `server/.env`. Set `DATABASE_URL` to your PostgreSQL connection string and replace `JWT_SECRET` with a long random string. The Vite dev server proxies API and Socket.IO traffic to port 3001.
3. From the repository root, run:

   ```bash
   npm install
   npm run db:setup
   npm run db:seed
   npm run db:catalog
   npm run dev
   ```

4. Open <http://localhost:5173>. The API runs on <http://localhost:3001>.

On Windows PowerShell with script execution disabled, use `npm.cmd` instead of `npm`.

### Demo accounts

After `npm run db:seed`, all three accounts use password `DemoPass123!`:

| Role | Email |
| --- | --- |
| Seller | `ava@example.com` |
| Bidder | `ben@example.com` |
| Bidder | `cara@example.com` |

The local-only account seed creates a sample auction owned by Ava. Re-running it does not duplicate that auction. Do not run known-password demo accounts on a public deployment; use `db:catalog` for the fictional listings instead.

## Architecture

```text
client/                 React, TypeScript, Vite, responsive UI
server/src/app.js       Express routes and error handling
server/src/auth.js      Password hashing, revocable sessions, legal acceptance
server/src/auctions.js  Auction queries, closing, transactional bidding
server/src/account.js   Account export and deletion
server/src/images.js    Same-origin image uploads
server/src/demo-catalog.js  Fictional catalog data
server/src/seed-catalog.js  Idempotent catalog seed
server/src/operator.js  Private account overview
server/src/index.js     HTTP server, Socket.IO rooms, closing worker
server/schema.sql       PostgreSQL tables and indexes
server/test/            Validation and PostgreSQL/Socket.IO integration tests
```

The backend stores money as integer cents (`BIGINT`) and validates decimal input before conversion. API responses expose safe integer cents; the UI formats them as USD. This avoids floating-point decisions when comparing bids.

Each bid transaction locks its auction row with `SELECT ... FOR UPDATE`. After acquiring the lock, it reads the **database server clock**, checks the closing time, seller restriction, duplicate request ID, and minimum amount, then inserts the bid and updates the auction's highest bid in the same transaction. A competing bid waits for the first transaction and validates against the newly committed price. Socket.IO emits `bid:accepted` only after commit. `requestId` prevents an accidental retry from being accepted twice.

The auction's highest bidder is updated with each accepted bid and becomes the winner when the auction closes. A one-second background worker persists closed status and emits `auction:closed`. Reads also compute effective status from the database clock, and detail reads persist closure if the worker is late. Bid requests independently check the clock under the row lock, so a late worker cannot allow late bids.

The auction detail page joins `auction:<id>`. It applies live events to the price and bid history. On every socket connection, including a reconnect, it fetches the latest persisted state from the API. Socket messages are never the permanent record.

## Run checks

```bash
npm run build
npx tsc --noEmit -p client/tsconfig.json
npm test
```

`npm test` creates a disposable embedded PostgreSQL database, runs the full suite, and removes the database afterward. No external account or database setup is required for tests. `npm run test:unit` runs the underlying suite directly; its database integration cases need a **separate test database** whose name contains `test`. The suite applies the schema and truncates its tables, so never point it at a database with data you need.

PowerShell example:

```powershell
$env:TEST_DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/rtb_test'
npm.cmd test
```

The integration suite covers bids, closing, concurrent requests, two socket viewers, reconnects, legal acceptance, upload validation, account deletion, session revocation, and cross-site request rejection.

## Short demo script

1. Run the app and open the sample auction in two browser windows. Log in as Ben in one window and Cara in the other.
2. Bid **$75.00** as Ben. Both windows should show the new price, **$80.00** minimum next bid, and Ben in the history without refreshing.
3. Try **$79.00** as Cara. The server rejects it and explains the current minimum. Bid **$80.00** and see both windows update.
4. Create a short-lived auction to demonstrate closing. When its countdown ends, both viewers see it close. A later bid is rejected, and the highest bidder is shown as winner. An auction with no bids shows no winner.

For a fast scripted closing demo in a local database, you can move an auction's `ends_at` into the past with SQL; the next worker tick or detail request will close it.
