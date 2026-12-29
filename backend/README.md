# Lakshya Live Phase 1

The isolated branch starts from website commit `4047f3f` and imports the Express/Mongoose/Socket.IO backend from `vish` commit `a5caeb87ff5bec265b4a130e743cc802cfc7f6b6`. The public React site is unchanged. The separate, same-origin portal is served at `/scorekeeper/` and is absent from public navigation. The original worktree retains its uncommitted frontend changes.

## Run locally

Use Node.js 20.19+ and a local MongoDB instance. For example, from this directory in PowerShell with `mongod` on PATH:

```powershell
npm ci
New-Item -ItemType Directory -Force node_modules/.mongo-data
mongod --bind_ip 127.0.0.1 --port 27017 --dbpath node_modules/.mongo-data
```

For a normal development database, in a second terminal:

```powershell
$env:HEAD_USERNAME = 'event-head'
$headSecret = Read-Host 'New Head password' -AsSecureString
$env:HEAD_PASSWORD = [pscredential]::new($env:HEAD_USERNAME, $headSecret).GetNetworkCredential().Password
npm run head:create
Remove-Item Env:HEAD_PASSWORD
npm start
```

Open `http://localhost:5000/scorekeeper/`. The Head creates a volunteer account, selects sports, and can generate an individual password. Share the portal link and each volunteer's credentials privately. The Head can optionally assign a particular fixture to one volunteer. An unassigned fixture is available to active scorekeepers for its sport, with revision checks preventing simultaneous edits from silently overwriting one another.

For phone access at an event, use the deployed same-origin HTTPS portal URL. Set `NODE_ENV=production`, an explicit `MONGO_URI`, and the exact HTTPS `PORTAL_ORIGIN`. `HOST` defaults to loopback. Set it to the intended interface when a reverse proxy reaches the app over a separate interface. Configure `TRUST_PROXY_HOPS` only for a known trusted proxy layout. `CLIENT_ORIGIN` accepts comma-delimited spectator origins. `SESSION_HOURS` defaults to 16 and accepts values up to 48. HTTPS uses a Secure, HttpOnly, SameSite=Strict host cookie. Mutations also require the session CSRF token and same-origin checks. HTTP development cookies are for local testing.

Production startup never creates an account or fixture. Create the sole Head explicitly and use a fresh database. The prior `vish` users, date strings, and unversioned matches have no automatic migration. Existing media and the public website do not depend on this portal.

## Schema and contracts

- **User** stores a unique username, bcrypt password hash, role, allowed sports, active flag, and session version. A partial unique index permits only one Head. Password resets and account status changes invalidate existing sessions. A session stores a digest of its cookie, CSRF token, user version, and indexed expiry. Every protected HTTP and socket command reloads the session and user. A command already admitted before revocation may finish.
- **Match** stores a UUID, sport, category, stage, participants, venue, UTC start time, optional scorer assignment, configurable rules metadata, current counters, result, clock, and revision. The six lifecycle states are scheduled, live, paused, completed, cancelled, and postponed. `clock.startedAt` and accumulated `elapsedMs` let clients render an elapsed clock without per-second writes.
- **Score event** is appended to the match document in the same atomic write as state and revision. An event records command ID, actor, revision, action, before/after state, time, and any correction reason or undo target. A match supports 2,500 events and then rejects additional events explicitly. Longer fixtures will need a separate event collection with atomic commit semantics. Fixture assignment and metadata edits increment the revision but have no separate audit event.
- **Public feeds** use `GET /api/matches?sport=&status=&day=&limit=&offset=`, `GET /api/matches/sport/:sport`, and `GET /api/matches/:id`. Socket.IO supports `join:all`, `join:sport`, and `join:match` and matching leave events. A broadcast is emitted to the union of subscribed rooms after the database acknowledges the mutation. Clients should subscribe, fetch a snapshot on each reconnect, and apply revisions monotonically. Feed events are ephemeral and process-local.
- **Portal API** uses `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `GET/POST /api/auth/users`, and `PATCH /api/auth/users/:id`. Sign-in and writes require the portal origin. Session writes also require `X-CSRF-Token`. `GET /api/matches/assigned` returns authorized fixtures. The Head uses `POST /api/matches` and revisioned `PATCH /api/matches/:id`. Authorized staff can retrieve the most recent 50 events using `GET /api/matches/:id/history`.
- **Commands** use `PATCH /api/matches/:id/counter` or the `scorer:counter` socket event with an additional `matchId`. Both use `{commandId, expectedRevision, action, data}`. Socket writes require the portal origin, session cookie and `auth.csrf` at connection, rechecked against the database on each command. A successful response includes `match`, `duplicate`, and `commandRevision`. A stale command receives `409` plus the current snapshot. A retry with the same command ID and payload receives its original command revision and the current snapshot. Commands never automatically rebase onto a newer revision.
- **Provisional rules** intentionally omit final tournament logic. Officials choose the outcome explicitly. Undo restores the previous counter snapshot when the latest event is an eligible score by the same user (or the Head). The Head can apply a numeric correction or reopen a finalized match with a reason. The two-side counter controls are provisional even when the fixture stores a larger entrant list.
- **Portal recovery** stores the active fixture and pending commands in a local outbox keyed to the signed-in user. Reloading, reopening the portal, or reconnecting retries the same command ID. A server conflict requires review before entering another score. Keep browser site data available for recovery and use HTTPS in deployment. The portal allows one pending command at a time so that offline edits cannot silently rebase across score changes.

## Synthetic festival

The synthetic server and tooling use the dedicated loopback database `lakshya_live_synthetic`. The seed creates fictional teams, entrants, venues, individual scorer accounts and assigned fixtures. Fixture creation, lifecycle, and example scoring go through HTTP. Head bootstrap is the only directly inserted account. The simulator logs in as each designated scorekeeper and uses the same command endpoint as the portal.

In a separate terminal with MongoDB already running:

```powershell
npm run synthetic:serve
```

Then run:

```powershell
$env:MATCHES = '20'
npm run synthetic:seed -- --reset
$env:MATCHES = '10'
$env:SPECTATORS = '100'
$env:ROUNDS = '5'
npm run simulate -- --burst --duplicates --disconnect
$env:MATCHES = '20'
$env:SPECTATORS = '500'
npm run simulate -- --burst --duplicates --disconnect
```

`--reset` deletes synthetic fixtures, users and sessions only in the dedicated loopback database. The synthetic Head login is `synthetic-head` / `SyntheticHeadOnly-2026`. Scorekeeper `i` uses `synthetic-scorer-i` / `SyntheticScorerOnly-i-2026`, starting at zero. These credentials are for the isolated synthetic environment.

Use `--interactive` for `start`, `pause`, `resume`, `stop`, and `reset`. `reset` finishes in-flight commands, reseeds the synthetic database, and exits. Omit `--burst` to use sport-specific delays, adjustable with `SPEED`. Set `SEED` for repeatable side selection. The simulator reports command throughput, p50/p95 delivery, expected versus observed fan-out, driver and backend CPU/RSS, and MongoDB operation and latency counters. Database counters include other activity on the same instance. One spectator disconnects and verifies a fresh snapshot when `--disconnect` is enabled.

```powershell
npm test
$env:LIVE_MONGO_TEST = '1'
npm test
```

The second command also runs the loopback HTTP, Socket.IO, and real MongoDB integration test against a generated disposable database. `TEST_MONGO_PORT` and `TEST_PORT` can override the defaults of 27017 and 5051. The suite checks parallel same-revision commands, idempotent retries, authorization and CSRF, undo, room isolation, revocation, session persistence, reconnect snapshots, and application restart recovery.

## Phase 1 validation

Three scoring unit tests and the HTTP/Socket.IO integration suite passed locally against MongoDB 8.0.40 on loopback. The load runs used one backend process, synthetic accounts and fixtures, five concurrent scoring rounds, one retry per scoring command, and one deliberate spectator disconnect with snapshot recovery.

| Matches | Spectators | New commands / duplicate retries | Observed / expected deliveries | Delivery p50 / p95 | Commands per second | Backend CPU user / system | Backend RSS | MongoDB read / write ops | MongoDB cumulative read / write latency |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 100 | 50 / 50 | 3,469 / 3,469 | 82.6 / 151.6 ms | 55.70 | 1.140 / 0.328 s | 87.3 MiB | 351 / 50 | 99.2 / 29.8 ms |
| 20 | 500 | 100 / 100 | 34,134 / 34,134 | 273.9 / 487.2 ms | 35.57 | 1.562 / 1.656 s | 111.1 MiB | 701 / 100 | 152.3 / 54.6 ms |

These are single-run local measurements from command submission through WebSocket receipt, with a mix of fixture-specific and all-match subscribers. They exclude browser rendering, campus network conditions, HTTPS proxy overhead and production infrastructure. Interactive browser validation was unavailable in this session. The public site has no integration with this backend in this phase.

A separate paced simulator run with 5 matches and 25 spectators delivered all 301 expected events at 17.2 ms p95, including duplicate retry and reconnect checks.
