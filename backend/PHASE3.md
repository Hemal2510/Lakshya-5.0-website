# Lakshya 5.0 Phase 3

Phase 3 extends Phase 2 (`a024fd3`) in the isolated `live-sports` worktree. The original working directory, `main`, `vish`, and the uncommitted About-page change were preserved. The live section uses the website's existing navigation, footer, sports assets and routing.

## Demo and deployment

The running synthetic demo uses a loopback origin of `http://127.0.0.1:5063`.

| Experience | Route | Access |
| --- | --- | --- |
| Public festival | [/live](http://127.0.0.1:5063/live) | Public |
| Scorekeeper | [/scorekeeper/](http://127.0.0.1:5063/scorekeeper/) | `synthetic-scorer-0` / `SyntheticScorerOnly-0-2026` |
| Head dashboard | [/festival-admin/](http://127.0.0.1:5063/festival-admin/) | `synthetic-head` / `SyntheticHeadOnly-2026` |

Other numbered synthetic accounts use the corresponding number in their username and password. For example, `synthetic-scorer-4` uses `SyntheticScorerOnly-4-2026`. Portal links are absent from the public navigation. These credentials apply only to the disposable synthetic festival.

To reproduce at the default port, use Node.js 20.19+ and a loopback MongoDB. Build the frontend once, then run the server and seed in separate PowerShell terminals.

```powershell
cd .live-sports-worktree/frontend
npm ci
npm run build
npm run test:live
```

```powershell
cd .live-sports-worktree/backend
npm ci
npm run synthetic:serve
```

```powershell
cd .live-sports-worktree/backend
$env:MATCHES = '28'
npm run synthetic:seed -- --reset
```

At the default origin use `http://localhost:5000/live`, `/scorekeeper/` and `/festival-admin/`. Express serves the production frontend build and handles React deep links. During public frontend development, Vite proxies `/api` and `/socket.io` to port 5000. Set `LIVE_BACKEND_URL` before starting Vite to proxy to a different backend. Use the backend origin for the two staff portals so session-cookie origin checks remain effective.

For the demo controls, open **Head dashboard → Overview → Synthetic festival simulator**. Start or resume, pause, cycle acceleration through 1× to 8×, or confirm a synthetic reset. Browser reset invalidates demo sessions and repopulates the dedicated database. If the server cannot spawn the local seeder, use the same seed command above. The CLI simulator is available for timed or burst runs.

```powershell
$env:MATCHES = '10'
$env:SPECTATORS = '100'
$env:ROUNDS = '5'
npm run simulate -- --burst --duplicates --disconnect
```

The demo seeds 28 fixtures over February 10–12, 2030 with four fictional institutions across all 12 sports, multiple venues, male and female categories, event rosters, submitted and official results, and demonstration championship rules.

## Design audit

The source audit covered the original Home hero, uncommitted About changes, venue section, Sports catalog, Gallery, Legacy timeline, Team and Sponsors pages, original Live pocket watch, router, footer, global theme and responsive navbar. The Homepage layers a dark Western scene, atmospheric gradients and editorial typography. Sports and Sponsors use tinted photographic assets and warm foreground contrast. Gallery and Legacy use grain, vignettes and motion; Team uses a navy/charred gradient, warm gold edges and Cinzel headings. The fixed parchment navigation uses Rye/Cinzel on desktop, a separate mobile menu, focus restoration and scroll locking. The footer contributes burnt amber and cream tones, and global body copy uses Geist with existing color tokens. The original About edit removes a story banner paragraph and does not affect design inputs for Live.

The new Live pages carry the same navigation and footer, existing sports photography, amber/brass borders, dark navy and leather-toned surfaces, and Cinzel with Geist for scores and tables. The masthead stays compact so live cards appear first. Motion is limited to lightweight transitions and disabled for reduced motion. Responsive grids collapse at tablet and phone widths. Tables have labeled overflow regions, the schedule has touch-sized controls, and scores use tabular numerals. The Live route loads separately from the existing site bundle. The Head and scorekeeper portals use lighter parchment panels with high-contrast controls.

## Public routes and data

| Route | Content |
| --- | --- |
| `/live` | Happening now, championship preview, three-day schedule and sport discovery |
| `/live/schedule` | Chronological fixtures with day, status, stage, sport, venue, institution, category and search filters |
| `/live/sports` | All 12 sports and live/upcoming counts |
| `/live/sports/:sport` | Sport-specific live fixtures, filterable schedule/results, approved placements and point contributions |
| `/live/match/:id` | Head-to-head match detail |
| `/live/event/:id` | Multi-participant event detail |
| `/live/standings` | Overall and sport-filtered standings with approved award breakdowns |
| `/live/institutions/:id` | Canonical identity, rank, medals, registered sports, fixtures and contributions |

Basketball, Football, Hockey and Water Polo show regulation periods, clock where enabled, and extra periods or shootouts where supported. Volleyball shows set scores, set point and match point. Badminton, Table Tennis and Squash show games, historical scores and game/match point. Tennis shows Love/15/30/40, deuce, advantage, games, sets and tiebreaks. Cricket presents innings, overs, chase rates, ball indicators, extras and over histories. Athletics and Aquatics display event configuration, entrants, measured results, ranks, medals and DNS/DNF/DSQ statuses. Group standings and brackets appear only when authoritative data exists; the current backend records approved competition placements and championship contributions.

One Socket.IO connection receives revisioned snapshots and championship invalidations. The public feed rejects stale revisions and reconciles on reconnect. Clocks are rendered client-side from authoritative timestamps. Match rooms and assignment checks protect staff commands. User records, password hashes, event internals and session tokens are excluded from the public fixture and award models.

## Head operations

- **Overview** shows live, upcoming, completed, pending and unassigned counts, recent fixtures and administrative activity, championship leaders and synthetic-only simulator controls.
- **Settings** manages name, edition, dates, venues, categories, final standings status, the tiebreak rule version and reusable sport/category rule defaults.
- **Institutions and Roster** manage canonical names, abbreviations, aliases, active status, logo URL or upload, teams, individuals, doubles and relays. A normalized identity index covers names, abbreviations and aliases across all sports. Existing historic results keep stable IDs while current names and logos are resolved from the registry.
- **Fixtures and Bulk changes** create or reschedule fixtures, assign scorekeepers, select registered entrants and configure sport-specific rules. A preview reports venue, entrant and scorekeeper overlaps. Bulk rescheduling shifts selected fixtures by minutes, changes venue and/or changes assignment. Changes use revisions and record outcomes.
- **Scorekeepers** manage individual accounts, generated credentials, sports, assignments, password resets and disabling. Newly issued credentials can be copied before dismissing them, and stored credentials cannot be retrieved.
- **Results** opens the scoring view and readable history, approves results, records a referee override, marks disputes and reopens fixtures. Authoritative point reversals and recalculation remain in the existing scoring service.
- **Championship** edits human-readable placement, medal, draw and weighted allocation fields. Preview illustrates the proposed rule against approved results. Saving creates a new immutable version. Past awards retain existing versions. Competition placements use an institution selector and explicit approval.

The scorer portal keeps the Phase 2 account, revision, pending outbox, confirmation and undo behavior with a sticky score summary, clearer fixture labels and the existing fast sport buttons. Head-specific rule edits, ranking overrides, result amendments and competition awards use labeled controls instead of JSON editors. Public scoreboards show formatted sport data rather than payloads.

## Schedule imports and exports

Sign in to **Head dashboard → Imports**, choose a type and download its CSV template. The templates contain a header row and an example. Replace the example and upload a UTF-8 CSV or single-sheet `.xlsx` (up to 1 MB and 500 records). Excel formulas are rejected; export cells with spreadsheet-formula prefixes are escaped. If Excel converts a timestamp unexpectedly, format that cell as text and supply a value such as `2030-02-10T09:00:00+05:30`.

| Template | Required columns | Optional columns |
| --- | --- | --- |
| Institutions | Institution name, Short name | Aliases separated by semicolons, Logo URL |
| Teams | Institution, Name, Sport | Category, Format (team, doubles, relay) |
| Participants | Institution, Name, Sport | Category, Format (individual or singles) |
| Fixtures | Fixture code, Title, Sport, Day, Start (ISO with timezone), Venue, Institution A, Team A, Institution B, Team B | Category, Stage, Duration (minutes), Scorekeeper username |
| Multi-participant events | Fixture code, Title, Sport, Day, Start (ISO with timezone), Venue, Entrants (Institution:Name;...) | Category, Stage, Duration (minutes), Scorekeeper username |

Use registered names, abbreviations or aliases to resolve institutions and exact roster entry names to resolve entrants. Ambiguous or unknown identities block a row. Invalid rows can be corrected inline and previewed again, or corrected in the source workbook. Confirmation revalidates the entire file on the server. Existing external fixture codes are skipped. Create-only imports never overwrite a fixture; use **Bulk changes** or **Fixtures** for edits. Venue, entrant, and scorer overlaps are warnings that need an explicit acknowledgement.

An import with blocking validation errors writes no records. Once execution starts, MongoDB standalone applies one record at a time. The durable journal records pending, created, skipped and failed rows. A process failure can leave pending rows or a partial import; inspect the audit journal and reimport using stable fixture codes. This preserves the explanation of partial outcomes without requiring a replica set. Exports are downloadable CSV files for institutions, teams, participants, schedule, official results, standings and sport-wise points.

## Verification and manual browser checklist

The browser access host was unavailable. No desktop/mobile screenshots or interactive browser performance measurements were taken. HTTP smoke tests checked the compiled bundle, all sport and deep-link routes, sport imagery, the three-day schedule, portal assets and anonymous admin denial. React component tests render fixtures for all 12 authoritative scoreboard shapes and exercise stale revision rejection. Backend tests cover CSV/XLSX parsing, formula rejection, alias conflicts, scheduling windows, import validation, deduplication, authorization and audit, canonical rename/logo propagation, fixture edits, and the existing scoring/recovery and award checks.

```powershell
# in backend, with MongoDB on loopback
$env:LIVE_MONGO_TEST = '1'
npm test
# in frontend
npm run test:live
npm run build
```

For manual acceptance:

1. Start the demo, visit each primary public tab, then open a sport, a match, an event and an institution from links. Refresh each detail URL and use Back. Verify score and clock updates while the simulator runs.
2. At widths 360, 390, 768, 1280 and 1440 pixels, check wrapping, contrast, keyboard focus, schedule filters, horizontal table scrolling, and that the first live cards remain easy to find. Capture the overview, cricket detail, scorekeeper and Head pages at desktop and mobile sizes.
3. Sign in to the scorekeeper portal, start the assigned fixture, submit a scoring command, undo it, refresh, disconnect/reconnect, and verify the active selection and persisted result. Confirm scorekeepers cannot administer fixtures or alter someone else's assigned score.
4. As Head, set three dates/venues/categories, register one institution with multiple men's/women's entries, configure default rules, create a fixture and multi-entrant event, assign and reassign scorers, reschedule a fixture, and approve a submitted result. Check the audit and revised award breakdown. Confirm each step can be completed through named controls.
5. Download templates, import CSV and XLSX, test invalid dates and ambiguous names, correct a row in preview, confirm overlaps deliberately, and repeat a fixture import. Export schedule, results and standings. Disable the test scorekeeper and confirm subsequent scoring is rejected.

The existing engine limitations remain documented in [the backend runbook](README.md). For production, finalize Lakshya tournament formats and point allocations, configure persistent MongoDB and backups, use one HTTPS origin with strong Head credentials and correct proxy/origin settings, remove the synthetic database from deployment, and finish interactive accessibility and mobile validation. Local measurements do not establish production capacity.

### Real MongoDB performance

MongoDB 8.0.40 and one backend process on Windows loopback. Both runs used the 28-fixture three-day seed, five burst batches per scenario, one duplicate command retry for each accepted command and one deliberate spectator disconnect with reconciliation. Counters and elapsed timings include the simulator's actual authenticated HTTP commands and WebSocket receipt.

| Trial | Matches / spectators | Expected / observed | p50 / p95 / p99 (ms) | Server CPU (s) | Server / driver RSS (MiB) | MongoDB reads / writes | MongoDB cumulative read / write (ms) |
| --- | --- | --- | --- | ---: | --- | --- | --- |
| 1 | 5 / 25 | 408 / 408 | 25.4 / 32.0 / 33.8 | 0.297 | 92.1 / 73.2 | 163 / 23 | 35.4 / 9.5 |
| 1 | 10 / 100 | 3,469 / 3,469 | 64.3 / 109.0 / 129.7 | 0.875 | 109.4 / 90.7 | 352 / 50 | 84.7 / 24.7 |
| 1 | 20 / 500 | 32,770 / 32,770 | 267.5 / 501.5 / 552.6 | 3.093 | 119.4 / 116.4 | 674 / 96 | 159.2 / 52.7 |
| 2 | 5 / 25 | 408 / 408 | 32.1 / 42.3 / 50.8 | 0.516 | 95.2 / 73.6 | 163 / 23 | 43.6 / 11.4 |
| 2 | 10 / 100 | 3,469 / 3,469 | 57.8 / 93.8 / 108.9 | 0.749 | 111.4 / 86.4 | 352 / 50 | 79.2 / 23.5 |
| 2 | 20 / 500 | 32,770 / 32,770 | 198.6 / 367.9 / 427.9 | 2.312 | 118.2 / 116.6 | 674 / 96 | 136.1 / 44.0 |

Trial 2 explicitly compared received score/status with the command acknowledgement and tracked per-spectator revision order. Missing, duplicate, stale and incorrect deliveries were all zero for each scenario. Trial 1 also matched expected deliveries and passed duplicate command checks. MongoDB RSS was 82–83 MiB in trial 1 and 80–81 MiB in trial 2. The expected 10/100 workload passed the 500 ms target in both runs. The 20/500 stress result varied around the target. Database operation times were small relative to end-to-end delivery; fan-out and process/driver CPU increased at 500 sockets, which suggests scheduling and serialization costs rather than establishing a database bottleneck. Institution hydration is limited to REST reads, the browser uses one shared socket and local clocks, and live code loads separately. Neither trial measures real browser painting, campus networking or production hosting.
