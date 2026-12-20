# Approval Workflow Studio

A document approval workflow — **draft → review → approve → publish** — with role-based
permissions, separation of duties and a tamper-evident audit trail. Built with React,
TypeScript and Hono for the fictional company **Kestrel Works**; all data is synthetic.

**Live demo: https://approval-workflow-studio.vercel.app** — no sign-up; every visitor gets a
private copy of the demo data.

### Try it

1. Switch the persona (top right) to **Sofia Marín** (Reviewer), open **Office Visitor
   Procedure** from her inbox and choose **Request changes**: a comment is required.
2. Switch to **Ada Okafor** (Author), open the same document from her inbox, edit it,
   **Resubmit for review**, and compare the two revisions at the bottom of the page.
3. Switch to **Elif Demir** (Admin), open **Audit log**, choose **Verify integrity**, then
   **Tamper with a local copy** to see the hash chain catch a changed event.

![Inbox of a reviewer: documents waiting for their action, oldest first](docs/screenshots/inbox.png)

| Workflow step with a required comment                                   | Revision comparison                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![Request changes dialog](docs/screenshots/workflow-step.png)           | ![Word-level diff between two revisions](docs/screenshots/revision-compare.png) |
| **Audit log with the integrity check after a simulated tamper**         | **Permission matrix generated from the policy**                                 |
| ![Audit log and failed integrity check](docs/screenshots/audit-log.png) | ![Permission matrix by role and status](docs/screenshots/permission-matrix.png) |

<img src="docs/screenshots/document-mobile.png" alt="Document page on a phone-sized screen" width="280">

## Features

- **Inbox** for the persona you act as: documents waiting for _your_ action (the task depends on
  your roles and the workflow rules, oldest first), your documents that are with others, and
  status counts for everything you can see
- **Document list**: search, status tabs with counts, category, "only mine", sorting and
  pagination. All of it lives in the URL, so a filtered view survives a reload, can be shared
  and works with Back
- **Create and edit documents**: the form validates with the same schema as the API and shows
  each problem next to its field; the Edit button appears only when the rules allow it, and a
  page opened directly explains why editing is not possible
- **Edit conflicts are detected**: if someone else saved first, nothing is overwritten
  silently. You choose to save over their change or to discard yours and load the latest
- **Unsaved changes are protected**: leaving the editor asks first (in-app links and the
  browser's close or reload)
- **Workflow actions on the document page**: the steps the current persona may take appear as
  buttons; the others are listed with the policy's reason (for example, an author who is also
  a reviewer is told they cannot approve their own document). Each step opens a dialog with
  an optional or required comment
- **Activity**: creation, saved revisions, workflow steps with their comments and the
  discussion, in one chronological feed read from the audit log, with a comment box
- **Revision comparison**: pick any two revisions and see what changed, field by field, with a
  word-level diff that uses strike-through and underline, not colour alone
- **Audit log** (admins only; others are told who to switch to): every event, newest first,
  filtered by event type, person and document (each document page links to its own events).
  Filters and page live in the URL
- **Integrity check in the browser**: the page downloads the whole hash chain and recomputes
  every SHA-256 hash with Web Crypto, then shows whether the server's own check agrees. A
  "tamper with a local copy" button changes one event in memory and shows that the check
  catches it, without touching the stored log
- **CSV export** of every event that matches the filters (all pages, not just the visible
  one), protected against spreadsheet formula injection
- **People and roles**: everyone in the workspace with their roles. Admins change roles in a
  dialog; removing the last admin is refused with an explanation. A change takes effect at
  once: the persona's navigation, buttons and inbox follow the new roles
- **Permission matrix** of what each role can do and under which conditions, generated from
  the policy itself
- **Document view** with status, author, revision and tags; someone else's draft shows "not
  found", exactly as the API answers
- **Demo persona switcher**: act as any of the 8 synthetic people; the choice survives a reload
- **Reset demo data** from the footer, after a confirmation dialog
- Shared loading, empty and error states (retry only when retrying can help), an error
  boundary per page, and a 404 page
- Accessibility: skip link, landmarks, focus moved to the page heading after navigation,
  screen reader announcements for persona switches and resets, focus returned after dialogs
- **Workflow domain** in plain TypeScript (`src/shared/domain`), shared by client and server —
  see [Workflow and permissions](#workflow-and-permissions)
- **REST API** for documents, workflow transitions, revisions, comments, role management and the
  audit log — see [API](#api)
- **Isolated demo workspaces**: every visitor gets their own seeded copy of the data
- **Synthetic seed data**: 8 people and 14 documents in every workflow status, created by running
  the real workflow, so the seeded audit chain is genuine and verifies
- Project scaffold: React 19 + Vite frontend, Hono API server, shared TypeScript contract
- `GET /api/health` and JSON error responses for unknown API routes (never the HTML shell)
- Security headers (strict Content Security Policy, `nosniff`, frame denial) on every response
- Typed fetch client that turns network, HTTP and parse failures into one `ApiError` type
- Unit and integration tests (Vitest + React Testing Library against the real API in-process),
  end-to-end tests (Playwright) on desktop and mobile viewports, and CI on GitHub Actions — see
  [Testing](#testing)

## Frontend decisions

- **The URL is the state of the document list.** Filters are read from and written to the query
  string with the same parser the API uses (`shared/queries.ts`), so the client cannot build a
  query the server would read differently. An invalid hand-edited URL falls back to the
  unfiltered list instead of an error page.
- **One validation schema** (`shared/documents.ts`) checks the form before sending and the API
  on arrival, with messages written for people. The server's field errors map onto the same
  fields, so both paths look the same.
- **Optimistic concurrency in the UI**: every edit and workflow step sends the version it
  started from. A `409 VERSION_CONFLICT` keeps the user's input and offers an explicit choice
  (editor) or shows the latest version before anything else happens (workflow step).
- **The UI asks the same policy as the server** (`decide()` from `shared/domain/policy.ts`) to
  choose which buttons to show and to explain the rest. The server still checks every request;
  hiding a button is never the guard.
- **Word diff without a dependency** (`client/lib/diff.ts`): Myers' O(ND) algorithm on word,
  whitespace and punctuation tokens. It is fast for similar revisions and falls back to
  "removed all / added all" past 1,000 edits instead of spending time and memory on a diff
  nobody could read. Tested with property-style checks that both texts are reconstructed.
- **Focus after dialogs**: focus returns to the button that opened a dialog; if that button no
  longer exists because the action changed the page, it goes to the page heading.
- **Data router** (`createBrowserRouter`) for `useBlocker`, which only works there. Data loading
  stays in TanStack Query; there are no route loaders.
- **Cache per persona**: query keys start with the user id, so switching persona never shows
  data fetched with someone else's permissions. A save updates the document's cache entry and
  refetches the lists.
- **Verify where the user is.** The integrity check runs in the browser on the raw chain
  instead of trusting a "valid" flag from the server; the server's verdict is shown next to
  it for comparison. The UI says plainly that a hash chain makes changes evident, not
  impossible.
- **CSV export without formula injection**: cells starting with `=`, `+`, `-`, `@`, a tab or a
  carriage return get a leading apostrophe, so a document title cannot run a formula when
  the file is opened in a spreadsheet. A byte order mark keeps names like "Marín" intact.
- **The permission matrix cannot drift from the rules**: it is computed by asking `decide()`
  about every role, status and ownership combination, so it shows what the server enforces
  rather than a hand-written table.
- **Wide tables scroll inside a labelled, focusable region**, so keyboard users can scroll
  them and the page itself never scrolls sideways on a phone. On small screens the main
  navigation moves to its own scrollable row.
- **A strict CSP without exceptions.** Radix dialogs lock page scrolling with a `<style>`
  element, which `style-src 'self'` blocks — the lock silently failed. Instead of allowing
  inline styles, Vite aliases that small dependency (`react-style-singleton`) to a
  replacement with the same API (`client/lib/styleSingleton.ts`) that applies the CSS through
  a constructable stylesheet, which CSP does not restrict.
- **Persona switches and writes never show stale data.** Each persona caches its own data; on
  a switch, what that persona cached earlier is shown at once but refetched, because someone
  else may have acted meanwhile. After a write, all of the persona's cached data is marked
  stale (lists, inbox, revisions, activity and audit log can all change with one step). The
  tests use the app's real cache settings, which is how both problems were found.
- **Scroll containers contain their screen-reader text.** Visually hidden text is absolutely
  positioned; inside a horizontally scrolling element that is not positioned itself, it
  escapes and widens the page. Every scroll container is `relative`.
- **Vendor chunks**: React, React Router and other libraries are built into separate files so
  that a change to app code does not invalidate the browser's cached copy of the libraries.

## Workflow and permissions

```
Draft ──submit──▶ In review ──approve──▶ Approved ──publish──▶ Published ──archive──▶ Archived
  ▲                 │   │
  └────withdraw─────┘   └──request changes──▶ Changes requested ──resubmit──▶ In review
```

| Action          | From              | Role      | Who                   | Comment  |
| --------------- | ----------------- | --------- | --------------------- | -------- |
| Submit          | Draft             | Author    | The document's author | optional |
| Withdraw        | In review         | Author    | The document's author | optional |
| Request changes | In review         | Reviewer  | Anyone but the author | required |
| Approve         | In review         | Reviewer  | Anyone but the author | optional |
| Resubmit        | Changes requested | Author    | The document's author | optional |
| Publish         | Approved          | Publisher | Anyone but the author | optional |
| Archive         | Published         | Admin     | Any admin             | optional |

Further rules: drafts are visible only to their author and admins; only the author edits, and
only in _Draft_ or _Changes requested_; archived documents take no comments; the last admin
cannot lose the admin role.

**Design decisions**

- **One transition table** (`model.ts`) is the only definition of the workflow. The policy,
  the transition function and the UI all read it.
- **Policy returns a reason, not just a boolean** (`policy.ts`), so the UI can explain why an
  action is unavailable. The server re-checks every action; hiding a button is never the guard.
- **Separation of duties holds even for users with several roles**: an author who is also a
  reviewer still cannot approve their own document.
- **Pure transition function** (`workflow.ts`): no I/O, clock or mutation. It checks the
  expected version first (optimistic concurrency), then permissions, then the comment rule,
  and returns either the next state with an audit payload or a typed error.
- **Hash-chained audit log** (`audit.ts`): each event stores the previous event's hash and a
  SHA-256 hash of its own canonical JSON. Editing, removing, inserting or reordering an event is
  detected and located by `verifyAuditChain`. This makes tampering _evident_, not impossible:
  someone with storage write access could rewrite the whole chain from that point on, which only
  an externally recorded head hash or a signature would reveal.
- **Tests**: every combination of 7 actor profiles × 10 actions × 6 statuses (420 cases) is
  checked against an explicit allow-list, plus lifecycle, conflict and tamper-detection tests.

## API

All routes are under `/api` and return JSON. Data routes need the demo user in the
`X-Demo-User` header (see [Demo identity](#demo-identity)).

| Method & path                                 | Purpose                                                                     |
| --------------------------------------------- | --------------------------------------------------------------------------- |
| `GET /session`                                | Workspace id, expiry, users and the default persona                         |
| `POST /workspace/reset`                       | Restore the workspace to the seed data                                      |
| `GET /documents`                              | Search, filter (`status`, `category`, `mine`, `actionable`), sort, paginate |
| `POST /documents`                             | Create a draft                                                              |
| `GET /documents/:id`                          | One document                                                                |
| `PUT /documents/:id`                          | Edit content; needs `expectedVersion`; stores a revision                    |
| `POST /documents/:id/transitions`             | `{ action, expectedVersion, comment? }`                                     |
| `GET /documents/:id/revisions`                | Content history                                                             |
| `GET, POST /documents/:id/comments`           | Discussion                                                                  |
| `GET /documents/:id/activity`                 | The document's audit events                                                 |
| `GET /users`, `PATCH /users/:id/roles`        | People; admins change roles                                                 |
| `GET /audit`, `/audit/chain`, `/audit/verify` | Audit log (admins): filtered pages, full chain, server-side check           |

Errors share one shape — `{ error: { code, message, … } }` — with field-level `issues` for
`400 VALIDATION_FAILED`, `reason` and `requiredRole` for `403 FORBIDDEN`, and `currentVersion`
for `409 VERSION_CONFLICT`. Other codes: `401`, `404`, `413`, `415`, `422` (`COMMENT_REQUIRED`,
`LAST_ADMIN`, `LIMIT_REACHED`), `429 RATE_LIMITED` with `Retry-After`, `503 BUSY`, `500`
without internal details.

**Design decisions**

- **Service layer** (`server/service.ts`) runs each use case — policy check, state change,
  revision, audit event — in one storage transaction: all of it is stored or none of it.
- **Repository interface** (`server/repository/types.ts`) is asynchronous so a database fits the
  same shape. The in-memory implementation works on a copy and swaps it in on success, and runs
  transactions one at a time so the audit chain head cannot change mid-write.
- **Invisible means not found**: someone else's draft answers `404`, not `403`, so the API does
  not reveal that it exists.
- **Workspaces** (`server/workspaces.ts`): a random id in an `HttpOnly`, `SameSite=Lax` cookie
  selects the visitor's workspace. Unused workspaces expire after 24 hours; each holds at most
  200 documents. In memory, at most 500 are kept (least recently used dropped first).
- **Limit on new workspaces** (`server/rateLimit.ts`): every request without a valid cookie
  seeds a new workspace, so the deployed API lets one IP address start at most 30 per 10
  minutes and then answers `429` with `Retry-After`. Only creating a workspace counts; using
  one never does. With Redis the counter is shared by all function instances and stored
  under a SHA-256 hash of the address; without it, each instance counts on its own. The IP
  comes from `x-real-ip`, which Vercel sets itself and does not take from the client. The
  local server has no limit: it is not behind such a proxy.

### Storage

The server picks its storage at start-up (`server/storage.ts`):

- **Upstash Redis** over its REST API, when its connection is in the environment: the live
  demo.
- **Process memory** otherwise: local development and tests.

Memory is not enough on Vercel, and this was measured on the live site before Redis was
connected: with one visitor sending 6 requests at once, 5 times, only 9 of the 30 requests
reached that visitor's workspace. Vercel had started more function instances, and the
others answered from instances that did not hold it, so a step the visitor had just taken
seemed to disappear. With Redis connected, the same test reached the same workspace 30 out
of 30 times. Without a Redis connection the deployed function still starts, keeping
workspaces in memory, and logs a warning.

With Redis, each workspace is stored as **one JSON snapshot with a version token**
(`server/repository/snapshot.ts`). A request loads the snapshot, runs the same service code
on a copy, and writes it back only if the token is still the one it read — a compare-and-set
done atomically by a small Lua script in Redis (`server/repository/upstash.ts`). If another
request wrote first, the work is redone on fresh data (up to 4 attempts, then `503 BUSY`).
Read-only requests never write. So two concurrent workflow steps on the same document give
one success and one `409 VERSION_CONFLICT`, concurrent comments are all kept, and the audit
hash chain stays valid; `server/serverless.test.ts` checks this with several app instances
sharing one store.

A whole snapshot per workspace is simple and atomic, and fits the demo: a freshly seeded
workspace is about 37 KB of JSON. It would not suit large or shared data, where per-record
keys or a relational database would be the right shape.

### Demo identity

There is no login. The app lets you switch between demo personas, and the client sends the
chosen user id in `X-Demo-User`. The server takes roles from its own user store, never from the
request, and enforces every permission — but anyone can pick any persona. This demonstrates
authorization, not authentication. A custom header also keeps cross-site forms from making
these requests: browsers send custom headers cross-origin only after a CORS preflight, which
this API does not answer.

## Tech stack

| Area     | Choice                                                                 |
| -------- | ---------------------------------------------------------------------- |
| Frontend | React 19, TypeScript, Vite, React Router (data router), TanStack Query |
| UI       | Tailwind CSS 4, Radix primitives (dialog, dropdown menu)               |
| API      | Hono on Node.js, contract types shared with the client                 |
| Storage  | In memory; Upstash Redis (REST) when connected                         |
| Testing  | Vitest, React Testing Library, Playwright, axe-core                    |
| Quality  | ESLint (strict type-checked + jsx-a11y), Prettier, GitHub Actions      |

## Getting started

Requires Node.js 22.22 or newer (the repo pins 24 in `.nvmrc`).

```bash
nvm use
npm install
npm run dev        # web on http://localhost:5174, API on http://localhost:8788
```

## Deploying to Vercel

1. Import the GitHub repository as a new Vercel project. `vercel.json` sets the install and
   build commands; no framework preset is needed.
2. In the project's **Storage** tab, add **Upstash for Redis** from the Vercel Marketplace
   and connect it to the project (the free plan is enough). This sets `KV_REST_API_URL` and
   `KV_REST_API_TOKEN` (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` work too).
   Without it the demo runs but loses data between instances (see [Storage](#storage)).
3. Deploy. `npm run build:vercel` builds the frontend and writes the
   [Build Output API](https://vercel.com/docs/build-output-api) layout to `.vercel/output`:
   static files with long-lived caching for hashed assets, and one Node.js function that
   serves `/api/*`.

To run the storage contract tests against a real database, put the same two variables in
the environment and run `npm test`; without them those tests are skipped.

## Testing

The end-to-end suite runs the production build against the real server, on a desktop and a
phone-sized (Pixel 7) Chromium.

- **Role flows** (`e2e/roles.spec.ts`, `workflow.spec.ts`, `admin.spec.ts`): every workflow
  step, each taken by the persona whose role allows it — submit, request changes (the
  comment is required), edit, resubmit, approve, publish, archive, withdraw — and the audit
  log records each one in order. Also what stops everyone else: an author-reviewer cannot
  approve their own document in the UI _and_ gets `403` from the API; a person without roles
  can read but not act, even by typing addresses; a step taken in an out-of-date tab is
  stopped with a version conflict instead of being applied.
- **Accessibility** (`e2e/accessibility.spec.ts`): every page, as the persona who sees most of
  it, is checked with axe against WCAG 2.2 A and AA (including the 24 × 24 px target size),
  and for reflow: at 320 CSS pixels wide — a 1280 px window zoomed to 400 % — no page scrolls
  sideways. Dialogs are checked open, and lock the page behind them.
- **Keyboard** (`e2e/keyboard.spec.ts`): a whole task without a mouse (skip link, persona menu
  with arrow keys, opening a task, a dialog that traps focus and returns it), and on every
  page each Tab stop is checked for a visible focus indicator and for being on screen.
- **Workspaces** (`e2e/workspaces.spec.ts`): a comment made in one browser is not seen in
  another, and resetting the demo data removes it.
- **Against a deployed site**: set `E2E_BASE_URL` to run any spec against that URL instead of
  a local build, for example
  `E2E_BASE_URL=https://example.vercel.app npx playwright test e2e/roles.spec.ts`.
- **No silent failures**: a shared fixture (`e2e/fixtures.ts`) fails any test whose page logs
  an error, throws, or violates the Content Security Policy.
- **The tests were checked against broken code**: removing the focus style, the CSP fix, the
  role-change cache update or the persona-switch refresh each makes a test fail.

Automated checks find many problems but not all. They do not replace testing with a screen
reader (VoiceOver, NVDA) by a person, which has not been done for this project yet.

## Scripts

| Command                | What it does                                                  |
| ---------------------- | ------------------------------------------------------------- |
| `npm run dev`          | Vite dev server and API server with reload                    |
| `npm run build`        | Type-check and build the frontend into `dist/`                |
| `npm start`            | Serve the built app and the API together on port 4174         |
| `npm test`             | Unit and integration tests                                    |
| `npm run test:e2e`     | Playwright end-to-end and accessibility tests (builds first)  |
| `npm run lint`         | ESLint                                                        |
| `npm run check`        | Typecheck, lint, format check, tests and build — what CI runs |
| `npm run build:vercel` | Build and write the Vercel output to `.vercel/output`         |
| `npm run screenshots`  | Recreate the README screenshots in `docs/screenshots/`        |

Before the first end-to-end run, install the browser: `npx playwright install chromium`.

## Project structure

```
src/
  shared/   API contract and workflow domain (domain/), used by client and server
  server/   Hono API, service layer, repository (memory, snapshot, Upstash), workspaces,
            storage selection, Node and Vercel entries, seed data
  client/
    app/        shell: routing, layout, persona switcher, error boundary, announcer
    session/    demo workspace session and the current persona
    features/   inbox/, documents/ (list, view, editor), audit/, people/ — pages, components, queries
    components/ shared UI (buttons, badges, dialog, loading / empty / error states)
    lib/        fetch client, labels, formatting, word diff, CSV, permission matrix
  test/     test setup; client tests call the real API in-process (no hand-written mocks)
e2e/        Playwright tests: role flows, accessibility and reflow sweep, keyboard; shared fixture
scripts/    Vercel build output, README screenshots
docs/       screenshots
```

## Known limitations

- Each request reads and writes the whole workspace snapshot. Concurrent writes to one
  workspace are serialized by retries, which is fine for one visitor's demo data but would
  not scale to many people writing to the same workspace.
- Document lists are filtered and sorted in memory. That suits the workspace cap of 200
  documents; a database implementation would push this into queries.
- Only workspace creation is rate limited, per IP address with a fixed window. Many
  addresses (a botnet) could still create many workspaces, and visitors behind one shared
  address share the limit. A real product would add per-account limits and bot protection.
- Testing with a screen reader by a person has not been done (see [Testing](#testing)).

## Roadmap

1. ~~Domain core: workflow state machine, role policy with separation of duties, hash-chained audit log~~ ✓
2. ~~API: documents, transitions with optimistic concurrency, comments, synthetic seed data~~ ✓
3. ~~App shell: routing, demo persona switcher, shared loading / empty / error states~~ ✓
4. ~~Document list and editor~~ ✓
5. ~~Document detail: actions, comments, revision diff, timeline~~ ✓
6. ~~Audit log with integrity check and CSV export; role management and permission matrix~~ ✓
7. ~~Full end-to-end role flows, accessibility and mobile checks~~ ✓
8. ~~Deployment, screenshots and final documentation~~ ✓

## How this was built

Built with AI-assisted development (Claude Code). I defined the scope and architecture,
reviewed every change, and can walk through each design decision.

## License

[MIT](LICENSE)
