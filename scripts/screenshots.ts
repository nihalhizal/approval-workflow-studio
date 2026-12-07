/**
 * Captures the README screenshots from the production build.
 *
 *   npm run build && npm run screenshots
 *
 * Writes PNG files to docs/screenshots/. Seed dates are relative to today, so
 * the pictures differ only in the dates they show.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, devices, type Browser, type Page } from '@playwright/test';

const PORT = '4182';
const BASE_URL = `http://localhost:${PORT}`;
const OUT = 'docs/screenshots';

async function startServer() {
  // Always the in-memory store: screenshots never touch a real database.
  const env = { ...process.env };
  for (const name of [
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
  ]) {
    Reflect.deleteProperty(env, name);
  }
  const server = spawn(
    process.execPath,
    ['src/server/node.ts', '--static', 'dist', '--port', PORT],
    {
      stdio: 'ignore',
      env,
    },
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(`${BASE_URL}/api/health`)).ok) return server;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error('The production server did not start. Did you run `npm run build`?');
}

/** A fresh browser context (own workspace) acting as `userId`. */
async function pageAs(
  browser: Browser,
  userId: string,
  options: Parameters<Browser['newContext']>[0],
) {
  const context = await browser.newContext(options);
  await context.addInitScript((id) => {
    localStorage.setItem('approval-studio.persona', id);
  }, userId);
  return context.newPage();
}

async function settled(page: Page) {
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page
    .locator('[aria-busy="true"], .animate-pulse')
    .first()
    .waitFor({ state: 'detached' })
    .catch(() => undefined);
  await page.mouse.move(0, 0);
}

async function shoot(page: Page, name: string, element?: ReturnType<Page['locator']>) {
  const path = `${OUT}/${name}.png`;
  await (element ?? page).screenshot({ path });
  console.log(`Wrote ${path}`);
}

mkdirSync(OUT, { recursive: true });
const server = await startServer();
const browser = await chromium.launch();
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
try {
  // A reviewer's inbox: the documents waiting for them.
  const sofia = await pageAs(browser, 'u-sofia', desktop);
  await sofia.goto(`${BASE_URL}/`);
  await settled(sofia);
  await shoot(sofia, 'inbox');

  // The document page with the step the reviewer can take, and its dialog.
  await sofia.goto(`${BASE_URL}/documents/doc-0011`);
  await settled(sofia);
  await sofia
    .getByRole('region', { name: 'Next step' })
    .getByRole('button', { name: 'Request changes' })
    .click();
  await sofia
    .getByRole('dialog')
    .getByRole('textbox')
    .fill('Please add what happens to visitors who arrive after hours.');
  await shoot(sofia, 'workflow-step');

  // Word-level comparison of two revisions.
  const ada = await pageAs(browser, 'u-ada', desktop);
  await ada.goto(`${BASE_URL}/documents/doc-0002`);
  await settled(ada);
  const compare = ada.getByRole('region', { name: 'Compare revisions' });
  await compare.scrollIntoViewIfNeeded();
  await shoot(ada, 'revision-compare', compare);

  // The audit log after verifying the chain in the browser and tampering with a copy.
  const elif = await pageAs(browser, 'u-elif', desktop);
  await elif.goto(`${BASE_URL}/audit`);
  await settled(elif);
  const integrity = elif.getByRole('region', { name: 'Integrity check' });
  await integrity.getByRole('button', { name: 'Verify integrity' }).click();
  await integrity.getByRole('button', { name: 'Tamper with a local copy' }).click();
  await integrity.getByText(/^Detected at event/).waitFor();
  await elif.mouse.move(0, 0);
  await shoot(elif, 'audit-log');

  // The permission matrix, generated from the policy.
  await elif.goto(`${BASE_URL}/people`);
  await settled(elif);
  const matrix = elif.locator('section', {
    has: elif.getByRole('heading', { name: 'What each role can do' }),
  });
  await shoot(elif, 'permission-matrix', matrix);

  // On a phone.
  const mobile = await pageAs(browser, 'u-sofia', { ...devices['Pixel 7'] });
  await mobile.goto(`${BASE_URL}/documents/doc-0011`);
  await settled(mobile);
  await shoot(mobile, 'document-mobile');
} finally {
  await browser.close();
  server.kill();
}
