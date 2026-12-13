# Kynetropo Ops

The operations app at project.kynetropo.com: clients and projects, bugs and meetings, finance and AMC, pitches, hiring, reports, and the sales module (leads → calls → follow-ups → meetings → customers, with tasks and challenges).

- **Web:** React 18, TypeScript, Vite, Tailwind, shadcn/ui.
- **API:** a plain PHP 8 JSON API with JWT.
- **Database:** MySQL / MariaDB.

## Layout

| Folder | What is in it |
|---|---|
| `api/` | PHP API. `index.php` boots it; each module's routes are in `api/routes/NN_<module>.php` |
| `database/` | `NNN_*.sql` migrations and `migrate.php`. `legacy/` holds scripts that were run by hand |
| `src/` | One web app. Module pages in `src/pages/`, route registry in `src/routes/`, API clients in `src/lib/api/` |
| `src/components/` | Record layouts and workflows in `shared/`, primitives in `ui/`, feature components in module folders |
| `public/` | Static files copied into every build (`.htaccess`, icons, manifest, service worker) |
| `scripts/` | Release packaging, API status smoke and PHP class resolution |
| `docs/` | Architecture, deployment and project notes |

## Run locally

Use Node 20+ and PHP 8.1+ with `pdo_mysql`, `mbstring` and `openssl`. In a dedicated local checkout, use `.env.example` as a guide to configure the PHP API for a disposable MySQL or MariaDB database, such as `kynetropo_qa_test`. Load the prerequisite schema before running migrations. [Local database baseline](docs/DEPLOYMENT.md#fresh-database-baseline)

```bash
npm install
php database/migrate.php --env-only  # export the local DB_* settings first
npm run api:serve                   # http://127.0.0.1:8020/api
npm run dev                         # http://localhost:5173
```

Set `VITE_API_BASE_URL=http://127.0.0.1:8020/api` for the Vite process. The API reads its own local checkout's configuration separately.

## Shared UI

Use `RecordListPage` with `ListShell` and `useClientList` for a register, or `ListCard` for a custom table. Pair `RecordDetailPage` with `RecordProfileHeader` and use `RecordFormPage` with `FormSectionCard` for full-page forms. Reuse `Field` and `SavingButton` in short dialogs. Use `NativeSelect` for pickers, its chips variant for short fixed choices, and `ComboboxWithAdd` to open the related record's shared form. Use `EmptyState` in desktop lists for empty results, filtered results and load errors. [Architecture](docs/ARCHITECTURE.md#shared-ui)

## Checks

```bash
npm run typecheck
npm test
npm run lint
npm run build
php scripts/verify-classes.php
php -l api/path/to/changed-file.php  # repeat for every changed PHP file
```

## Deploy

`npm run release` builds the web app and packages `release/`, whose contents are uploaded into Hostinger's `public_html/`. Then apply that release's new migrations and run `php scripts/smoke.php` there. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documentation

| Document | Purpose |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the API, routes, database and web app are put together |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Releasing to Hostinger, migrations, rollback |
| [docs/Kynetropo_Sales_App_Final_Implementation.md](docs/Kynetropo_Sales_App_Final_Implementation.md) | Sales module specification |
