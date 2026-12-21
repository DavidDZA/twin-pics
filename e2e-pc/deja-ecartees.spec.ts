import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import sharp from 'sharp';
import { photoSvg } from '../tests/images';

/**
 * Photos déjà écartées (docs/MENAGE.md § 4.7), de bout en bout dans l'appli PC : un dossier « Déjà trié » (une sortie au Japon, et
 * un dossier « !Cuba » pas encore trié) et une sauvegarde du téléphone. Une photo supprimée puis revenue est reconnue.
 */
const ROOT = resolve(import.meta.dirname, '..');
const SHOTS = join(ROOT, 'test-results');
let dir: string;
let sorted: string;
let phone: string;
let trash: string;
let app: ElectronApplication;
let page: Page;

async function launch() {
  const env = { ...process.env } as Record<string, string>;
  delete env.VITE_DEV_URL;
  delete env.ELECTRON_RUN_AS_NODE;
  const exe = process.env.TP_E2E_EXE;
  app = await electron.launch({
    ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }),
    cwd: ROOT,
    env: { ...env, TP_USER_DATA: join(dir, 'appli'), TP_PICK_FOLDER: [sorted, phone].join(delimiter), TP_FAKE_TRASH: trash },
  });
  page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 860 });
}

async function shoot(folder: string, name: string, seed: number, date: string) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), await sharp(photoSvg(seed, 1200, 900)).withExif({ IFD0: { Model: 'Essai' }, IFD2: { DateTimeOriginal: date } }).jpeg().toBuffer());
}

test.beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'twin-pics-retour-'));
  [sorted, phone, trash] = ['Nos photos', 'Téléphone', 'Corbeille'].map((n) => join(dir, n));
  mkdirSync(trash);
  mkdirSync(SHOTS, { recursive: true });
  for (let i = 0; i < 6; i++) {
    await shoot(join(sorted, 'Japon_2019'), `gardee-${i}.jpg`, 60 + i, `2019:05:14 1${i}:00:00`);
    await shoot(join(sorted, '!Cuba_2022'), `cuba-${i}.jpg`, 70 + i, `2022:05:02 1${i}:00:00`);
  }
  mkdirSync(phone);
  // Encore dans le dossier trié : un doublon, pas une photo écartée.
  copyFileSync(join(sorted, 'Japon_2019', 'gardee-0.jpg'), join(phone, 'copie.jpg'));
  await shoot(phone, 'revient-1.jpg', 81, '2019:05:14 09:30:00');
  await shoot(phone, 'revient-2.jpg', 82, '2019:05:14 13:30:00');
  await shoot(phone, 'autre-jour.jpg', 83, '2020:01:01 12:00:00');
  await shoot(phone, 'cuba-tel.jpg', 84, '2022:05:02 13:30:00');
});

test.afterEach(async () => {
  await app?.close();
  rmSync(dir, { recursive: true, force: true });
});

const tab = () => page.locator('.fn-switch').getByRole('button', { name: /Déjà écartées/ });
const cards = () => page.getByTestId('space-back').locator(':scope > .groups > [data-testid=group]');

test('appli PC : photos d’une sortie déjà triée, supprimées, puis reconnues quand elles reviennent', async () => {
  await launch();
  for (const name of [/photos similaires/, /documents, tickets et mèmes/]) await page.getByRole('checkbox', { name }).uncheck();
  await page.getByRole('button', { name: 'Choisir un dossier de photos' }).click();
  // Aucun dossier trié : pas de troisième fonction.
  await page.getByRole('button', { name: 'Analyser' }).click();
  await expect(page.getByTestId('analyzed')).toHaveText('17 photos analysées.', { timeout: 30_000 });
  await expect(tab()).toHaveCount(0);

  await page.getByRole('button', { name: 'Dossiers…' }).click();
  await page.getByTestId('folders').locator('li', { hasText: 'Nos photos' }).getByRole('checkbox', { name: 'Déjà trié' }).check();
  await expect(page.getByRole('textbox', { name: 'Sauf les sous-dossiers' })).toHaveValue('!');
  await page.screenshot({ path: join(SHOTS, 'pc-deja-trie.png') });
  await page.getByRole('button', { name: 'Analyser' }).click();

  // Une sortie, deux photos : ni la copie, ni l'autre jour, ni Cuba (pas encore trié).
  await tab().click();
  await expect(cards()).toHaveCount(1);
  await expect(cards()).toContainText('Nos photos/Japon_2019');
  await expect(cards().locator('.photos .name')).toHaveText(['revient-1.jpg', 'revient-2.jpg']);
  await expect(cards().getByTestId('kept-strip')).toContainText('Déjà gardées');
  await page.screenshot({ path: join(SHOTS, 'pc-deja-ecartees.png') });

  // Tout est gardé d'avance ; un clic écarte une photo.
  await page.getByRole('button', { name: 'Trier les photos déjà écartées' }).click();
  const sorter = page.getByRole('dialog', { name: 'Trier les photos déjà écartées' });
  await expect(sorter.getByTestId('counts')).toHaveText('2 gardées, 0 à supprimer');
  await sorter.getByRole('button', { name: /^revient-1\.jpg/ }).click();
  await expect(sorter.getByTestId('counts')).toHaveText('1 gardée, 1 à supprimer');
  await page.screenshot({ path: join(SHOTS, 'pc-deja-ecartees-grille.png') });
  await sorter.getByRole('button', { name: 'Valider ›' }).click();
  await sorter.getByRole('button', { name: /Supprimer 1 photo/ }).click();
  const modal = page.getByRole('dialog', { name: 'Avant de supprimer' });
  await expect(modal).toContainText('Aucune photo d’un dossier déjà trié n’est touchée.');
  await modal.getByRole('button', { name: 'Supprimer 1 photo' }).click();
  await expect(page.getByTestId('remove-report')).toContainText('1 photo supprimée');
  expect(readdirSync(trash)).toEqual(['revient-1.jpg']);
  expect(readdirSync(join(sorted, 'Japon_2019'))).toHaveLength(6);
  await expect(page.getByText('Groupes mis de côté (1)')).toBeVisible();
  await expect(page.getByTestId('memory')).toContainText('Photos écartées retenues (1)');

  // Nouvelle sauvegarde : elle revient, sous un autre nom. Reconnue, à supprimer d'avance.
  await app.close();
  mkdirSync(join(phone, 'Sauvegarde 2'));
  copyFileSync(join(trash, 'revient-1.jpg'), join(phone, 'Sauvegarde 2', 'IMG_1.jpg'));
  await launch();
  await expect(page.getByRole('checkbox', { name: 'Déjà trié' }).first()).toBeChecked();
  await page.getByRole('button', { name: 'Analyser' }).click();
  await expect(tab()).toBeVisible({ timeout: 30_000 });
  await expect(cards()).toHaveCount(1);
  await expect(cards()).toContainText('Déjà supprimées avec Twin Pics');
  await expect(cards().locator('.photos .name')).toHaveText(['IMG_1.jpg']);
  await page.getByRole('button', { name: 'Trier les photos déjà écartées' }).click();
  const again = page.getByRole('dialog', { name: 'Trier les photos déjà écartées' });
  await again.getByRole('button', { name: 'Swipe' }).click();
  await expect(again.getByText('IMG_1.jpg')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('button', { name: /Supprimer 1 photo/ })).toBeVisible();
  // Rien n'est encore supprimé.
  expect(existsSync(join(phone, 'Sauvegarde 2', 'IMG_1.jpg'))).toBe(true);
});

test('appli PC : swipe avec les photos gardées à côté, annulation, oubli', async () => {
  await launch();
  for (const name of [/photos similaires/, /documents, tickets et mèmes/]) await page.getByRole('checkbox', { name }).uncheck();
  await page.getByRole('button', { name: 'Choisir un dossier de photos' }).click();
  await page.getByRole('checkbox', { name: 'Déjà trié' }).first().check();
  await page.getByRole('button', { name: 'Analyser' }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 30_000 });
  await tab().click();
  await page.getByRole('button', { name: 'Trier les photos déjà écartées' }).click();
  const sorter = page.getByRole('dialog', { name: 'Trier les photos déjà écartées' });
  await sorter.getByRole('button', { name: 'Swipe' }).click();
  await expect(sorter.getByTestId('kept-strip').getByRole('button')).toHaveCount(6);
  // Une photo gardée en grand : les flèches changent de photo, elles ne trient pas.
  await sorter.getByTestId('kept-strip').getByRole('button').first().click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(sorter.getByText('revient-1.jpg')).toBeVisible();
  await page.screenshot({ path: join(SHOTS, 'pc-deja-ecartees-swipe.png') });
  await page.keyboard.press('ArrowLeft');
  await expect(sorter.getByText('revient-2.jpg')).toBeVisible();
  await page.keyboard.press('ArrowLeft');

  await page.getByRole('button', { name: /Supprimer 2 photos/ }).click();
  const modal = page.getByRole('dialog', { name: 'Avant de supprimer' });
  await modal.getByRole('combobox', { name: 'Où vont les photos supprimées' }).selectOption('folder');
  await modal.getByRole('button', { name: 'Supprimer 2 photos' }).click();
  await expect(page.getByTestId('memory')).toContainText('Photos écartées retenues (2)');
  // Annuler : elles sont de nouveau là, et plus retenues.
  await page.getByTestId('remove-report').getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByTestId('memory')).toHaveCount(0);
  await expect(cards()).toHaveCount(1);
  expect(existsSync(join(phone, 'revient-1.jpg'))).toBe(true);
});
