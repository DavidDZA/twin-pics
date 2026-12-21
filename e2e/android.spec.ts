import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { join } from 'node:path';
import { PHOTOS_DIR } from './photos';

/**
 * L'interface de l'appli Android, sur le site avec une fausse galerie (`window.twinPicsAndroid`) : autorisation,
 * dossiers, analyse, tri, corbeille du téléphone (refusée, acceptée, annulée), bouton Retour. La vraie appli, sur un
 * téléphone simulé : `e2e-android/`.
 */

const SHOTS = join(import.meta.dirname, '..', 'test-results');

interface Fake {
  access: 'all' | 'some' | 'none';
  /** Réponse à la demande d'autorisation. */
  answer: 'all' | 'some' | 'none';
  /** L'utilisateur refuse la corbeille. */
  refuse: boolean;
  calls: string[];
  photos: { id: number; path: string; size: number; lastModified: number }[];
  /** Progression envoyée à la notification de l'analyse en arrière-plan. */
  notified?: { text: string; done: number; total: number }[];
  /** Mise à jour de l'interface : ce que dit le téléphone, et comment le lui faire dire. */
  update: { ready: boolean; store: boolean };
  updateChanged?: (s: { ready: boolean; store: boolean }) => void;
}

/** Toutes les photos du dossier d'essai, rangées comme sur un téléphone. */
function gallery() {
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  return walk(PHOTOS_DIR)
    .filter((f) => !f.endsWith('.mp4'))
    .map((file, i) => ({ id: i + 1, file, path: 'DCIM/' + file.slice(PHOTOS_DIR.length + 1).replaceAll('\\', '/'), size: fs.statSync(file).size, lastModified: 1_700_000_000_000 }));
}

/**
 * Faux moteur natif des modèles (0.13) : `ok` rend un vecteur tiré des couleurs du carré reçu (4 × 4 cases : deux copies
 * d'une photo ont le même) ; `fail` refuse le chargement (l'appli doit reprendre les modèles de la page).
 */
/** `chip` : le téléphone a choisi sa puce d'IA (NNAPI) et DINOv2 `fp32` (0.13.2). */
type FakeModels = 'ok' | 'fail' | 'chip' | 'hang' | 'tuning';

async function openPhone(page: Page, access: Fake['access'], answer: Fake['answer'] = 'all', models?: FakeModels) {
  const files = gallery();
  await page.route('**/_photo/*', (route) => {
    const f = files.find((x) => x.id === Number(route.request().url().split('/').pop()));
    return f ? route.fulfill({ body: fs.readFileSync(f.file), contentType: f.file.endsWith('.png') ? 'image/png' : 'image/jpeg' }) : route.fulfill({ status: 404 });
  });
  await page.addInitScript(
    ({ photos, access, answer, models }) => {
      const fake: Fake = { access, answer, refuse: false, calls: [], photos, update: { ready: false, store: false } };
      const gone = new Set<number>();
      Object.assign(window, { fakePhone: fake });
      window.twinPicsAndroid = {
        access: async () => fake.access,
        requestAccess: async () => (fake.access = fake.answer),
        list: async () => fake.photos.filter((p) => !gone.has(p.id)),
        trash: async (ids, trashed) => {
          fake.calls.push(`${trashed ? 'corbeille' : 'retour'} ${ids.length}`);
          if (!fake.refuse) for (const id of ids) if (trashed) gone.add(id); else gone.delete(id);
          return { cancelled: fake.refuse, missing: [] };
        },
        background: {
          start: (texts) => void fake.calls.push(`fond ${texts.title}`),
          progress: (text, done, total) => void (fake.notified ??= []).push({ text, done, total }),
          stop: (done) => void fake.calls.push(`fond fin ${done ? `${done.title} – ${done.text}` : 'arrêtée'}`),
        },
        openSettings: () => void fake.calls.push('réglages'),
        updates: {
          status: async () => fake.update,
          onChange: (fn) => ((fake.updateChanged = fn), () => undefined),
          confirm: () => void fake.calls.push('page ouverte'),
          apply: () => void fake.calls.push('mise à jour'),
        },
        models: models
          ? {
              load: async (kind, onBytes, onTune) => {
                fake.calls.push(`modèle ${kind}`);
                if (models === 'fail') throw new Error('pas de moteur');
                if (models === 'hang') return new Promise(() => undefined);
                onBytes(5_000_000, 24_000_000, false);
                onBytes(24_000_000, 24_000_000, false);
                if (models === 'tuning') {
                  // Les essais de vitesse de la première fois : 3 sur 9 pour DINOv2, 1 sur 3 pour MobileCLIP ; finis par le test.
                  onTune?.(kind === 'dino' ? 3 : 1, kind === 'dino' ? 9 : 3);
                  const w = window as unknown as { finishTuning?: (() => void)[] };
                  await new Promise<void>((r) => (w.finishTuning ??= []).push(r));
                  return { threads: 4 };
                }
                if (models === 'chip') return { threads: 4, dtype: kind === 'dino' ? 'fp32' : 'fp32', engine: 'nnapi', report: `fp32/nnapi 50 ms → fp32/nnapi` };
                return { threads: 4 };
              },
              embed: async (kind, data, side) => {
                fake.calls.push(`photo ${kind}`);
                const rgb = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
                const v: number[] = [];
                for (let cy = 0; cy < 4; cy++)
                  for (let cx = 0; cx < 4; cx++)
                    for (let c = 0; c < 3; c++) {
                      let sum = 0;
                      for (let y = (cy * side) / 4; y < ((cy + 1) * side) / 4; y += 8)
                        for (let x = (cx * side) / 4; x < ((cx + 1) * side) / 4; x += 8) sum += rgb[(y * side + x) * 3 + c];
                      v.push(sum);
                    }
                const n = Math.hypot(...v) || 1;
                return { vector: v.map((x) => x / n), ms: 42 };
              },
              release: async (kind) => void fake.calls.push(`libéré ${kind}`),
            }
          : undefined,
      };
    },
    { photos: files.map(({ id, path, size, lastModified }) => ({ id, path, size, lastModified })), access, answer, models },
  );
  await page.goto('/');
}

const set = (page: Page, v: Partial<Fake>) => page.evaluate((x) => Object.assign((window as unknown as { fakePhone: Fake }).fakePhone, x), v);
const calls = (page: Page) => page.evaluate(() => (window as unknown as { fakePhone: Fake }).fakePhone.calls);
const back = (page: Page) => page.evaluate(() => window.twinPicsBack!());
/** Décoche les deux recherches à modèle (cochées au premier lancement) : analyse rapide, sans téléchargement. */
const withoutModels = async (page: Page) => {
  for (const name of [/photos similaires/, /documents, tickets et mèmes/]) await page.getByRole('checkbox', { name }).uncheck();
};
const noScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test('première ouverture : autorisation, refus, photos choisies', async ({ page }, info) => {
  await openPhone(page, 'none', 'none');
  await expect(page.getByText('Tout se passe sur ton téléphone')).toBeVisible();
  // Rien de l'appli PC ni du site.
  await expect(page.getByRole('button', { name: 'Choisir un dossier de photos' })).toHaveCount(0);
  await expect(page.getByText('Télécharger l’appli PC')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Confidentialité' })).toHaveAttribute('href', /confidentialite\.html$/);
  // Recherches à modèle : cochées au premier lancement, comme sur PC.
  await expect(page.getByRole('checkbox', { name: /photos similaires/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /documents, tickets et mèmes/ })).toBeChecked();

  await page.getByRole('button', { name: 'Autoriser l’accès à mes photos' }).click();
  await expect(page.getByText('Twin Pics n’a pas accès à tes photos.')).toBeVisible();
  await page.getByRole('button', { name: 'Ouvrir les réglages' }).click();
  expect(await calls(page)).toContain('réglages');

  await set(page, { answer: 'some' });
  await page.getByRole('button', { name: 'Autoriser l’accès à mes photos' }).click();
  await expect(page.getByText('Twin Pics ne voit que les photos que tu as choisies.')).toBeVisible();
  await set(page, { answer: 'all' });
  await page.getByRole('button', { name: 'Changer les photos autorisées' }).click();
  await expect(page.getByText('Twin Pics ne voit que')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Analyser \d+ photos$/ })).toBeVisible();
  await page.screenshot({ path: join(SHOTS, `android-depart-${info.project.name}.png`), fullPage: true });
  await noScroll(page);
});

test('dossiers : décochés, retenus ; plus rien à analyser', async ({ page }, info) => {
  await openPhone(page, 'all');
  const total = page.getByRole('button', { name: /^Analyser/ });
  const before = Number((await total.textContent())!.match(/\d+/)![0]);
  // « Analyser » au-dessus de la liste des dossiers, fermée ou ouverte (0.12.4).
  const toggle = page.getByRole('button', { name: 'Dossiers : tous (4)' });
  const below = async () => expect((await toggle.boundingBox())!.y).toBeGreaterThan((await total.boundingBox())!.y + (await total.boundingBox())!.height - 1);
  // La première option (« Chercher aussi les photos similaires ») n'est pas collée à la liste (0.13.1).
  const option = page.locator('.option').first();
  const gap = async () => {
    const box = (await page.locator('.albums').boundingBox())!;
    expect((await option.boundingBox())!.y - (box.y + box.height)).toBeGreaterThanOrEqual(12);
  };
  await below();
  await gap();
  await toggle.click();
  await below();
  await gap();
  const list = page.getByTestId('albums');
  await expect(list.getByRole('listitem')).toHaveCount(4);
  expect((await list.boundingBox())!.y).toBeGreaterThan((await total.boundingBox())!.y);
  await page.screenshot({ path: join(SHOTS, `android-dossiers-${info.project.name}.png`), fullPage: true });
  await noScroll(page);
  await list.getByRole('checkbox', { name: /Animaux/ }).uncheck();
  await expect(total).toHaveText(`Analyser ${before - 2} photos`);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Dossiers : 3 sur 4' })).toBeVisible();
  await page.getByRole('button', { name: 'Dossiers : 3 sur 4' }).click();
  await page.getByRole('button', { name: 'Tout décocher' }).click();
  await expect(total).toBeDisabled();
  await page.getByRole('button', { name: 'Tout cocher' }).click();
  await expect(total).toHaveText(`Analyser ${before} photos`);
});

test('analyse, tri, corbeille du téléphone : refusée, acceptée, annulée', async ({ page }, info) => {
  await openPhone(page, 'all');
  await withoutModels(page);
  await page.getByRole('button', { name: /^Analyser/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 30_000 });
  // Analyse en arrière-plan (0.13.2) : service démarré puis arrêté, « Analyse terminée » avec le nombre de photos.
  const n = (await page.getByTestId('analyzed').innerText()).match(/\d+/)![0];
  expect((await calls(page)).filter((c) => c.startsWith('fond'))).toEqual([
    'fond Twin Pics analyse tes photos',
    `fond fin Analyse terminée – ${n} photos analysées. Ouvre Twin Pics pour trier.`,
  ]);
  // Progression de la notification : une par étape au moins, jamais une rafale (pas plus d'une toutes les 2 s par étape).
  const notified = (await page.evaluate(() => (window as unknown as { fakePhone: Fake }).fakePhone.notified)) ?? [];
  expect(notified.some((x) => /^Analyse des photos : \d+ \/ \d+$/.test(x.text) && x.total > 0)).toBe(true);
  expect(notified.length).toBeLessThan(15);
  await expect(page.getByText('1 photo HEIC (iPhone)')).toBeVisible();
  await noScroll(page);

  await page.getByRole('button', { name: /Supprimer toutes les copies exactes/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Avant de supprimer' });
  await expect(dialog.getByText('corbeille du téléphone')).toBeVisible();
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await page.screenshot({ path: join(SHOTS, `android-supprimer-${info.project.name}.png`) });

  // Refusé dans la fenêtre d'Android : on reste devant le récapitulatif, rien n'est compté.
  await set(page, { refuse: true });
  await dialog.getByRole('button', { name: 'Supprimer 2 photos' }).click();
  await expect(dialog.getByRole('button', { name: 'Supprimer 2 photos' })).toBeVisible();
  await expect(page.getByTestId('remove-report')).toHaveCount(0);

  await set(page, { refuse: false });
  await dialog.getByRole('button', { name: 'Supprimer 2 photos' }).click();
  const report = page.getByTestId('remove-report');
  await expect(report).toContainText('2 photos supprimées');
  await expect(report).toContainText('corbeille du téléphone pendant 30 jours');
  expect((await calls(page)).filter((c) => c.startsWith('corbeille'))).toEqual(['corbeille 2', 'corbeille 2']);

  // Annuler, refusé puis accepté.
  await set(page, { refuse: true });
  await report.getByRole('button', { name: 'Annuler' }).click();
  await expect(report.getByRole('button', { name: 'Annuler' })).toBeVisible();
  await set(page, { refuse: false });
  await report.getByRole('button', { name: 'Annuler' }).click();
  await expect(report).toContainText('2 photos remises à leur place.');
  await expect(page.getByRole('button', { name: /Supprimer toutes les copies exactes/ })).toBeVisible();
});

test('après une suppression, retour au départ : les nombres de photos sont à jour', async ({ page }) => {
  await openPhone(page, 'all');
  const total = page.getByRole('button', { name: /^Analyser/ });
  const before = Number((await total.textContent())!.match(/\d+/)![0]);
  await withoutModels(page);
  await total.click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /Supprimer toutes les copies exactes/ }).click();
  await page.getByRole('dialog', { name: 'Avant de supprimer' }).getByRole('button', { name: 'Supprimer 2 photos' }).click();
  await expect(page.getByTestId('remove-report')).toContainText('2 photos supprimées');
  // Bouton Retour d'Android : l'écran de départ relit la galerie.
  await back(page);
  await expect(page.getByRole('button', { name: `Analyser ${before - 2} photos` })).toBeVisible();
});

test('photo disparue entre la liste et la lecture : l’analyse continue', async ({ page }) => {
  await openPhone(page, 'all');
  await page.unroute('**/_photo/*');
  const files = gallery();
  const lost = files.find((f) => f.path.endsWith('montagne.jpg'))!.id;
  await page.route('**/_photo/*', (route) => {
    const id = Number(route.request().url().split('/').pop());
    return id === lost ? route.fulfill({ status: 404 }) : route.fulfill({ body: fs.readFileSync(files[id - 1].file) });
  });
  await withoutModels(page);
  await page.getByRole('button', { name: /^Analyser/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 30_000 });
  // La photo cassée du dossier d'essai, et celle qui a disparu.
  await expect(page.getByText('2 photos illisibles')).toBeVisible();
});

test('bouton Retour : visionneuse, tri, résultats, puis plus rien', async ({ page }) => {
  await openPhone(page, 'all');
  expect(await back(page)).toBe(false);
  await withoutModels(page);
  await page.getByRole('button', { name: /^Analyser/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Stats et badges' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await back(page)).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Trier les doublons' }).click();
  const sorter = page.getByRole('dialog', { name: 'Trier les doublons' });
  await sorter.getByRole('button', { name: 'Plein écran' }).first().click();
  await expect(page.getByTestId('zoom')).toBeVisible();
  expect(await back(page)).toBe(true);
  await expect(page.getByTestId('zoom')).toHaveCount(0);
  await expect(sorter).toBeVisible();
  expect(await back(page)).toBe(true);
  await expect(sorter).toHaveCount(0);
  expect(await back(page)).toBe(true);
  await expect(page.getByRole('button', { name: /^Analyser/ })).toBeVisible();
  expect(await back(page)).toBe(false);
});

test('moteur natif : les modèles calculés par le téléphone, rien de téléchargé par la page', async ({ page }) => {
  await openPhone(page, 'all', 'all', 'ok');
  // La page ne doit rien télécharger : tout appel à Hugging Face ferait échouer le test.
  const web: string[] = [];
  await page.route('https://huggingface.co/**', (route) => (web.push(route.request().url()), route.abort()));
  await expect(page.getByRole('checkbox', { name: /photos similaires/ })).toBeChecked();
  await page.getByRole('button', { name: /^Analyser/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Photos similaires calculées par le téléphone, sur 4 cœurs.')).toBeVisible();
  await expect(page.getByText('Photos inutiles reconnues par le téléphone, sur 4 cœurs.')).toBeVisible();
  await expect(page.getByTestId('similar-speed')).toHaveText(/42\sms par photo\./);
  await expect(page.getByTestId('clip-speed')).toHaveText(/42\sms par photo\./);
  expect(web).toEqual([]);
  const c = await calls(page);
  expect(c).toContain('modèle dino');
  expect(c).toContain('modèle clip');
  expect(c.filter((x) => x === 'photo clip').length).toBeGreaterThan(5);
  expect(c.filter((x) => x === 'photo dino').length).toBeGreaterThan(2);
  // Libérés à la fin de l'analyse.
  expect(c).toContain('libéré dino');
  expect(c).toContain('libéré clip');
  // Les copies exactes sont toujours là ; deux copies d'une photo ont le même vecteur.
  await expect(page.getByTestId('group').first()).toBeVisible();
});

test('moteur natif en panne : l’appli reprend les modèles de la page', async ({ page }) => {
  await openPhone(page, 'all', 'all', 'fail');
  const web: string[] = [];
  // Pas de réseau pour la page non plus : le modèle des photos similaires est signalé absent, l'analyse va au bout.
  await page.route('https://huggingface.co/**', (route) => (web.push(route.request().url()), route.abort()));
  await page.getByRole('checkbox', { name: /documents, tickets et mèmes/ }).uncheck();
  await page.getByRole('button', { name: /^Analyser/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 60_000 });
  expect(await calls(page)).toContain('modèle dino');
  expect(web.length).toBeGreaterThan(0);
  await expect(page.getByText('Le modèle n’a pas pu être téléchargé : pas de photos similaires cette fois.')).toBeVisible();
});

test('moteur natif : le téléphone a choisi sa puce d’IA et DINOv2 fp32 (0.13.2)', async ({ page }) => {
  await openPhone(page, 'all', 'all', 'chip');
  await page.route('https://huggingface.co/**', (route) => route.abort());
  await page.getByRole('button', { name: /^Analyser/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Photos similaires calculées par la puce d’IA du téléphone.')).toBeVisible();
  await expect(page.getByText('Photos inutiles reconnues par la puce d’IA du téléphone.')).toBeVisible();
  // Ce que le téléphone a essayé : gardé pour le dépannage.
  expect(await page.evaluate(() => localStorage.getItem('native-tuning-dino'))).toBe('fp32/nnapi 50 ms → fp32/nnapi');
  // Vecteurs nommés d'après la version choisie (fp32), jamais mélangés avec ceux du q8.
  const ids = await page.evaluate(async () => {
    const open = indexedDB.open('twin-pics');
    const db = await new Promise<IDBDatabase>((r) => (open.onsuccess = () => r(open.result)));
    const rows = await new Promise<{ embModel?: string }[]>((r) => {
      const req = db.transaction('photos').objectStore('photos').getAll();
      req.onsuccess = () => r(req.result);
    });
    return [...new Set(rows.map((x) => x.embModel).filter(Boolean))];
  });
  expect(ids).toEqual([expect.stringMatching(/fp32-natif$/)]);
});

test('moteur natif, première fois : les essais de vitesse se voient, plus de barre figée à 100 % (0.13.3)', async ({ page }) => {
  await openPhone(page, 'all', 'all', 'tuning');
  await page.route('https://huggingface.co/**', (route) => route.abort());
  await page.getByRole('button', { name: /^Analyser/ }).click();
  // Téléchargement fini (24 Mo / 24 Mo) : l'écran passe aux essais, avec leur avancée (3 + 1 sur 9 + 3).
  await expect(page.getByRole('heading', { name: 'Essais de vitesse du téléphone…' })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.scan .count')).toHaveText(/^4 \/ 12/);
  await expect(page.getByText('Une seule fois : le téléphone cherche sa façon la plus rapide')).toBeVisible();
  await expect(page.getByText(/Mo \/ /)).toHaveCount(0);
  // La notification le dit aussi.
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { fakePhone: Fake }).fakePhone.notified ?? [])).some((x) => x.text === 'Essais de vitesse du téléphone : 4 / 12')).toBe(true);
  await page.evaluate(() => (window as unknown as { finishTuning: (() => void)[] }).finishTuning.forEach((f) => f()));
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Photos similaires calculées par le téléphone, sur 4 cœurs.')).toBeVisible();
});

test('analyse arrêtée : le service d’arrière-plan s’arrête, pas de « Analyse terminée »', async ({ page }) => {
  await openPhone(page, 'all', 'all', 'hang');
  await page.getByRole('button', { name: /^Analyser/ }).click();
  // Les modèles ne se préparent jamais : l'analyse attend, avec la note sur l'écran éteint.
  await expect(page.getByText('Tu peux éteindre l’écran ou changer d’appli')).toBeVisible();
  await expect(page.getByText(/Préparation du modèle|Reconnaissance/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Arrêter' }).click();
  await expect(page.getByRole('button', { name: /^Analyser/ })).toBeVisible();
  expect((await calls(page)).filter((c) => c.startsWith('fond'))).toEqual(['fond Twin Pics analyse tes photos', 'fond fin arrêtée']);
});

test('nouvelle version de l’interface : annoncée sur la page de départ, installée d’un bouton (0.15)', async ({ page }) => {
  await openPhone(page, 'all');
  // La page confirme qu'elle marche : sans cela, le téléphone reviendrait à la version précédente.
  await expect.poll(() => calls(page)).toContain('page ouverte');
  await expect(page.getByText('Une nouvelle version est prête.')).toHaveCount(0);
  const say = (s: { ready: boolean; store: boolean }) => page.evaluate((x) => (window as unknown as { fakePhone: Fake }).fakePhone.updateChanged!(x), s);
  await say({ ready: true, store: false });
  await expect(page.getByText('Une nouvelle version est prête. Tes choix et l’analyse sont gardés.')).toBeVisible();
  await noScroll(page);
  await page.getByRole('button', { name: 'Mettre à jour' }).click();
  expect(await calls(page)).toContain('mise à jour');

  // Version qui a besoin de fonctions natives plus récentes : par le Play Store.
  await say({ ready: false, store: true });
  await expect(page.getByText('La prochaine version a besoin d’une mise à jour par le Play Store.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ouvrir le Play Store' })).toHaveAttribute('href', /io\.github\.daviddza\.twinpics$/);
});
