# Real festival operations

The live platform runs from the `live` branch in `D:\Lakshya-5.0-website\.live-sports-worktree`. The original checkout remains on `main`. The Antigravity design commits are intact through `93dfcbf`. The live worktree also carries the original checkout's exact uncommitted About-page edit. The only new portal control is the signed-in password change form, which uses the existing portal styling.

## Local access

| Interface | Address |
| --- | --- |
| Main website | http://127.0.0.1:5063/ |
| Public live sports | http://127.0.0.1:5063/live |
| Head dashboard | http://127.0.0.1:5063/festival-admin/ |
| Scorekeeper portal | http://127.0.0.1:5063/scorekeeper/ |

The initial Head signs in as `Hemal` with the password supplied for setup. Usernames are case-insensitive. After signing in, use **Change password** in the portal header. It requires the current password, saves the replacement using bcrypt, invalidates all previous sessions for the account, and signs you out. The bootstrap password is stored only as a bcrypt hash in MongoDB. The real instance contains one account and no sample institutions, fixtures, standings, or scorekeeper accounts. All 12 sport definitions are available. Create festival dates, venues and categories in **Settings**, then use **Institutions**, **Roster**, **Fixtures**, and **Scorekeepers**.

## Restart and update

The machine-local `backend/.env` is ignored by Git. It contains only these local connection settings:

```dotenv
FESTIVAL_MODE=real
PORT=5063
HOST=127.0.0.1
PORTAL_ORIGIN=http://127.0.0.1:5063
MONGO_URI=mongodb://127.0.0.1:27029/lakshya_live_real
```

Run these commands only when the corresponding process is stopped. Start MongoDB in PowerShell and leave it running:

```powershell
cd D:\Lakshya-5.0-website\.live-sports-worktree\backend
& ./.local/tools/mongod.exe --bind_ip 127.0.0.1 --port 27029 --dbpath (Resolve-Path .local/mongo-real).Path --logpath (Join-Path (Resolve-Path .local).Path mongo-real.log) --logappend
```

Start the app in a second terminal:

```powershell
cd D:\Lakshya-5.0-website\.live-sports-worktree\backend
npm start
```

For a dependency or code update, stop the app, run `npm ci` in both `frontend` and `backend`, run `npm run build` in `frontend`, then restart the app. Successful `npm start` ensures indexes exist and opens connections. It does not seed or reset data. Files under `backend/.local/mongo-real` and the ignored `.env` are outside dependency and frontend build outputs. Keep the same database path and URI across updates. The initial Head creation script is for a fresh real user collection only. Do not rerun it for normal startup.

## Database and backups

The real database is `lakshya_live_real` on a dedicated local MongoDB instance. Data is in `D:\Lakshya-5.0-website\.live-sports-worktree\backend\.local\mongo-real`. The previous synthetic instance used port 27028 and remains stopped. Its original files were retained. The cutover produced these verified archives under `backend/.local/backups`:

- `synthetic-before-cutover.tar.gz` contains the previous synthetic instance's stopped data directory.
- `real-after-head-bootstrap.tar.gz` contains the initial real instance's stopped data directory, with the single Head and no operational records.
- `before-live-consolidation.bundle` contains the complete pre-cutover Git history and references. `original-local-branches.txt` records each former local tip.

Keep database backups in restricted, encrypted storage. They contain account hashes and will eventually contain operational records. Take fresh backups as the festival is set up, and keep copies outside the development machine.

### Windows cold backup and restore drill

1. Stop Express to quiesce application writes, then shut down MongoDB cleanly. If it is running in its PowerShell terminal, use Ctrl+C and wait for shutdown to finish. Confirm that nothing is listening on port 27029 before copying the database files.
2. From `backend`, write a timestamped archive and record its checksum.

   ```powershell
   $backup = ".local/backups/real-$(Get-Date -Format 'yyyyMMdd-HHmmss').tar.gz"
   tar -czf $backup -C .local mongo-real
   if ($LASTEXITCODE -ne 0) { throw 'Backup failed' }
   tar -tzf $backup
   Get-FileHash -Algorithm SHA256 -LiteralPath $backup
   ```

3. Restart MongoDB and Express with the normal commands above. To test restoration, verify the recorded checksum, and extract into an unused directory on a trusted machine with a compatible MongoDB version.

   ```powershell
   $archive = '.local/backups/real-after-head-bootstrap.tar.gz'
   $restore = '.local/restore-check'
   if (Test-Path -LiteralPath $restore) { throw 'Choose a new restore directory' }
   New-Item -ItemType Directory -Path $restore | Out-Null
   tar -xzf $archive -C $restore
   & ./.local/tools/mongod.exe --bind_ip 127.0.0.1 --port 27030 --dbpath (Resolve-Path "$restore/mongo-real").Path
   ```

4. Check the restored collections and counts on port 27030. Verify sign-in and recent records with an isolated app instance before deciding whether to switch to the restored data. Keep the current data directory available until the restore is accepted.

### Ubuntu migration

Use MongoDB Database Tools for a portable logical backup. For this standalone source, pause application writes while dumping. On Windows, install the tools and run the first command against port 27029. Copy the archive securely to an empty authenticated destination on Ubuntu, then restore just the real festival namespaces. Supply database credentials using the tools' supported prompt or protected configuration file. [mongodump reference](https://www.mongodb.com/docs/database-tools/mongodump/) · [mongorestore reference](https://www.mongodb.com/docs/database-tools/mongorestore/)

```text
mongodump --host 127.0.0.1 --port 27029 --db lakshya_live_real --gzip --archive=lakshya-live-real.archive.gz
mongorestore --gzip --archive=lakshya-live-real.archive.gz --nsInclude='lakshya_live_real.*'
```

Build `frontend/dist` on Ubuntu, run Express under a service manager, configure a private MongoDB listener and a least-privilege application user, and set `NODE_ENV=production`, `FESTIVAL_MODE=real`, the authenticated `MONGO_URI` for `lakshya_live_real`, and the canonical HTTPS `PORTAL_ORIGIN`. Forward Socket.IO WebSocket traffic and set `TRUST_PROXY_HOPS` only for the actual trusted proxy topology. Issue fresh HTTPS sessions, verify the restored Head and data counts, confirm backups and recovery, and perform a browser acceptance check before opening public traffic.

## Separate testing

Do not use the real MongoDB URI or port for synthetic seed/reset operations. The real and synthetic modes have separate configuration guards. The real app does not mount simulator or synthetic metrics routes. Development seed tools require the exact loopback `lakshya_live_synthetic` database and a running app that reports synthetic mode.

Use an independent MongoDB data directory and port for tests. For example, the previous isolated test instance used port 27028. Run the integration suite against it with:

```powershell
$env:LIVE_MONGO_TEST = '1'
$env:TEST_MONGO_PORT = '27028'
npm test
```

The suite creates and removes a randomly named integration database. To reproduce the demo later, use a separate web origin and the synthetic launcher in the [Phase 3 guide](PHASE3.md). For example, set `TEST_PORTAL_ORIGIN=http://127.0.0.1:5064` and `TEST_MONGO_URI=mongodb://127.0.0.1:27028/lakshya_live_synthetic` in both synthetic terminals.

## Branch recovery

Only `main` and `live` remain as active local branches. Former branch tips are still reachable via `refs/archive/branches/<name>`, and are in the verified bundle. To recover one locally, run `git branch <name> refs/archive/branches/<name>`. To recover from a copied bundle, inspect it with `git bundle list-heads` and fetch the selected branch into a recovery checkout. Remote branches were not changed.

## Cutover verification

The original frontend About file and the copy on `live` have identical SHA-256 hashes. The production frontend build and both live frontend tests passed. All 19 backend unit tests and the real MongoDB integration suite passed against the disposable test database, covering fixture and scorer management, imports, scoring, result approvals, standings and authorization. The added password-rotation checks verified CSRF and origin enforcement, old-session revocation, rejection of the old password, and successful sign-in with the replacement.

The real instance was restarted and the Head verified by sign-in, logout and protected endpoint checks. The Head was the only account and all operational collections were empty. The backup was independently restored on loopback port 27030 and checked for the correct Head and empty fixture collection. Synthetic reset rejected the real URI before writing. HTTP smoke tests checked the public routes, both portals and all 12 rule endpoints. The browser access host was unavailable, so rendered empty-state appearance and interactive dashboard checks remain for local browser acceptance.
