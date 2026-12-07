# Approval Workflow Studio

A document approval workflow — **draft → review → approve → publish** — with role-based
permissions, separation of duties and a tamper-evident audit trail. Built with React,
TypeScript and Hono for the fictional company **Kestrel Works**; all data is synthetic.

> **Status: in development.** This README describes what exists today and is updated with
> every stage. The planned scope is listed under [Roadmap](#roadmap).

## What works today

- Project scaffold: React 19 + Vite frontend, Hono API server, shared TypeScript contract
- `GET /api/health` and JSON error responses for unknown API routes (never the HTML shell)
- Security headers (strict Content Security Policy, `nosniff`, frame denial) on every response
- Typed fetch client that turns network, HTTP and parse failures into one `ApiError` type
- Unit tests (Vitest + React Testing Library), end-to-end and accessibility tests
  (Playwright + axe) on desktop and mobile viewports, and CI on GitHub Actions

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
  shared/   API contract and (next) the workflow domain, used by client and server
  server/   Hono API, Node entry, security headers
  client/   React app
  test/     test setup
e2e/        Playwright tests
```

## Roadmap

1. Domain core: workflow state machine, role policy with separation of duties, hash-chained audit log
2. API: documents, transitions with optimistic concurrency, comments, synthetic seed data
3. App shell: routing, demo persona switcher, shared loading / empty / error states
4. Document list and editor
5. Document detail: actions, comments, revision diff, timeline
6. Audit log with integrity check and CSV export; role management and permission matrix
7. Full end-to-end role flows, accessibility and mobile checks
8. Deployment, screenshots and final documentation

## License

[MIT](LICENSE)
