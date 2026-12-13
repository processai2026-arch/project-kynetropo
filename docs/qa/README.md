# Local API QA

Run the contract against PHP’s built-in server and a disposable local MySQL or MariaDB database. PHP 8.1+ needs `pdo_mysql`, `curl`, `mbstring` and `openssl`. Install the frontend packages before running the combined gate.

## Set up the database and API

Both terminals use the same `QA_DB_*` values. The defaults are loopback `127.0.0.1`, port `3306`, database `kynetropo_qa_test`, user `root` and an empty password. Set `QA_DB_HOST`, `QA_DB_PORT`, `QA_DB_NAME`, `QA_DB_USER` and `QA_DB_PASS` for your local instance as needed. Use a dedicated database that you are prepared to reset. The setup script drops and recreates it and requires a loopback host and a name ending in `_qa_test`.

In PowerShell, set the API process environment and leave the server running:

```powershell
$env:KYNETROPO_QA = '1'
$env:QA_JWT_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
npm run api:serve
```

In another terminal, with the same `QA_DB_*` values:

```sh
npm run qa:db
php scripts/qa/contract.php --base http://127.0.0.1:8020/api
# Equivalent with the default URL:
npm run qa:contract
# Complete local gate with the API already running:
npm run qa:all
```

QA setup and the opt-in local API use process environment variables exclusively for database configuration. The API enables shared-database tenancy with two synthetic tenants, local fixture accounts and a separate signing secret. The runner verifies QA mode with a database-free `OPTIONS` request, then checks the database identity through `/health` before signing in or writing records. For a fresh repeat, rerun `npm run qa:db` before the contract.

## Checks and evidence

| Check | What it verifies |
| --- | --- |
| `npm run qa:db` | Loads legacy auth and Ops DDL without its sample data, then applies all numbered migrations through `database/migrate.php --env-only`. A second run must exit 0 with zero applications and unchanged migration history. `scripts/qa/baseline.sql` supplies QA prerequisites for historical modules whose original DDL is absent from the repo. |
| Health | An unauthenticated `GET /api/health` returns HTTP 200 when the shared DB answers `SELECT 1`, and HTTP 503 with `db: down` when it is unavailable. Both responses contain `status`, `db`, `time` and `version`. |
| Auth and scope | Checks login, refresh rotation, rejection of the old refresh token and revocation of both tokens on logout. Verifies Sales access to `/admin/sales/me`, denial on restricted admin routes and isolation of CRM lists, reads and writes between two tenants even with a conflicting tenant header. |
| CRM and payments | Creates, reads and updates clients and projects, then records two payments back to back. Compares exact amounts, project paid totals and balances against the HTTP ledgers and stored rows after create, edit and each reversal. Checks that payment activity matches the writes and that money fields are JSON numbers. |
| Screenshots and expenses | Checks PNG upload, byte-for-byte download and deletion from the database and disk. Checks expense create, edit and delete against both HTTP and persisted data. |
| `npm run qa:all` | Runs TypeScript, ESLint, Vitest, PHP syntax, API class resolution and the HTTP contract. Vitest covers API errors and caching, browser session refresh and logout, and financial load failure and retry states. |
| `php scripts/smoke.php` | Quick status check for a deployed API, including unauthenticated health. Use the local contract for any test that writes QA records. |

The contract exits nonzero on a failed case and writes its latest pass/fail table, HTTP statuses and reconciliation observations to [CONTRACT_EXECUTION.json](evidence/CONTRACT_EXECUTION.json). Evidence excludes request and response bodies, credentials and tokens. Payment requests run consecutively on the built-in PHP server. This covers back-to-back writes. Measuring concurrent transactions requires a multi-worker server.

## Phone browser smoke

With the QA API running, start the frontend with `VITE_API_BASE_URL=http://127.0.0.1:8020/api` and `VITE_USE_MOCK_API=false` in its process environment. Open `/login` in a narrow mobile viewport. The fixture accounts use a setup-generated password. To copy it directly to the clipboard on Windows, run this with the same `QA_DB_*` values:

```powershell
@'
<?php
require 'scripts/qa/support.php';
$db = qaConnect(qaDatabaseConfig());
echo qaFixturePassword(qaFixtureValue($db, 'instance_nonce'));
'@ | php | Set-Clipboard
```

1. Sign in as `sales@qa.example.test` and confirm the Sales phone home opens.
2. Open Leads, select a lead, and return to the list. A contract run creates a synthetic converted lead for this check.
3. Open Expenses, add a small synthetic expense, edit its amount and reload to verify the saved value. Sign out and confirm the sign-in screen returns.
