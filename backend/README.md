# Lakshya Live Phase 2

Phase 2 builds on commit `eee0bf1` in the isolated `live-sports` worktree. The public React website remains on its existing design. This backend serves the protected staff portal at `/scorekeeper/` and a functional, read-only validation view at `/festival-preview/`.

## Local demonstration

Use Node.js 20.19+ and MongoDB. In the backend directory, install dependencies and start a loopback MongoDB instance. With `mongod` available on PATH:

```powershell
npm ci
New-Item -ItemType Directory -Force node_modules/.mongo-data
mongod --bind_ip 127.0.0.1 --port 27017 --dbpath node_modules/.mongo-data
```

In another terminal, start the dedicated synthetic server:

```powershell
npm run synthetic:serve
```

Seed demo data and run the simulator in a third terminal:

```powershell
$env:MATCHES = '28'
npm run synthetic:seed -- --reset
$env:MATCHES = '12'
$env:SPECTATORS = '25'
$env:ROUNDS = '5'
$env:SPEED = '8'
npm run simulate -- --disconnect --duplicates
```

Open `http://localhost:5000/festival-preview/` as a spectator. At `http://localhost:5000/scorekeeper/`, the synthetic Head signs in as `synthetic-head` with `SyntheticHeadOnly-2026`. Scorer `i` signs in as `synthetic-scorer-i` with `SyntheticScorerOnly-i-2026`, starting at zero. These are disposable loopback credentials. The seed covers all 12 sports, repeat courts and tables, fictional institution rosters, upcoming and in-progress fixtures, submitted and official results, and approved championship placements.

The simulator uses sport-dependent paced updates unless `--burst` is supplied. `--interactive` accepts start, pause, resume, stop and reset. Reset reseeds the strictly isolated `lakshya_live_synthetic` database and exits. `--duplicates` repeats the exact command IDs. `--disconnect` interrupts one spectator connection and reconciles it against REST. Use `SEED` for reproducible scoring-side selection, `MATCHES` for fixture count, `SPECTATORS` for viewer count, and `ROUNDS` for the number of burst batches or paced windows.

For ordinary development, set `HEAD_USERNAME` and `HEAD_PASSWORD` and run `npm run head:create` then `npm start`. Use a separately configured development MongoDB database. For deployed phone access, configure `NODE_ENV=production`, an explicit `MONGO_URI` and HTTPS `PORTAL_ORIGIN`. Authentication uses server-side sessions, an HttpOnly SameSite=Strict cookie (Secure on HTTPS), CSRF checks and fresh permission checks. The app never automatically seeds production. If a trusted reverse proxy is used, set `TRUST_PROXY_HOPS` to its actual hop count.

## Scoring engines and fixture rules

| Sport | Scorer workflow | Public state and configuration |
| --- | --- | --- |
| Basketball | +1, +2 or +3 per side, confirm period end, operate optional clock | Totals, quarter and overtime breakdown, detected winner. Configure regulation period count/duration, overtime block length/duration and clock mode. |
| Football | Goal, confirm half or extra period, stoppage time, shootout goal/miss | Regulation and extra goals, interval, per-period scores and separate shootout. Configure periods/durations, draw or extra-time/shootout policy, opening shootout order through the API, kick limit and clock mode. |
| Hockey | Goal, confirm quarter, operate clock, enter shootout kicks | Quarter scores, regulation and shootout totals, winner. Periods, durations, tie policy and starting shootout size are configurable. |
| Water Polo | Goal, confirm period, operate clock, enter shootout kicks | Period scores, separate shootout and result. Periods, durations, tie policy and starting shootout size are configurable. |
| Volleyball | Rally point, confirm set, start next set | Current and previous sets, sets won, set/match point, detected winner. Best-of, regular and deciding targets, margin and optional cap. |
| Badminton | Rally point, confirm game, start next game | Current and previous games, games won, game/match point. Best-of, regular and deciding targets, margin, cap and fixture category. |
| Table Tennis | Point, confirm game, start next game | Extended deuce, previous game scores and game/match point. Best-of-three/five/seven supported, with configurable target, margin and deciding-game rules. |
| Tennis | Point won and game/tiebreak confirmation | Love/15/30/40, deuce/advantage, sets and games, previous sets and tiebreak scores. Best-of, games per set, no-ad, regular tiebreak trigger/target and deciding-set mode/target. |
| Squash | Point, confirm game, start next game | Current and prior games, win-by-two and match point. Best-of and game targets/margin are configurable. |
| Cricket | One-tap normal deliveries, wicket and basic extras, secondary form for unusual deliveries, confirm innings | Batting side, structured runs/wickets/balls, recent deliveries, overs and extras, chase target and required rate, result and margin. Overs, wickets/team size, wide/no-ball base penalties and super-over policy. Head can revise the chase target and overs with a reason. |
| Athletics | Start event, enter marks/statuses, submit result, Head may override ranks | Roster, time/distance/height/position, DNS/DNF/DSQ, rankings, medals and qualification. Configure event, measure, units, category, stage, tie policy, medals and qualifying count. |
| Aquatics | Enter official time or position and finish status, submit for approval | Shared entrant rankings and medals. Configure event/stroke label, distance, category, heat/final, ties and qualification. Water Polo has its own head-to-head engine. |

Fixtures reference registered institution members. A team, relay or doubles pair is a single registered side and can be named accordingly. A category label distinguishes singles/doubles or men/women. The settings UI accepts JSON. Use `GET /api/matches/rules/:sport` to see the validated starting rules. Those defaults are for demonstration and must be reviewed before an actual tournament. A fixture stores a rule snapshot. Changes use a Head command with a recorded reason. Once scoring has begun only clock options can change through the generic rules command. Interrupted Cricket chases have a separate audited target command.

The clock state contains the mode, duration, elapsed time, and UTC start timestamp. Clients combine those with `serverTime` to render elapsed or remaining time locally. Scorekeepers start and stop the informational clock separately from the match. Clock expiry never submits a result.

## Institutions, official results and championship

- An `Institution` document has a stable ID, unique name and abbreviation, optional HTTPS logo, and registered members with sport and kind. Fixtures store both reference IDs and display snapshots of their participants. Public fixture queries can filter by institution ID.
- The scorekeeper submits a detected result after confirmation. The Head can approve it, mark it disputed, reopen the fixture, or record a referee override with a reason. Head submission of an exceptional referee result is also audited. Only an official result contributes to standings. Disputing or reopening clears active awards.
- `ChampionshipRules` versions are created once. An allocation selects a source type (`fixture`, `event`, or `placement`) and can narrow it by sport, category or source ID. The most specific allocation wins. Options include rank points, explicit fixture draw points, medal points, and a weight. Equal-specificity matches are rejected. Medal standings count approved podiums independently of point allocations. Fixtures earn points only when their rule version explicitly makes those results eligible. The `synthetic` flag keeps demo allocations out of non-synthetic servers.
- The current award list and its audit record are committed atomically with each authoritative match or competition change. The ledger keeps prior and replacement awards with revision, version, reason and actor. Standings sum only the active list from each source. A duplicate command cannot create a second award. Corrections replace or clear the list and broadcast an invalidation.
- A competition stores Head-approved tournament placements without generating a bracket. Standings return per-institution sport breakdowns and medal totals. Select an immutable tiebreak configuration with `?tieRules=<ruleVersionId>`. The default leaderboard shares rank for equal points. The medal table orders gold, silver, and then bronze.

## Contracts

- Staff authentication and account management are under `/api/auth`. Authorized fixtures use `GET /api/matches/assigned`. The Head uses authenticated `POST /api/matches` with registered entrants, and revisioned `PATCH /api/matches/:id` for assignment and metadata.
- Public feeds use `GET /api/matches` with optional `sport`, `status`, `day`, `institutionId`, `limit`, and `offset`, plus `/api/matches/:id` and `/api/matches/sport/:sport`. Snapshots include `revision`, `serverTime`, `resultStatus`, `clock`, and sport-specific `sportState`. Socket clients join `all`, `sport`, or `match` rooms and receive full committed snapshots. Reconcile after reconnect and ignore older revisions.
- Commands use `PATCH /api/matches/:id/counter` or `scorer:counter` with an additional `matchId`. The request includes `commandId`, `expectedRevision`, `action`, and `data`. Stale writes conflict with the current snapshot. Retries reuse the same ID and payload. Immediate undo applies to the latest eligible action. The Head can amend a prior event and replay compatible actions under its saved rules. Audited official-result override covers sequences that cannot be replayed consistently.
- Public championship routes are `GET /api/institutions`, `GET /api/competitions`, `GET /api/championship` (optionally filtered by `institutionId` or `sport`), and `GET /api/championship/medals`. Socket `join:championship` subscribes to `championship:updated`, after which clients fetch the current standings. Public snapshots omit staff IDs, ledger entries and session data.
- Head setup routes include `POST /api/institutions`, `POST /api/institutions/:id/members`, `POST /api/championship/rules`, `POST /api/competitions` and `PUT /api/competitions/:id/placements`. Placement updates require a command ID, expected revision, reason and institution ranks. Match history and competition ledger are staff-only.

## Validation and limits

```powershell
npm test
$env:LIVE_MONGO_TEST = '1'
npm test
```

The second run adds HTTP, Socket.IO and real MongoDB integration on a randomly named disposable database. `TEST_MONGO_PORT` defaults to 27017 and `TEST_PORT` defaults to 5051. It checks assignment, CSRF and revocation, concurrent commands across independent and shared fixtures, duplicate effects, scoped delivery, missed-snapshot recovery, database and running-clock persistence across an application restart, and award approval, deduplication, correction and dispute. Interactive browser validation was unavailable. The preview route, static assets and API contracts were checked independently of browser rendering.

Phase 1 fixtures are readable, but require recreation with registered entrants for Phase 2 scoring. There is no automatic migration. Score history is embedded and capped at 2,500 events; a replacement event log is needed for fixtures that exceed this. Head amendment replays only compatible following actions and returns a conflict if later corrections or rule changes make replay ambiguous. Athletics technical tiebreaks and unusual placements can be entered as official overrides. Cricket does not track individual players or automatically compute DLS. Competition brackets, official championship allocations, and the final public design are out of scope for Phase 2. The single-process fan-out and local MongoDB benchmark do not represent production load over campus networks.

### Measured local performance

These measurements used MongoDB 8.0.40 on Windows loopback, one backend process, 28 seeded fixtures, five burst batches per scenario, authenticated real scoring actions, one duplicate retry for every new command, and one deliberately disconnected/reconciled spectator. Some fixtures completed during a run, so command totals vary. Tests ran in ascending order on the same seeded festival.

| Matches / spectators | New commands / retries | Deliveries observed / expected | p50 / p95 / p99 | Commands/s | Backend CPU user + system | Backend / driver RSS | MongoDB read / write ops |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 / 25 | 23 / 23 | 408 / 408 | 30.3 / 48.0 / 68.8 ms | 66.29 | 0.438 s | 88.9 / 75.9 MiB | 162 / 23 |
| 10 / 100 | 50 / 50 | 3,469 / 3,469 | 79.0 / 166.5 / 182.8 ms | 62.84 | 0.938 s | 108.1 / 87.9 MiB | 351 / 50 |
| 20 / 500 | 96 / 96 | 32,770 / 32,770 | 276.0 / 527.4 / 628.4 ms | 34.45 | 3.235 s | 114.4 / 116.5 MiB | 673 / 96 |

The expected 10/100 workload met the 500 ms p95 target. The 20/500 stress run exceeded it. MongoDB reported cumulative read/write time of 40.8/12.5 ms, 86.0/19.8 ms and 186.0/56.2 ms respectively, with resident memory of 160–161 MiB. These operation counters do not isolate database contention, but their timings and the much higher process CPU are consistent with application and fan-out cost at 500 viewers. Delivery latency includes the REST scoring request through WebSocket receipt and excludes browser rendering, TLS proxy overhead and campus networks.

## Phase 3 operations

The latest live website, Head dashboard, scorekeeper and import instructions are in [the Phase 3 guide](PHASE3.md). Use that guide for the integrated demo and current validation results.

For the real festival setup on the local live branch, see [the real operations runbook](OPERATIONS.md). The synthetic guide remains available for isolated testing.
