import { _android, expect, test, type AndroidDevice, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { join } from 'node:path';
import { PHOTOS_DIR } from '../e2e/photos';

/**
 * La vraie appli sur un téléphone simulé : autorisation d'Android, galerie, analyse dans la WebView, corbeille du
 * téléphone (fenêtre d'Android refusée, acceptée, annulée), bouton Retour, rotation. La page est pilotée par le
 * débogage de la WebView, les fenêtres d'Android par `uiautomator`.
 */

const PKG = 'io.github.daviddza.twinpics';
const APK = process.env.TP_APK ?? 'android/app/build/outputs/apk/debug/app-debug.apk';
const SHOTS = join(import.meta.dirname, '..', 'test-results');

const adb = (...args: string[]) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 32_000_000 });
const shell = (cmd: string) => adb('shell', cmd);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Appuie sur un bouton d'une fenêtre d'Android (texte ou identifiant). */
async function tapSystem(what: RegExp): Promise<void> {
  let xml = '';
  for (let i = 0; i < 30; i++) {
    try {
      shell('uiautomator dump /sdcard/ui.xml');
      xml = shell('cat /sdcard/ui.xml');
      // Téléphone simulé surchargé (« Pixel Launcher ne répond pas ») : on attend, la fenêtre voulue est dessous.
      if (/aerr_wait/.test(xml) && !what.test('aerr_wait')) {
        await tapSystem(/aerr_wait/);
        continue;
      }
      for (const node of xml.match(/<node [^>]*>/g) ?? []) {
        const get = (k: string) => new RegExp(`${k}="([^"]*)"`).exec(node)?.[1] ?? '';
        if (!what.test(get('text')) && !what.test(get('resource-id'))) continue;
        const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(get('bounds'));
        if (!b) continue;
        const [x1, y1, x2, y2] = b.slice(1).map(Number);
        shell(`input tap ${Math.round((x1 + x2) / 2)} ${Math.round((y1 + y2) / 2)}`);
        await sleep(1500);
        return;
      }
    } catch {
      // Écran en mouvement : nouvel essai.
    }
    await sleep(1000);
  }
  const seen = [...xml.matchAll(/(?:text|resource-id)="([^"]+)"/g)].map((m) => m[1]).join(' | ');
  throw new Error(`bouton d'Android introuvable : ${what} ; à l'écran : ${seen.slice(0, 1500)}`);
}

const screenshot = (name: string) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(join(SHOTS, name), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 32_000_000 }));
};

/** Images de la galerie d'Android (hors corbeille). */
const galleryCount = () => (shell('content query --uri content://media/external/images/media --projection _id').match(/^Row:/gm) ?? []).length;

/** L'appli est-elle au premier plan ? */
const inFront = () => /ResumedActivity.*io\.github\.daviddza\.twinpics/.test(shell('dumpsys activity activities'));

let device: AndroidDevice;

/** Une attente sans limite de Playwright : limitée, et nommée si elle échoue. */
function within<T>(ms: number, name: string, p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`trop long : ${name}`)), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

async function open(): Promise<Page> {
  shell(`am force-stop ${PKG}`);
  // La page de l'ancien processus doit avoir disparu, sinon on s'y connecterait.
  for (let i = 0; i < 20 && device.webViews().some((w) => w.pkg() === PKG); i++) await sleep(500);
  shell(`am start -W -n ${PKG}/.MainActivity`);
  const view = await device.webView({ pkg: PKG }, { timeout: 60_000 });
  const page = await within(60_000, 'connexion à la page', view.page());
  page.setDefaultTimeout(30_000);
  return page;
}

/** Recharge la page, en français (choix retenu, comme par l'utilisateur), avec d'autres réglages au besoin. */
async function inFrench(page: Page, settings: Record<string, string> = {}): Promise<void> {
  await page.evaluate((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    location.reload();
  }, { 'app-lang': 'fr', ...settings });
  await expect(page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ })).toBeVisible({ timeout: 30_000 });
}

test.beforeAll(async () => {
  [device] = await _android.devices();
  expect(device, 'aucun appareil').toBeTruthy();
  shell('settings put global hide_error_dialogs 1');
  shell('settings put system accelerometer_rotation 0');
  shell('rm -rf /sdcard/DCIM /sdcard/Pictures/Mes');
  shell('mkdir -p /sdcard/DCIM');
  for (const dir of fs.readdirSync(PHOTOS_DIR)) adb('push', join(PHOTOS_DIR, dir), '/sdcard/DCIM/');
  shell('content call --uri content://media --method scan_volume --arg external_primary');
  for (let i = 0; i < 30 && galleryCount() < 14; i++) await sleep(1000);
});

test.beforeEach(() => {
  try {
    adb('uninstall', PKG);
  } catch {
    // Pas encore installée.
  }
  adb('install', '-r', APK);
});

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) {
    screenshot(`android-echec-${info.retry}.png`);
    const log = adb('logcat', '-d', '-t', '300', '*:E');
    fs.writeFileSync(join(SHOTS, `android-logcat-${info.retry}.txt`), log);
  }
});

test.afterAll(async () => {
  await device?.close();
});

test('autorisation, analyse, corbeille du téléphone, bouton Retour, rotation', async () => {
  // Les notifications de l'analyse en arrière-plan (0.13.2) : autorisées d'avance, leur demande est essayée plus bas.
  shell(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
  const total = galleryCount();
  const page = await open();
  await page.getByRole('button', { name: /Autoriser l’accès|Allow access/ }).click();
  await tapSystem(/permission_allow_all_button|permission_allow_button|^Allow all$/);
  const analyze = page.getByRole('button', { name: /^(Analyser|Analyze) \d+ photos$/ });
  await expect(analyze).toBeVisible({ timeout: 30_000 });
  screenshot('android-depart.png');

  // Sans les modèles (décochés, comme par l'utilisateur) : ils ont leur propre essai, plus bas.
  await inFrench(page, { 'opt-similar': 'false', 'opt-junk-model': 'false' });
  await page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 120_000 });
  screenshot('android-resultats.png');

  // Les barres d'Android ne cachent rien : la page ne commence pas sous la barre d'état, rien ne déborde.
  const size = await page.evaluate(() => ({ h: window.innerHeight * devicePixelRatio, screen: window.screen.height * devicePixelRatio, wide: document.documentElement.scrollWidth - window.innerWidth }));
  expect(size.wide).toBeLessThanOrEqual(0);
  expect(size.h).toBeLessThan(size.screen);

  // Miniatures et photos d'origine lues dans la galerie.
  await page.getByRole('button', { name: 'Trier les doublons' }).click();
  const sorter = page.getByRole('dialog', { name: 'Trier les doublons' });
  await expect.poll(() => sorter.locator('img').first().evaluate((i: HTMLImageElement) => i.src.includes('/_photo/') && i.naturalWidth)).toBeTruthy();
  // Rotation fixée à la main (sans le capteur) ; le téléphone simulé peut mettre plus de 5 s à tourner (échec du 03/12).
  shell('settings put system accelerometer_rotation 0');
  shell('settings put system user_rotation 1');
  await expect.poll(() => page.evaluate(() => window.innerWidth > window.innerHeight), { timeout: 20_000 }).toBe(true);
  screenshot('android-paysage.png');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  shell('settings put system user_rotation 0');
  await expect.poll(() => page.evaluate(() => window.innerWidth < window.innerHeight), { timeout: 20_000 }).toBe(true);
  // Bouton Retour : le tri se ferme, l'appli reste.
  shell('input keyevent KEYCODE_BACK');
  await expect(sorter).toHaveCount(0);

  // Corbeille du téléphone : refusée, puis acceptée.
  await page.getByRole('button', { name: /Supprimer toutes les copies exactes/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Avant de supprimer' });
  const confirm = dialog.getByRole('button', { name: 'Supprimer 2 photos' });
  await confirm.click();
  await sleep(2000);
  screenshot('android-corbeille.png');
  await tapSystem(/^(Deny|Don.t allow|Cancel)$/i);
  await expect(confirm).toBeVisible();
  expect(galleryCount()).toBe(total);
  await confirm.click();
  await tapSystem(/^Allow$|^Move to trash$/i);
  const report = page.getByTestId('remove-report');
  await expect(report).toContainText('2 photos supprimées');
  expect(galleryCount()).toBe(total - 2);

  // Annuler : Android redemande, les photos reviennent à leur place.
  await report.getByRole('button', { name: 'Annuler' }).click();
  await tapSystem(/^Allow$|^Restore$/i);
  await expect(report).toContainText('2 photos remises à leur place.');
  expect(galleryCount()).toBe(total);

  expect(inFront()).toBe(true);
  // Retour : résultats → départ → arrière-plan, sans perdre la page.
  shell('input keyevent KEYCODE_BACK');
  await expect(page.getByRole('button', { name: /^Analyser/ })).toBeVisible();
  shell('input keyevent KEYCODE_BACK');
  // Vu du côté d'Android : Playwright fait croire à la page qu'elle est toujours visible.
  await expect.poll(() => inFront(), { timeout: 15_000 }).toBe(false);
  expect(await page.getByRole('button', { name: /^Analyser/ }).count()).toBe(1);

  // Pour information : la carte graphique dans la WebView de cet appareil.
  const gpu = await page.evaluate(async () => {
    const g = (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
    const a = await g?.requestAdapter();
    // Page isolée (en-têtes COOP et COEP posés par MainActivity, 0.12.4) : ONNX Runtime calculerait alors sur plusieurs cœurs.
    const isolated = `isolée ${self.crossOriginIsolated} ; SharedArrayBuffer ${typeof SharedArrayBuffer !== 'undefined'}`;
    return `${navigator.userAgent.match(/Chrome\/\d+/)?.[0]} ; WebGPU ${g ? (a ? `oui, f16 ${a.features.has('shader-f16')}` : 'sans carte') : 'non'} ; mémoire ${(navigator as { deviceMemory?: number }).deviceMemory} Go ; ${navigator.hardwareConcurrency} cœurs ; ${isolated}`;
  });
  console.log(`::notice title=WebView::${gpu}`);
});

test('les deux modèles sur le moteur natif du téléphone (0.13), puis dans la page pour comparer', async () => {
  test.skip(!process.env.E2E_MODELE, 'télécharge les modèles : E2E_MODELE=1');
  test.setTimeout(1_200_000);
  for (const p of ['READ_MEDIA_IMAGES', 'ACCESS_MEDIA_LOCATION', 'POST_NOTIFICATIONS']) shell(`pm grant ${PKG} android.permission.${p}`);
  const page = await open();
  await inFrench(page, { 'opt-similar': 'true', 'opt-junk-model': 'true' });
  await page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ }).click();
  // Première fois : téléchargement, puis le téléphone essaie chaque façon de calculer (0.13.2, ModelsPlugin.tune).
  // 0.13.3 : ces essais se voient (avant, la barre restait figée à « 199 Mo / 199 Mo ») ; « Arrêter » au milieu puis
  // relancer : ils reprennent où ils en étaient, sans retélécharger (avant : téléchargement repris de zéro, ou
  // « Préparation du modèle » sans fin ; essai de l'utilisateur, 03/12/2026).
  const tuningTitle = page.getByRole('heading', { name: 'Essais de vitesse du téléphone…' });
  const count = page.locator('.scan .count');
  const doneTrials = async () => Number(/^(\d+)\s*\//.exec((await count.innerText()).trim())?.[1] ?? -1);
  await expect(tuningTitle).toBeVisible({ timeout: 600_000 });
  await expect.poll(doneTrials, { timeout: 300_000 }).toBeGreaterThanOrEqual(2);
  const before = await doneTrials();
  screenshot('android-essais.png');
  await page.getByRole('button', { name: 'Arrêter' }).click();
  const restart = Date.now();
  await page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ }).click();
  // Les titres de l'écran d'analyse, notés au fil de la relance.
  await page.evaluate(() => {
    const seen = ((window as unknown as { seenTitles: string[] }).seenTitles = [] as string[]);
    new MutationObserver(() => {
      const h = document.querySelector('.scan h2')?.textContent;
      if (h && seen[seen.length - 1] !== h) seen.push(h);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 600_000 });
  const titles = await page.evaluate(() => (window as unknown as { seenTitles: string[] }).seenTitles);
  console.log(`::notice title=Essais repris::${before} essais faits avant « Arrêter » ; relance finie en ${Math.round((Date.now() - restart) / 1000)} s ; écrans : ${titles.join(' → ')}`);
  expect(titles).not.toContain('Téléchargement du modèle…');
  console.log(`::notice title=Modèles::${await page.locator('.scan-info').innerText()}`);
  for (const kind of ['dino', 'clip']) {
    const tuning = await page.evaluate((k) => localStorage.getItem(`native-tuning-${k}`), kind);
    console.log(`::notice title=Essais ${kind}::${tuning}`);
    // Chaque façon a été essayée, une a été choisie.
    expect(tuning).toMatch(/\/cpu \d+ ms.*\/xnnpack.*\/nnapi.*→ \w+\/(cpu|xnnpack|nnapi)$/);
  }
  // Le moteur natif, pas la page : sinon « par le processeur » (un cœur par modèle).
  await expect(page.getByText(/Photos similaires calculées par le téléphone, sur \d+ cœurs?\./)).toBeVisible();
  await expect(page.getByText(/Photos inutiles reconnues par le téléphone, sur \d+ cœurs?\./)).toBeVisible();
  // MobileCLIP bien préparé par le moteur natif : la page de texte est un document, comme dans la page.
  await page.locator('.fn-switch').getByRole('button', { name: /Photos inutiles/ }).click();
  await expect(page.getByTestId('group').filter({ hasText: 'page.jpg' })).toContainText('Document');
  await page.locator('.fn-switch').getByRole('button', { name: /Doublons/ }).click();
  // DINOv2 bien préparé : la rafale d'essai ressemble à environ 87 %, comme dans la page (ressemblance minimale abaissée,
  // comme dans les tests du site).
  const burst = async () => {
    await page.getByText('Réglages de la détection').click();
    await page.locator('.slider', { hasText: 'ressemblance minimale' }).locator('input').fill('80');
    await page.getByRole('tab', { name: /Similaires/ }).click();
    const group = page.getByTestId('group').first();
    await expect(group.locator('li.best .name')).toHaveText('rafale-1.jpg');
    return (await group.getByText(/ressemble à \d+ %/).first().innerText()).trim();
  };
  const nativeBurst = await burst();

  // Comparaison, sur le même téléphone et les mêmes photos : les modèles de la page (forcés). Leurs vecteurs ont un autre
  // nom que ceux du moteur natif : tout est recalculé.
  await inFrench(page, { 'model-device': 'wasm' });
  await page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ }).click();
  await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 420_000 });
  await expect(page.getByText(/Photos similaires calculées par le processeur/)).toBeVisible();
  console.log(`::notice title=Page (comparaison)::${await page.locator('.scan-info').innerText()}`);
  console.log(`::notice title=Rafale::moteur natif : ${nativeBurst} ; page : ${await burst()}`);
});

/** Notifications de l'appli : la progression de l'analyse (`android.progress`), « Analyse terminée ». */
function notifications(): { progress?: number; max?: number; done: boolean; service: boolean } {
  const records = shell('dumpsys notification --noredact').split(/NotificationRecord\(/).filter((r) => r.includes(`pkg=${PKG}`));
  const service = records.find((r) => /android\.progressMax=Integer \(\d+\)/.test(r) || /id=1 /.test(r));
  const num = (re: RegExp) => (service && re.exec(service) ? Number(re.exec(service)![1]) : undefined);
  return {
    progress: num(/android\.progress=Integer \((\d+)\)/),
    max: num(/android\.progressMax=Integer \((\d+)\)/),
    done: records.some((r) => r.includes('Analyse terminée')),
    service: /isForeground=true/.test(shell(`dumpsys activity services ${PKG}/.AnalysisService`)),
  };
}

test('analyse en arrière-plan : écran éteint, appli quittée, elle continue (0.13.2)', async () => {
  test.setTimeout(600_000);
  const COPIES = 1500;
  for (const p of ['READ_MEDIA_IMAGES', 'ACCESS_MEDIA_LOCATION']) shell(`pm grant ${PKG} android.permission.${p}`);
  // Beaucoup de photos (copies d'une petite photo) : une analyse assez longue pour quitter l'appli en cours de route.
  shell(`mkdir -p /sdcard/DCIM/Fond && i=0; while [ $i -lt ${COPIES} ]; do cp /sdcard/DCIM/Vacances/plage.jpg /sdcard/DCIM/Fond/p$i.jpg; i=$((i+1)); done`);
  shell('content call --uri content://media --method scan_volume --arg external_primary');
  try {
    for (let i = 0; i < 120 && galleryCount() < COPIES; i++) await sleep(1000);
    const page = await open();
    await inFrench(page, { 'opt-similar': 'false', 'opt-junk-model': 'false' });
    await page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ }).click();
    // Première analyse : Android demande d'autoriser les notifications (une seule fois).
    await tapSystem(/permission_allow_button/);
    await expect(page.getByText('Tu peux éteindre l’écran ou changer d’appli')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Analyse des photos…' })).toBeVisible({ timeout: 60_000 });
    // Service au premier plan et sa notification, avec la progression.
    await expect.poll(() => notifications().service, { timeout: 15_000 }).toBe(true);
    await expect.poll(() => notifications().progress ?? 0, { timeout: 30_000 }).toBeGreaterThan(0);
    const before = notifications();
    // L'utilisateur quitte l'appli et éteint l'écran ; le téléphone, débranché, passe en veille profonde (Doze).
    shell('input keyevent KEYCODE_HOME');
    shell('input keyevent KEYCODE_SLEEP');
    try {
      shell('dumpsys battery unplug');
      shell('dumpsys deviceidle force-idle');
    } catch {
      // Veille profonde refusée : l'essai reste valable écran éteint.
    }
    await sleep(30_000);
    const after = notifications();
    console.log(
      `::notice title=Arrière-plan::avant : ${before.progress} / ${before.max} ; 30 s plus tard, écran éteint et appli quittée : ${after.done ? 'analyse terminée' : `${after.progress} / ${after.max}`}`,
    );
    expect(after.done || (after.progress ?? 0) > (before.progress ?? 0)).toBe(true);
    // Retour dans l'appli : les résultats, plus de service ni de notification.
    try {
      shell('dumpsys deviceidle unforce');
      shell('dumpsys battery reset');
    } catch {
      // Rien à défaire.
    }
    shell('input keyevent KEYCODE_WAKEUP');
    shell('wm dismiss-keyguard');
    shell(`am start -n ${PKG}/.MainActivity`);
    await expect(page.getByTestId('analyzed')).toBeVisible({ timeout: 300_000 });
    await expect.poll(() => notifications().service, { timeout: 15_000 }).toBe(false);
    await expect.poll(() => notifications().done, { timeout: 15_000 }).toBe(false);
  } finally {
    shell('rm -rf /sdcard/DCIM/Fond');
    shell('content call --uri content://media --method scan_volume --arg external_primary');
  }
});
