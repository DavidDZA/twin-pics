import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import { join } from 'node:path';
import { phoneManifest } from '../scripts/phone-manifest.mjs';
import { PKG, adb, inFrench, open, screenshot, shell, usePhone } from './phone';

/**
 * L'interface mise à jour depuis le site (0.15, WebUpdatePlugin) : un faux site sur l'ordinateur sert des versions plus
 * récentes. L'analyse et le tri faits avant doivent être là après ; une version qui ne s'ouvre pas est abandonnée.
 */

const DIST = join(import.meta.dirname, '..', 'dist');
const pkg = JSON.parse(fs.readFileSync(join(DIST, '..', 'package.json'), 'utf8')) as { version: string; androidShell: number };
const embedded = (JSON.parse(fs.readFileSync(join(DIST, 'phone.json'), 'utf8')) as { build: number }).build;

const site = fs.mkdtempSync(join(os.tmpdir(), 'twin-pics-site-'));
const asked: string[] = [];
let server: http.Server;

/** Publie sur le faux site l'interface actuelle, avec une page d'accueil modifiée. */
function publish(build: number, edit: (html: string) => string, shellNeeded = pkg.androidShell): void {
  fs.cpSync(DIST, site, { recursive: true });
  fs.writeFileSync(join(site, 'index.html'), edit(fs.readFileSync(join(DIST, 'index.html'), 'utf8')));
  fs.writeFileSync(join(site, 'phone.json'), JSON.stringify(phoneManifest(site, { ...pkg, androidShell: shellNeeded }, build)));
}
const marked = (name: string) => (html: string) => html.replace('<head>', `<head><meta name="essai" content="${name}">`);

const version = (page: Page) => page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name=essai]')?.content ?? 'livrée').catch(() => 'en chargement');

/** Tout ce que l'appli retient : la base, table par table, et les réglages. */
const saved = (page: Page) =>
  page.evaluate(async () => {
    const req = indexedDB.open('twin-pics');
    const db = await new Promise<IDBDatabase>((ok, no) => ((req.onsuccess = () => ok(req.result)), (req.onerror = () => no(req.error))));
    const out: Record<string, unknown> = { address: location.origin, settings: { ...localStorage } };
    for (const name of db.objectStoreNames) {
      const all = db.transaction(name).objectStore(name).getAllKeys();
      out[name] = await new Promise((ok) => (all.onsuccess = () => ok(all.result)));
    }
    const marks = db.transaction('marks').objectStore('marks').getAll();
    out.choices = await new Promise((ok) => (marks.onsuccess = () => ok(marks.result)));
    db.close();
    return out;
  });

usePhone();

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname).slice(1);
    asked.push(path);
    const file = join(site, path);
    if (path && fs.existsSync(file)) fs.createReadStream(file).pipe(res);
    else res.writeHead(404).end();
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  adb('reverse', 'tcp:8765', `tcp:${(server.address() as AddressInfo).port}`);
});

test.afterAll(() => {
  server.close();
  fs.rmSync(site, { recursive: true, force: true });
});

test('nouvelle version du site : analyse et tri gardés, version cassée abandonnée', async () => {
  for (const p of ['READ_MEDIA_IMAGES', 'ACCESS_MEDIA_LOCATION', 'POST_NOTIFICATIONS']) shell(`pm grant ${PKG} android.permission.${p}`);
  const withSite = '--es web-update http://localhost:8765/';
  const notice = 'Une nouvelle version est prête.';

  // Avec l'interface livrée dans l'appli : une analyse, un groupe trié.
  let page = await open();
  await inFrench(page, { 'opt-similar': 'false', 'opt-junk-model': 'false', 'sort-view': 'grid' });
  await page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 120_000 });
  await page.getByRole('button', { name: 'Trier les doublons' }).click();
  await page.getByRole('dialog', { name: 'Trier les doublons' }).getByRole('button', { name: 'Valider ›' }).click();
  await expect.poll(async () => ((await saved(page)).choices as unknown[]).length).toBeGreaterThan(0);
  const before = await saved(page);
  expect((before.photos as unknown[]).length).toBeGreaterThan(10);

  // Une nouvelle version est publiée : téléchargée, annoncée, installée d'un bouton.
  publish(embedded + 1000, marked('deux'));
  page = await open(withSite);
  await expect(page.getByText(notice)).toBeVisible({ timeout: 60_000 });
  expect(await version(page)).toBe('livrée');
  screenshot('android-mise-a-jour.png');
  // Seuls les fichiers changés viennent du site.
  expect([...new Set(asked)].sort()).toEqual(['index.html', 'phone.json']);
  await page.getByRole('button', { name: 'Mettre à jour' }).click();
  await expect.poll(() => version(page), { timeout: 30_000 }).toBe('deux');
  await expect(page.getByRole('button', { name: /^Analyser/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(notice)).toHaveCount(0);
  expect(await saved(page)).toEqual(before);

  // Le tri est bien retrouvé, sans rien relire.
  await page.getByRole('button', { name: /^Analyser/ }).click();
  await expect(page.getByText('rien de nouveau')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('sort-progress')).toContainText('Triés : 1 groupe');

  // Rouverte sans le site : toujours la nouvelle version.
  page = await open();
  await expect.poll(() => version(page)).toBe('deux');

  // Version cassée (la page ne s'ouvre pas) : retour à la précédente au bout de 30 s, et plus proposée.
  publish(embedded + 2000, (html) => marked('cassée')(html).replace(/<script type="module".*?<\/script>/s, ''));
  page = await open(withSite);
  await expect(page.getByText(notice)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Mettre à jour' }).click();
  await expect.poll(() => version(page), { timeout: 30_000 }).toBe('cassée');
  await expect.poll(() => version(page), { timeout: 60_000 }).toBe('deux');
  await expect(page.getByRole('button', { name: /^Analyser/ })).toBeVisible({ timeout: 30_000 });
  expect(await saved(page)).toEqual(before);
  asked.length = 0;
  page = await open(withSite);
  await expect.poll(() => asked).toContain('phone.json');
  await page.waitForTimeout(5000);
  await expect(page.getByText(notice)).toHaveCount(0);

  // Version qui a besoin de fonctions natives plus récentes : le Play Store, rien n'est téléchargé.
  publish(embedded + 3000, marked('trois'), pkg.androidShell + 1);
  page = await open(withSite);
  await expect(page.getByText('La prochaine version a besoin d’une mise à jour par le Play Store.')).toBeVisible({ timeout: 60_000 });
  expect(await version(page)).toBe('deux');
});
