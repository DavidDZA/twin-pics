import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { BACKUP_DIR, SORTED_DIR } from './photos';

/** Photos déjà écartées sur le site (téléphone et PC) : un dossier « Déjà trié », la sauvegarde d'un téléphone, le tri. */
const SHOTS = join(import.meta.dirname, '..', 'test-results');

test('photos déjà écartées : dossier « Déjà trié », sortie, tri', async ({ page }, info) => {
  await page.goto('/');
  for (const name of [/photos similaires/, /documents, tickets et mèmes/]) await page.getByRole('checkbox', { name }).uncheck();
  await page.getByTestId('folder-input').setInputFiles(SORTED_DIR);
  // Un seul dossier : rien à comparer, pas de case.
  await expect(page.getByRole('checkbox', { name: 'Déjà trié' })).toHaveCount(0);
  await page.getByTestId('folder-input').setInputFiles(BACKUP_DIR);
  await page.getByTestId('folders').locator('li', { hasText: 'Nos photos' }).getByRole('checkbox', { name: 'Déjà trié' }).check();
  await page.screenshot({ path: join(SHOTS, `${info.project.name}-deja-trie.png`), fullPage: true });
  await page.getByRole('button', { name: 'Analyser' }).click();
  await expect(page.getByTestId('analyzed')).toHaveText('8 photos analysées.', { timeout: 30_000 });

  await page.locator('.fn-switch').getByRole('button', { name: /Déjà écartées/ }).click();
  const card = page.getByTestId('group');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Nos photos/Japon');
  await expect(card.getByTestId('kept-strip').getByRole('button')).toHaveCount(4);
  await page.screenshot({ path: join(SHOTS, `${info.project.name}-deja-ecartees.png`), fullPage: true });

  await page.getByRole('button', { name: 'Trier les photos déjà écartées' }).click();
  const sorter = page.getByRole('dialog', { name: 'Trier les photos déjà écartées' });
  // Téléphone : swipe par défaut ; PC : grille.
  if (info.project.name === 'pc') await sorter.getByRole('button', { name: 'Swipe' }).click();
  await expect(sorter.getByText('revient-1.jpg')).toBeVisible();
  await page.screenshot({ path: join(SHOTS, `${info.project.name}-deja-ecartees-swipe.png`) });
  await sorter.getByRole('button', { name: /Je jette/ }).click();
  await expect(sorter.getByText('revient-2.jpg')).toBeVisible();
  await sorter.getByRole('button', { name: /Je garde/ }).click();
  // La photo gardée est mise de côté ; l'autre attend la suppression (le site ne supprime pas).
  await expect(page.getByTestId('sort-progress')).toHaveText('Triées : 1 photo sur 1');
  await expect(page.getByRole('button', { name: /Supprimer 1 photo/ })).toBeVisible();
});
