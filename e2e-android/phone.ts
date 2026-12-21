/**
 * Le téléphone simulé des essais (`adb`) : installer et ouvrir l'appli, ses photos, les fenêtres d'Android
 * (`uiautomator`). La page est pilotée par le débogage de la WebView.
 */
import { _android, expect, test, type AndroidDevice, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { join } from 'node:path';
import { PHOTOS_DIR } from '../e2e/photos';

export const PKG = 'io.github.daviddza.twinpics';
const APK = process.env.TP_APK ?? 'android/app/build/outputs/apk/debug/app-debug.apk';
const SHOTS = join(import.meta.dirname, '..', 'test-results');

export const adb = (...args: string[]) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 32_000_000 });
export const shell = (cmd: string) => adb('shell', cmd);
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Appuie sur un bouton d'une fenêtre d'Android (texte ou identifiant). */
export async function tapSystem(what: RegExp): Promise<void> {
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

export const screenshot = (name: string) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(join(SHOTS, name), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 32_000_000 }));
};

/** Images de la galerie d'Android (hors corbeille). */
export const galleryCount = () => (shell('content query --uri content://media/external/images/media --projection _id').match(/^Row:/gm) ?? []).length;

/** L'appli est-elle au premier plan ? */
export const inFront = () => /ResumedActivity.*io\.github\.daviddza\.twinpics/.test(shell('dumpsys activity activities'));

let device: AndroidDevice;

/** Une attente sans limite de Playwright : limitée, et nommée si elle échoue. */
function within<T>(ms: number, name: string, p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`trop long : ${name}`)), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** Ouvre l'appli à neuf ; `extra` : options de `am start`. */
export async function open(extra = ''): Promise<Page> {
  shell(`am force-stop ${PKG}`);
  // La page de l'ancien processus doit avoir disparu, sinon on s'y connecterait.
  for (let i = 0; i < 20 && device.webViews().some((w) => w.pkg() === PKG); i++) await sleep(500);
  shell(`am start -W -n ${PKG}/.MainActivity ${extra}`);
  const view = await device.webView({ pkg: PKG }, { timeout: 60_000 });
  const page = await within(60_000, 'connexion à la page', view.page());
  page.setDefaultTimeout(30_000);
  return page;
}

/** Recharge la page, en français (choix retenu, comme par l'utilisateur), avec d'autres réglages au besoin. */
export async function inFrench(page: Page, settings: Record<string, string> = {}): Promise<void> {
  await page.evaluate((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    location.reload();
  }, { 'app-lang': 'fr', ...settings });
  await expect(page.getByRole('button', { name: /^Analyser [\d\s]+ photos$/ })).toBeVisible({ timeout: 30_000 });
}

/** Photos d'essai dans la galerie, appli installée à neuf avant chaque essai ; à appeler une fois par fichier. */
export function usePhone(): void {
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
}
