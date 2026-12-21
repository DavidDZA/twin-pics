import { expect, test, type Page } from '@playwright/test';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { openPhotos, PHOTOS_DIR } from './photos';

/**
 * Photos par personne. Le dossier d'essai est dessiné : il n'a pas de vrais visages, et le modèle pèse 261 Mo. Les visages
 * sont donc posés directement en base, comme si l'analyse était déjà faite ; aucun modèle n'est chargé.
 *
 * Lou : 2021 (bébé, visage différent), 2023 et 2024 ; Jacques : 2023 et 2024, deux fois avec Lou ; un passant, deux fois.
 */
const LOU = { 0: 1 };
const BABY = { 0: 0.32, 3: 1 };
const JACQUES = { 1: 1 };
const PASSER = { 2: 1 };
const FACES: Record<string, Record<number, number>[]> = {
  'Vacances/plage.jpg': [LOU, JACQUES],
  'Vacances/montagne.jpg': [LOU, JACQUES],
  'Vacances/rafale-1.jpg': [LOU],
  'Animaux/chat.jpg': [LOU, PASSER],
  'Ratées/page.jpg': [JACQUES, PASSER],
  'Ratées/floue.jpg': [BABY],
  'Ratées/sombre.jpg': [BABY],
};
const YEARS: Record<string, number> = { 'Vacances/rafale-2.jpg': 2024, 'Vacances/plage-petite.jpg': 0, 'Animaux/chat.jpg': 2023, 'Ratées/page.jpg': 2023, 'Ratées/floue.jpg': 2021, 'Ratées/sombre.jpg': 2021, 'Ratées/noire-1.jpg': 2022, 'Ratées/noire-2.jpg': 2022 };

function rows() {
  const out: { photo: string; time?: number; faces: Record<number, number>[]; error?: string }[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(jpe?g|png)$/.test(e.name)) {
        const rel = relative(PHOTOS_DIR, p).replace(/\\/g, '/');
        const s = statSync(p);
        const year = YEARS[rel] ?? (rel.startsWith('Vacances/') ? 2024 : 0);
        out.push({
          photo: `${s.size}-${Math.floor(s.mtimeMs)}-${e.name}`,
          time: year ? new Date(year, 6, 14, 12).getTime() : undefined,
          faces: FACES[rel] ?? [],
          error: rel.endsWith('cassee.jpg') ? 'decode' : undefined,
        });
      }
    }
  };
  walk(PHOTOS_DIR);
  return out;
}

async function openPeople(page: Page) {
  const asked: string[] = [];
  page.on('request', (r) => /huggingface|hf\.co/.test(r.url()) && asked.push(r.url()));
  await page.goto('/');
  await expect(page.getByText('Choisis d’abord un dossier de photos.')).toBeVisible();
  await page.evaluate(
    (list) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('twin-pics');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('faces', 'readwrite');
          let n = 0;
          for (const r of list) {
            const faces = r.faces.map((axes) => {
              const emb = new Float32Array(512);
              for (const [i, x] of Object.entries(axes)) emb[Number(i)] = x as number;
              emb[100 + n++] = 0.4; // un détail propre à chaque photo
              const len = Math.hypot(...emb);
              return { x: 0.2, y: 0.2, w: 0.2, h: 0.2, score: 0.9, points: [], px: 200, emb: emb.map((v) => v / len) };
            });
            tx.objectStore('faces').put({ photo: r.photo, v: 1, time: r.time, width: 1600, height: 1200, faces, error: r.error });
          }
          tx.oncomplete = () => (open.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
      }),
    rows(),
  );
  await openPhotos(page, 'Voir par personne');
  await expect(page.getByTestId('faces-found')).toHaveText('11 visages trouvés dans 15 photos.');
  expect(asked).toEqual([]);
}

const ask = (page: Page) => page.getByTestId('ask');
const nameBox = (page: Page, i = 0) => ask(page).nth(i).getByLabel('Son nom');
const filter = (page: Page, who: string) => page.locator('.people-filter').getByRole('button', { name: new RegExp(`^${who}`) });

/** Lou (4 photos), puis Jacques (3). */
async function nameBoth(page: Page) {
  await expect(ask(page).first()).toContainText('4 photos');
  await nameBox(page).fill('Lou');
  await nameBox(page).press('Enter');
  await expect(ask(page).first()).toContainText('3 photos');
  // Le curseur est passé au visage suivant.
  await expect(nameBox(page)).toBeFocused();
  await page.keyboard.type('Jacques');
  await page.keyboard.press('Enter');
  await expect(ask(page)).toHaveCount(2);
}

test('nommer les visages, les plus fréquents d’abord ; enfant d’une autre année ; ignorer', async ({ page }) => {
  await openPeople(page);
  await expect(page.getByRole('button', { name: /Qui est-ce/ })).toHaveAttribute('aria-current', 'page');
  await expect(ask(page)).toHaveCount(4);
  await nameBoth(page);

  // Bébé en 2021 : pas assez ressemblante pour être reconnue seule, mais proposée.
  const baby = ask(page).filter({ hasText: '2021' });
  await expect(baby.getByText('C’est Lou ?')).toBeVisible();
  await baby.getByRole('button', { name: 'Oui' }).click();
  await expect(ask(page)).toHaveCount(1);

  // Le passant, ignoré, puis remis.
  await ask(page).getByRole('button', { name: 'Ignorer' }).click();
  await expect(page.getByText('Plus aucun visage fréquent à nommer.')).toBeVisible();
  await page.getByText('Visages ignorés (1)').click();
  await page.getByRole('button', { name: 'Remettre' }).click();
  await expect(ask(page)).toHaveCount(1);

  await page.locator('.fn-switch').getByRole('button', { name: 'Photos' }).click();
  await expect(filter(page, 'Lou')).toContainText('6');
  await expect(filter(page, 'Jacques')).toContainText('3');
});

test('filtrer par une ou plusieurs personnes, dossiers par année, visionneuse', async ({ page }, info) => {
  await openPeople(page);
  await nameBoth(page);
  await page.locator('.fn-switch').getByRole('button', { name: 'Photos' }).click();
  // Sans filtre : toutes les photos, années récentes d'abord.
  await expect(page.getByTestId('year').locator('strong')).toHaveText(['2024', '2023', '2022', '2021', 'Sans date']);

  await filter(page, 'Lou').click();
  await expect(page.getByTestId('album-count')).toHaveText('Avec Lou · 4 photos');
  await filter(page, 'Jacques').click();
  await expect(page.getByTestId('album-count')).toHaveText('Avec Lou et Jacques · 2 photos');
  await expect(page.getByTestId('year')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/personnes-${info.project.name}.png` });

  await page.getByTestId('year').click();
  await expect(page.getByRole('heading', { name: /juillet/ })).toBeVisible();
  await expect(page.getByTestId('album-photo')).toHaveCount(2);
  await page.getByTestId('album-photo').first().click();
  const viewer = page.getByRole('dialog');
  await expect(viewer.getByTestId('who')).toContainText('LouJacques');

  // Corriger : ce n'est pas Jacques. Les touches tapées dans le nom ne font pas changer de photo.
  const title = await viewer.locator('.name').innerText();
  await viewer.getByRole('button', { name: 'Jacques', exact: true }).click();
  await viewer.getByLabel('Son nom').press('ArrowRight');
  expect(await viewer.locator('.name').innerText()).toBe(title);
  await viewer.getByRole('button', { name: 'Ce n’est pas Jacques' }).click();
  await expect(viewer.getByTestId('who')).toContainText('LouSans nom');
  await viewer.getByRole('button', { name: 'Fermer' }).click();
  await expect(page.getByTestId('album-count')).toHaveText('Avec Lou et Jacques · 1 photo');

  // Retour aux années, filtre enlevé.
  await page.getByRole('button', { name: 'Toutes les années' }).click();
  await page.getByRole('button', { name: 'Enlever le filtre' }).click();
  await expect(page.getByTestId('year')).toHaveCount(5);
});

test('noms retenus, âge d’un enfant, deux noms réunis, personne oubliée puis annulée', async ({ page }) => {
  await openPeople(page);
  await nameBoth(page);
  await nameBox(page, 0).fill('Louise');
  await nameBox(page, 0).press('Enter');
  await expect(ask(page)).toHaveCount(1);
  // Un seul message à la fois, affiché une fois la réponse écrite.
  await expect(page.locator('.toast')).toHaveText(/Enregistré : Louise\./);

  // Nouvelle ouverture : les noms sont toujours là, on arrive sur les photos.
  await page.reload();
  await openPhotos(page, 'Voir par personne');
  await expect(page.locator('.people-filter .person')).toHaveCount(3);

  await filter(page, 'Lou ').or(filter(page, 'Lou\\d')).first().click();
  await page.getByRole('button', { name: 'Modifier Lou…' }).click();
  await page.getByLabel('Année de naissance').fill('2020');
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('year').first()).toContainText('4 ans');
  await page.getByRole('button', { name: 'Enlever le filtre' }).click();

  await filter(page, 'Louise').click();
  await page.getByRole('button', { name: 'Modifier Louise…' }).click();
  await page.getByLabel('Nom', { exact: true }).fill('lou');
  await expect(page.getByText('Lou existe déjà : les deux seront réunis.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.people-filter .person')).toHaveCount(2);

  await filter(page, 'Jacques').click();
  await page.getByRole('button', { name: 'Modifier Jacques…' }).click();
  await page.getByRole('button', { name: 'Oublier cette personne' }).click();
  await expect(page.locator('.people-filter .person')).toHaveCount(1);
  await page.locator('.toast', { hasText: 'Nom oublié : Jacques.' }).getByRole('button', { name: 'Annuler' }).click();
  await expect(page.locator('.people-filter .person')).toHaveCount(2);
});

test('modèle impossible à télécharger : message clair, retour au départ', async ({ page, context }) => {
  await context.route(/huggingface\.co|hf\.co/, (r) => r.abort());
  await page.goto('/');
  await openPhotos(page, 'Voir par personne');
  await expect(page.getByText('Le modèle des visages n’a pas pu être téléchargé ou préparé.')).toBeVisible({ timeout: 30_000 });
});

test('Arrêter pendant le téléchargement du modèle : retour au départ tout de suite', async ({ page, context }) => {
  await context.route(/huggingface\.co|hf\.co/, () => undefined);
  await page.goto('/');
  await openPhotos(page, 'Voir par personne');
  await expect(page.locator('.scan')).toBeVisible();
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Arrêter' }).click();
  await expect(page.getByText('Retrouve tes photos en double')).toBeVisible({ timeout: 5_000 });
});

test('« Qui est-ce ? » : un visage en grand, entouré ; ce n’est pas la même personne', async ({ page }, info) => {
  await openPeople(page);
  const card = ask(page).first();
  await expect(card).toContainText('4 photos');
  await expect(card).toContainText('Clique sur un visage pour voir sa photo en grand.');
  await card.getByRole('button', { name: 'Voir la photo en grand' }).first().click();
  const viewer = page.getByRole('dialog');
  await expect(viewer.locator('.name')).toContainText('1 / 4');
  // Le cadre entoure la même zone que la vignette : le visage va de 20 % à 40 % de la photo 4:3 (posé ainsi en base) ; un carré
  // centré, 1,52 fois le visage.
  const spot = viewer.getByTestId('face-spot');
  const img = viewer.locator('.viewer-body img');
  await expect(spot).toBeVisible();
  const [s, i] = [(await spot.boundingBox())!, (await img.boundingBox())!];
  const side = 1.52 * 0.2 * i.width;
  expect(Math.abs(s.width - side)).toBeLessThan(4);
  expect(Math.abs(s.height - side)).toBeLessThan(4);
  expect(Math.abs(s.x + s.width / 2 - (i.x + 0.3 * i.width))).toBeLessThan(4);
  expect(Math.abs(s.y + s.height / 2 - (i.y + 0.3 * i.height))).toBeLessThan(4);
  await page.screenshot({ path: `test-results/visage-en-grand-${info.project.name}.png` });

  // Le zoom emporte le cadre avec la photo.
  await viewer.getByRole('button', { name: 'Zoomer', exact: true }).click();
  await expect.poll(async () => (await spot.boundingBox())!.width).toBeGreaterThan(s.width * 1.3);
  await viewer.getByRole('button', { name: 'Photo entière' }).click();

  // Les flèches passent aux autres visages de la carte ; on en retire un.
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('.name')).toContainText('2 / 4');
  await viewer.getByRole('button', { name: 'Ce n’est pas la même personne' }).click();
  await expect(viewer.getByRole('button', { name: 'Remettre ce visage' })).toBeVisible();
  await viewer.getByRole('button', { name: 'Fermer' }).click();
  await expect(card.getByText('Retiré')).toHaveCount(1);

  // « Voir les 4 visages » : « Retirer » sous chacun, un clic sur le visage l'agrandit toujours.
  await card.getByRole('button', { name: 'Voir les 4 visages' }).click();
  await expect(card.getByRole('button', { name: 'Remettre' })).toHaveCount(1);
  await card.getByRole('button', { name: 'Retirer' }).first().click();
  await expect(card.getByText('Retiré')).toHaveCount(2);
  // Nommer : seuls les deux visages restants le sont.
  await nameBox(page).fill('Lou');
  await nameBox(page).press('Enter');
  await page.locator('.fn-switch').getByRole('button', { name: 'Photos' }).click();
  await expect(filter(page, 'Lou')).toContainText('2');
});
