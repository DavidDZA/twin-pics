import { describe, expect, it } from 'vitest';
import { loadNative, NATIVE_IDS, NATIVE_SIDE, nativeId, nativeWorker, squareRgb, toBase64 } from '../src/lib/nativeModel';
import type { EmbedMessage } from '../src/lib/messages';
import type { NativeKind, NativeModels } from '../src/platform/bridge';
import { embedId } from '../src/lib/model';
import { clipId } from '../src/lib/junk';

/**
 * Moteur natif des modèles (appli Android, 0.13), côté page : la photo envoyée au téléphone (carré RVB de 256 px), le
 * « worker » qui lui confie les photos, le chargement et « Arrêter ». Le calcul lui-même : `ModelsTest.java`.
 */

/** Photo RGBA dont chaque pixel dit sa place : rouge = x, vert = y, bleu = 7, opacité 255. */
function ramp(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set([x % 256, y % 256, 7, 255], (y * width + x) * 4);
  return { data, width, height };
}

/** Un faux téléphone qui note ce qu'on lui demande. */
function fakePhone(opts: { fail?: boolean; failEmbed?: boolean; tuned?: { dtype: string; engine: string; report: string } } = {}) {
  const calls: string[] = [];
  let finishLoad: () => void = () => undefined;
  const api: NativeModels = {
    load: (kind, onBytes, onTune) => {
      calls.push(`load ${kind}`);
      onBytes(10, 100, false);
      onTune?.(2, 9);
      return new Promise((resolve, reject) => {
        finishLoad = () => (opts.fail ? reject(new Error('pas de réseau')) : resolve({ threads: 4, ...opts.tuned }));
      });
    },
    embed: async (kind, data, side) => {
      calls.push(`embed ${kind} ${side} ${atob(data).length}`);
      if (opts.failEmbed) throw new Error('cassé');
      return { vector: [0.6, 0.8], ms: 120 };
    },
    release: async (kind) => void calls.push(`release ${kind}`),
  };
  return { api, calls, finish: () => finishLoad() };
}

describe('squareRgb : la photo envoyée au téléphone', () => {
  it('petit côté de 256 px (fourni par l’analyse) : le carré central, sans retouche, en RVB', () => {
    const out = squareRgb(ramp(341, 256));
    expect(out.length).toBe(NATIVE_SIDE * NATIVE_SIDE * 3);
    // Décalage de (341 − 256) / 2 = 42 px : le premier pixel est (42, 0).
    expect([...out.subarray(0, 3)]).toEqual([42, 0, 7]);
    expect([...out.subarray(3, 6)]).toEqual([43, 0, 7]);
    // Dernier pixel : (297, 255), rouge 297 % 256.
    expect([...out.subarray(out.length - 3)]).toEqual([297 % 256, 255, 7]);
  });

  it('photo en hauteur : recadrée en haut et en bas', () => {
    const out = squareRgb(ramp(256, 400));
    expect([...out.subarray(0, 3)]).toEqual([0, 72, 7]);
  });

  it('photo plus petite : agrandie jusqu’à 256 px, sans tache (couleur unie gardée)', () => {
    const data = new Uint8ClampedArray(100 * 80 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([200, 100, 50, 255], i);
    const out = squareRgb({ data, width: 100, height: 80 });
    expect(out.length).toBe(256 * 256 * 3);
    expect(new Set(out.filter((_, i) => i % 3 === 0))).toEqual(new Set([200]));
    expect(new Set(out.filter((_, i) => i % 3 === 2))).toEqual(new Set([50]));
  });

  it('photo plus petite : un dégradé reste un dégradé (de gauche à droite)', () => {
    const out = squareRgb(ramp(64, 64));
    const reds = Array.from({ length: 256 }, (_, x) => out[(128 * 256 + x) * 3]);
    for (let x = 1; x < 256; x++) expect(reds[x]).toBeGreaterThanOrEqual(reds[x - 1]);
    expect(reds[0]).toBe(0);
    expect(reds[255]).toBe(63);
  });
});

describe('toBase64', () => {
  it('comme Node, même pour 196 Ko (un carré de 256 px)', () => {
    const bytes = new Uint8Array(256 * 256 * 3).map((_, i) => (i * 7919) % 256);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    expect(toBase64(new Uint8Array())).toBe('');
  });
});

describe('nativeWorker : les photos confiées au téléphone', () => {
  const ask = (kind: NativeKind, phone: ReturnType<typeof fakePhone>) =>
    new Promise<EmbedMessage>((resolve) => {
      const w = nativeWorker(phone.api, kind);
      w.onmessage = (e) => resolve(e.data as EmbedMessage);
      w.postMessage({ type: 'embed', id: 3, pixels: ramp(341, 256) }, []);
    });

  it('carré de 256 px envoyé, vecteur et temps rendus comme par un worker de la page', async () => {
    const phone = fakePhone();
    const msg = await ask('dino', phone);
    expect(phone.calls).toEqual([`embed dino 256 ${256 * 256 * 3}`]);
    expect(msg).toEqual({ type: 'vector', id: 3, vector: new Float32Array([0.6, 0.8]), ms: 120 });
  });

  it('calcul refusé : la photo est « failed », l’analyse continue', async () => {
    const msg = await ask('clip', fakePhone({ failEmbed: true }));
    expect(msg).toMatchObject({ type: 'failed', id: 3, error: 'cassé' });
  });

  it('fin de l’analyse : le modèle est libéré sur le téléphone', () => {
    const phone = fakePhone();
    nativeWorker(phone.api, 'clip').terminate();
    expect(phone.calls).toEqual(['release clip']);
  });
});

describe('loadNative', () => {
  it('modèle prêt : nom à part (jamais mélangé avec les vecteurs de la page), progression du téléchargement', async () => {
    const phone = fakePhone();
    const bytes: number[][] = [];
    const p = loadNative(phone.api, 'dino', (l, t) => bytes.push([l, t]), new AbortController().signal);
    phone.finish();
    const m = await p;
    expect(m).toMatchObject({ id: NATIVE_IDS.dino, device: 'native', threads: 4 });
    expect(bytes).toEqual([[10, 100]]);
    expect(NATIVE_IDS.dino).not.toBe(embedId('q8'));
    expect(NATIVE_IDS.clip).not.toBe(clipId('fp32'));
  });

  it('version et façon choisies par le téléphone (0.13.2) : vecteurs nommés d’après la version, essais gardés', async () => {
    const store = new Map<string, string>();
    Object.assign(globalThis, { localStorage: { setItem: (k: string, v: string) => store.set(k, v), getItem: (k: string) => store.get(k) ?? null } });
    try {
      const phone = fakePhone({ tuned: { dtype: 'fp32', engine: 'nnapi', report: 'q8/cpu 600 ms ; fp32/nnapi 150 ms → fp32/nnapi' } });
      const p = loadNative(phone.api, 'dino', () => undefined, new AbortController().signal);
      phone.finish();
      const m = await p;
      expect(m).toMatchObject({ id: nativeId('dino', 'fp32'), engine: 'nnapi' });
      expect(store.get('native-tuning-dino')).toBe('q8/cpu 600 ms ; fp32/nnapi 150 ms → fp32/nnapi');
    } finally {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  it('essais de vitesse du téléphone (0.13.3) : leur avancée arrive à la page', async () => {
    const phone = fakePhone();
    const steps: number[][] = [];
    const p = loadNative(phone.api, 'dino', () => undefined, new AbortController().signal, (done, total) => steps.push([done, total]));
    phone.finish();
    await p;
    expect(steps).toEqual([[2, 9]]);
  });

  it('nativeId : un nom par version, jamais celui de la page', () => {
    expect(nativeId('dino', undefined)).toBe(NATIVE_IDS.dino);
    expect(nativeId('dino', 'q8')).toBe(NATIVE_IDS.dino);
    expect(nativeId('clip', 'fp32')).toBe(NATIVE_IDS.clip);
    expect(nativeId('dino', 'fp32')).not.toBe(NATIVE_IDS.dino);
    expect(nativeId('dino', 'fp32')).not.toBe(embedId('fp32'));
  });

  it('« Arrêter » pendant le téléchargement : coupé sur le téléphone, AbortError', async () => {
    const phone = fakePhone();
    const stop = new AbortController();
    const p = loadNative(phone.api, 'clip', () => undefined, stop.signal);
    stop.abort();
    phone.finish();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(phone.calls).toEqual(['load clip', 'release clip']);
  });

  it('« Arrêter » pendant que le téléphone prépare le modèle : réponse immédiate, sans attendre la fin (0.13.2)', async () => {
    const phone = fakePhone();
    const stop = new AbortController();
    const p = loadNative(phone.api, 'dino', () => undefined, stop.signal);
    stop.abort();
    // `phone.finish()` jamais appelé : le téléphone n'a pas fini, l'analyse s'arrête quand même.
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(phone.calls).toEqual(['load dino', 'release dino']);
  });

  it('échec (pas de réseau…) : l’erreur remonte, l’analyse prend alors les modèles de la page', async () => {
    const phone = fakePhone({ fail: true });
    const p = loadNative(phone.api, 'dino', () => undefined, new AbortController().signal);
    phone.finish();
    await expect(p).rejects.toThrow('pas de réseau');
  });
});
