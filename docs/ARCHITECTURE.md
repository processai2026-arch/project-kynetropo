# Architecture

## API (`api/`)

`api/index.php` sets CORS and error handling, checks the JWT secret, loads `config/` and `core/`, registers an autoloader, then loads every file in `api/routes/` in name order and dispatches.

- **Autoloading.** Helpers, middleware, services, models and controllers load on first use. Each file holds one class named after the file, for example `controllers/AdminOpsClientController.php` holds `AdminOpsClientController`. Controllers live directly in `controllers/`, with no subfolders.
- **Routes.** Each `api/routes/NN_<module>.php` registers one module's routes on `$router`. The router is **first-match-wins**, so file order is registration order: `/x/search` must be registered before `/x/{id}`, in the same file or an earlier one. To add routes, edit the module's file; for a new module, add the next free number.

| File | Routes |
|---|---|
| `00_platform_billing.php` | Signup |
| `01_auth.php` | Login, refresh, sign-out, current user |
| `02_storefront.php` | Change password (`PUT /users/{id}/password`) via `UserController` |
| `10_admin_users_customers.php` | Admin users, customer health and merge |
| `22_notifications_reports_quotes.php` | Notifications, reports |
| `30_settings_data_insights.php` | Settings |
| `60_chat.php` | Chat widget |
| `61_krish_portals.php` | Krish customers (`/admin/customers`) and employees (`/admin/employees`) used by User Management |
| `70_ops.php` | Ops: dashboard, clients, projects, bugs, meetings, finance, AMC, pitches, hiring, employees |
| `71_sales.php` | Sales module, Sales AI assistant, push notifications, ops reports |
| `72_search.php` | Global search |
| `73_sales_ai_actions.php` | CRM and invoice routes that only the Sales AI assistant calls (see `api/ai/sales-endpoint-catalog.json`) |
| `74_website_enquiries.php` | Public website enquiry form and Cal.com webhook (`/public/enquiries`), and the sales Enquiries screen (`/admin/sales/enquiries`) |

Controllers handle HTTP and delegate multi-record writes to services such as `OpsPayment`, `OpsAmc` and `OpsRecordRemoval`. Payment create, update and delete lock the project and commit the ledger, project totals and activity together. The Finance endpoints share the payment serializer for reads and writes.

- **Runtime folders.** `api/uploads/`, `api/storage/` and `api/backups/` are written by the API. Stored file paths in the database are relative to `api/` (for example `uploads/meetings/2026/09/x.pdf`), so these folders must stay where they are.
- **Configuration.** `api/config/*.php` read `.env` from the project root, which is the folder that contains `api/`.
- **Local dev.** `api/router.php` sends `/api/*` to `index.php` under `php -S` (`npm run api:serve`). It is never deployed.

## Database (`database/`)

`php database/migrate.php` applies pending `NNN_*.sql` files and records successful files in `schema_migrations`. A failed file is reported by name and results in a nonzero exit. See [Fresh database baseline](DEPLOYMENT.md#fresh-database-baseline) for the prerequisite schemas.

1. `001`–`099`: base and reconciliation tables.
2. The tenant pass: adds `tenant_id` to every business table that lacks it, widens the `document_sequences` primary key, and re-scopes natural unique keys to `(tenant_id, col)`.
3. `100`+: feature schemas that extend those tables.

Add schema changes in the next numbered migration. Make it idempotent where MySQL allows.

`database/legacy/` holds scripts that were run by hand, including setup snapshots and a credential reset. The runner never reads them, and releases never ship them.

## Web app (`src/`)

- `src/routes/<module>.tsx` declares lazy pages and optional Sales scope. `src/routes/index.ts` collects these definitions for `App.tsx`. The app also serves `/login` and the unmatched-route page.
- `src/pages/` has `admin`, `crm`, `dashboard`, `delivery`, `finance`, `growth`, `reports`, `sales` and `team`. Keep business-specific pieces beside their pages or in a matching module directory under `src/components/`.
- `src/lib/api/` contains the API clients, which use `client.ts` for authentication, the GET cache and HTTP errors. Use `apiShape.ts` to normalize documented response shapes at the TypeScript boundary. For payments, the boundary accepts numbers and legacy DECIMAL strings for the amount. Mock responses are gated by `VITE_USE_MOCK_API=true`.
- `src/routes/routes.test.ts` checks route uniqueness, the page registry and Sales colleague scope.

### Apps in the frontend

The operations workspace and desktop Sales use `src/styles/enterprise.css`, activated by `html[data-ui="enterprise"]` through `src/lib/uiSkin.ts`. On phone widths, `/sales` and its children use `SalesLayout` and phone components, including the shared Sales finance screens. The phone `/login` route also uses the phone skin.

### Shared UI

| Work | Components |
|---|---|
| Register | `RecordListPage`, `PageHeader` and `ListShell` with `useClientList`. Pass server-side filters to the existing API. Search and paginate the returned rows. Supply sort values that match the visible labels, amounts and dates. |
| Custom table | `ListCard` for the heading, filters, scroll area and pager. The page owns custom rows, grouped totals and cell rendering. |
| Detail | `RecordDetailPage` and `RecordProfileHeader` with breadcrumbs, record identity, facts and actions. Use `Panel` for content cards. Its flush option brings tables and lists to the card edges. |
| Form | `RecordFormPage` and `FormSectionCard` for full forms. Use `Field` for labels and validation, and `SavingButton` for save. Short edits can use the same field and save conventions in dialogs. |
| Pickers | `NativeSelect` or `RecordCombobox` for choices, `NativeSelect variant="chips"` for short single-choice fields, and `ComboboxWithAdd` for related records. Open the full shared form and select the ID returned by the API. |
| Empty lists | Use `EmptyState` for an empty register, no filter matches with **Clear filters**, and a failed request with **Retry**. Add a create action where the register supports creation. |

Shared layouts and workflow components live in `src/components/shared/`. Primitives live in `src/components/ui/`. Use the `@/` import alias. Desktop page headers provide back, primary and secondary action slots. Keep Export and other list-level actions in the overflow menu beside the main action. Keep phone layouts and their action branches intact when extending shared components.
