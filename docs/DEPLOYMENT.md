# Deployment

project.kynetropo.com runs on Hostinger. The deployment root is the site's `public_html/`, which holds the built web app with `api/` and `database/` beside it.

The repository is **not** uploaded as it is. `npm run release` (`node scripts/build-release.mjs`) builds the web app and packages exactly what the server needs into `release/`:

| In `release/` | Comes from |
|---|---|
| `index.html`, `assets/`, icons, `sw.js`, `manifest.webmanifest`, `pdf.worker.min.mjs` | `npm run build` (`dist/`) |
| `.htaccess` | `public/.htaccess`: SPA routing, cache headers, and deny rules for `database/`, source and dotfiles |
| `api/` | `api/` without `router.php`, logs, or anything in `uploads/`, `storage/` or `backups/` |
| `database/` | `NNN_*.sql` and `migrate.php` only |
| `.env.example` | Template for the server's `.env` |
| `DEPLOY-NOTES.txt` | Step-by-step notes. Read it, but do not upload it |

The web app is built with `VITE_API_BASE_URL=/api` (same origin). To call a different host, pass `--api-base=https://…/api`. `--skip-build` packages the existing `dist/`.

The script refuses to leave a release that contains `.env`, logs, `src/`, `tests/`, `docs/`, `node_modules/`, `database/legacy/`, `api/router.php` or uploaded files. It also runs `php -l` over every PHP file it ships.

## Upgrade

1. **Back up first.** On the server over SSH:
   ```
   cd public_html
   mysqldump -u DB_USER -p'DB_PASS' DB_NAME > ~/backup_$(date +%Y%m%d_%H%M).sql
   tar -czf ~/backup_api_uploads_$(date +%Y%m%d).tar.gz api/uploads/ api/storage/ api/backups/
   ```
   Also download `.env` locally.

2. **Upload the release.** Use hPanel File Manager, `scp` or a tarball.
   - Upload everything **except** `index.html` first, then `index.html` **last** so the app is never half-deployed.
   - Never delete `public_html/`, `.env` or `api/uploads/`.
   - Extracting a tarball on the server: run `umask 022` first and use `tar -xzf release.tgz --no-same-permissions --no-same-owner -C public_html`.

3. **Check permissions.** Both commands must print nothing:
   ```
   find public_html -type d -perm 0700
   find public_html -type f -perm 0600 ! -name .env
   ```
   Fix only what they list (`chmod 755` folders, `chmod 644` files). On 2026-09-25 a deploy extracted under `umask 077` left files readable only by their owner, and every URL returned 403/404 until this was fixed.

4. **Apply only the new migrations.** Over SSH, one file at a time, for each `NNN_*.sql` that is new in this release:
   ```
   mysql DB_NAME < public_html/database/NNN_name.sql
   ```
   Keep using the manual upgrade procedure on production. The runner records its own successful executions in `schema_migrations`. A database upgraded by hand may have older files that are absent from that history.

5. **Smoke test.** Over SSH:
   ```
   cd public_html && php scripts/smoke.php https://project.kynetropo.com/api
   ```
   It mints a 2-minute admin token, GETs every list endpoint, checks that bad tokens and a wrong current password are refused, prints any `api/error_log` lines from the run, and exits non-zero on failure. Fix or roll back before calling the deploy done.

   Then remove the files this release deleted from the repository (a dry run first, then with `--delete`):
   ```
   cd public_html && bash scripts/server-cleanup.sh
   ```

6. **Verify manually.** Sign in and open a page from each module. Check the browser console and `api/error_log` for new errors.

7. **Cloudflare cache.** If any page returns 404 after a correct deploy, purge the Cloudflare cache for that URL (Dashboard → Caching → Purge Cache → Custom Purge).

## Fresh database baseline

For the isolated HTTP contract, `npm run qa:db` loads a self-contained fixture schema and verifies that the second migration run applies nothing. [Local QA guide](qa/README.md)

Use a dedicated empty development or QA database. The numbered migrations extend the legacy schema, so load the baseline before running them.

1. Load `database/legacy/auth_tables.sql` for the current `users`, refresh token, and access revocation schemas.
2. Load the legacy Ops DDL from `database/legacy/create_ops_*.sql`. Load `create_ops_document_checklist.sql` before `create_ops_checklist_files.sql`, `create_ops_meetings.sql` before `create_ops_meeting_followups.sql`, `create_ops_projects.sql` before `create_ops_project_notes.sql`, and `create_ops_sop.sql` before `create_ops_sop_files.sql`. Apply `add_ops_project_due_dates.sql` once if those project columns are absent. For a schema-only baseline, omit the seed inserts from the SOP and process scripts. The old `KYNETROPO_OPS_COMPLETE_SETUP.sql` snapshot contains sample records and has a different auth schema.
3. Supply the original shared app base schema before running the full numbered set. Use a schema-only export from a known-good instance of that base. The checked-in legacy files cover some prerequisites such as `products`, `orders`, and `employees`, but omit core shared tables such as `invoices`, `invoice_items`, `quotes`, `queries`, and `chat_messages`. Migration 005 also expects the older `settings.description` column. `FULL_SETUP.sql` defines the scan-invoice module and cannot fill those gaps.
4. Point `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASS` at the disposable database and run `php database/migrate.php --env-only`. The runner bootstraps migration history, applies pending files below 100, runs the tenant pass, then applies pending files from 100 onward. It records a file only after its statements succeed. A failed file is reported by name and causes a nonzero exit. Check for partial schema changes before retrying a failed file, since MySQL can commit DDL before a later statement fails.

## Rollback

Re-upload the previous release. If the new migrations changed tables that the old code cannot use, also restore the database export from step 1.

## Server files that are not in the repository

- `public_html/.env` holds the database credentials, JWT secret and API keys (see `.env.example`).
- `fast25sms.txt` sits in the folder above `api/` (`public_html/`) and holds the SMS API key read by `AuthController`.
- Cron jobs call `public_html/api/cron/*.php`. Those paths did not change.
