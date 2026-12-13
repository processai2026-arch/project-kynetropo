# Kynetropo Ops

Kynetropo Ops runs clients, projects, bugs, meetings, finance and AMC, pitches, hiring, reports and Sales. The PHP API is served with the frontend at project.kynetropo.com.

## Layout

- `src/` is the React 18, TypeScript, Vite, Tailwind and shadcn frontend. Module screens are in `pages/`, the lazy route registry is in `routes/`, and sidebar entries are in `lib/navigation.ts`.
- `src/components/shared/` owns record layouts and reusable workflows. `src/components/ui/` owns primitives. Put business-specific components with their module and keep `@/` imports.
- `src/lib/api/` owns endpoint calls and response normalization. `client.ts` handles authentication, HTTP errors and the GET cache. Mock fixtures run only when `VITE_USE_MOCK_API=true`.
- `api/index.php` boots the plain PHP 8 API. Numbered files in `api/routes/` register routes in order. Keep controllers, core, middleware, models and services in their existing directories.
- `database/` holds numbered migrations, the migration runner and legacy schema prerequisites. `scripts/` holds release packaging, the PHP class check and the API status smoke. See [Architecture](docs/ARCHITECTURE.md).

## Apps in the frontend

The Ops workspace and desktop Sales use the enterprise skin in `src/styles/enterprise.css`, enabled by `html[data-ui="enterprise"]`. Phone use of `/sales` and its child routes goes through the Sales phone layouts and components. The phone `/login` route shares that skin. Preserve their layout and interaction when editing shared pages, including Expenses, Profit & Loss and Money Tracker.

## Conventions

- Register static API routes before a competing parameterized route. Keep transactions and multi-record writes in services such as `OpsPayment`, `OpsAmc` and `OpsRecordRemoval`. Serialize the same record consistently across reads and writes.
- Add schema changes in the next numbered migration. Use idempotent SQL where MySQL supports it.
- Send record IDs from forms. Validate required fields, keep drafts open on save failure and show success after the API confirms the write. Keep real totals and records tied to successful responses.
- Lists use `RecordListPage`, `PageHeader`, `ListShell` and `useClientList`. Custom tables use `ListCard`. Keep server filters, sort by the shown values and put Export and secondary actions in the menu beside the primary button. Use `EmptyState` for empty, filtered and failed loads.
- Details use `RecordDetailPage` and `RecordProfileHeader`. For detail cards, use `Panel` with optional title, icon and flush body.
- Full create and edit forms use `RecordFormPage` and `FormSectionCard`. Keep short forms in dialogs with `Field`, inline validation and `SavingButton`.
- Use `NativeSelect` or `RecordCombobox` for desktop pickers and `NativeSelect variant="chips"` for short fixed choices. An Add new action uses `ComboboxWithAdd` to open the record's shared full form and select the returned ID.

## Running locally

1. Install Node 20+ and PHP 8.1+ with `pdo_mysql`, `mbstring` and `openssl`.
2. Use `npm run qa:db` with a disposable MySQL or MariaDB database whose name ends in `_qa_test`. See the [QA guide](docs/qa/README.md) for the process environment and migration replay.
3. Run `npm install` and start `npm run api:serve` in QA mode. Set `VITE_API_BASE_URL=http://127.0.0.1:8020/api` for `npm run dev`. The frontend runs on port 5173.

## Checks

Run `npm run qa:all` with the local QA API running to check TypeScript, ESLint, Vitest, PHP syntax, API class resolution and the HTTP contract. Use `npm run qa:contract` to repeat the HTTP checks. The runner writes its observations to `docs/qa/evidence/CONTRACT_EXECUTION.json`. The deployed status smoke is `php scripts/smoke.php` and includes the public health endpoint. Use `npm run build` to verify the production bundle. [QA guide](docs/qa/README.md)

## Deploying

Follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
