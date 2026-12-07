# Approval Workflow Studio

A document approval workflow — **draft → review → approve → publish** — with role-based
permissions, separation of duties and a tamper-evident audit trail. Built with React,
TypeScript and Hono for the fictional company **Kestrel Works**; all data is synthetic.

> **Status: in development.** This README describes what exists today and is updated with
> every stage. The planned scope is listed under [Roadmap](#roadmap).

## What works today

- **Workflow domain** in plain TypeScript (`src/shared/domain`), shared by client and server —
  see [Workflow and permissions](#workflow-and-permissions)
- Project scaffold: React 19 + Vite frontend, Hono API server, shared TypeScript contract
- `GET /api/health` and JSON error responses for unknown API routes (never the HTML shell)
- Security headers (strict Content Security Policy, `nosniff`, frame denial) on every response
- Typed fetch client that turns network, HTTP and parse failures into one `ApiError` type
- Unit tests (Vitest + React Testing Library), end-to-end and accessibility tests
  (Playwright + axe) on desktop and mobile viewports, and CI on GitHub Actions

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

## Tech stack

| Area     | Choice                                                            |
| -------- | ----------------------------------------------------------------- |
| Frontend | React 19, TypeScript, Vite, TanStack Query, Tailwind CSS 4        |
| API      | Hono on Node.js, contract types shared with the client            |
| Testing  | Vitest, React Testing Library, Playwright, axe-core               |
| Quality  | ESLint (strict type-checked + jsx-a11y), Prettier, GitHub Actions |

## Getting started

Requires Node.js 22.12 or newer (the repo pins 24 in `.nvmrc`).

```bash
nvm use
npm install
npm run dev        # web on http://localhost:5174, API on http://localhost:8788
```

## Scripts

| Command            | What it does                                                  |
| ------------------ | ------------------------------------------------------------- |
| `npm run dev`      | Vite dev server and API server with reload                    |
| `npm run build`    | Type-check and build the frontend into `dist/`                |
| `npm start`        | Serve the built app and the API together on port 4174         |
| `npm test`         | Unit and integration tests                                    |
| `npm run test:e2e` | Playwright end-to-end and accessibility tests (builds first)  |
| `npm run lint`     | ESLint                                                        |
| `npm run check`    | Typecheck, lint, format check, tests and build — what CI runs |

Before the first end-to-end run, install the browser: `npx playwright install chromium`.

## Project structure

```
src/
  shared/   API contract and workflow domain (domain/), used by client and server
  server/   Hono API, Node entry, security headers
  client/   React app
  test/     test setup
e2e/        Playwright tests
```

## Roadmap

1. ~~Domain core: workflow state machine, role policy with separation of duties, hash-chained audit log~~ ✓
2. API: documents, transitions with optimistic concurrency, comments, synthetic seed data
3. App shell: routing, demo persona switcher, shared loading / empty / error states
4. Document list and editor
5. Document detail: actions, comments, revision diff, timeline
6. Audit log with integrity check and CSV export; role management and permission matrix
7. Full end-to-end role flows, accessibility and mobile checks
8. Deployment, screenshots and final documentation

## License

[MIT](LICENSE)
