import { describe, expect, it } from 'vitest';
import { modelWorkers, PhotoProgress } from '../src/analysis/pool';
import { gpuDtype } from '../src/analysis/model';
import { shortTime } from '../src/i18n';

/**
 * La reconnaissance (modèles), 0.12.4 : progression en photos au total fixe, nombre de workers par modèle, carte
 * graphique sans demi-précision, vitesse affichée.
 */

describe('PhotoProgress : progression de la reconnaissance', () => {
  it('100 photos toutes relues pour les modèles : 0 / 100 dès le départ, jamais un total qui grandit', () => {
    // Le cas du téléphone (02/12/2026) : modèles pas prêts pendant l'analyse, tout est relu après.
    // Avant la 0.12.4 : 1/10, 10/25, 20/40… 100/100.
    const p = new PhotoProgress();
    const keys = Array.from({ length: 100 }, (_, i) => `p${i}`);
    for (const k of keys) p.start(k); // annoncées avant la relecture
    expect([p.done, p.total]).toEqual([0, 100]);
    const seen: number[] = [];
    for (const k of keys) {
      p.start(k); // DINOv2
      p.start(k); // MobileCLIP
      p.end(k); // relecture faite
      p.end(k);
      seen.push(p.total);
      p.end(k);
    }
    expect(new Set(seen)).toEqual(new Set([100]));
    expect([p.done, p.total]).toEqual([100, 100]);
  });

  it('une photo vue par les deux modèles compte une fois, finie quand les deux ont fini', () => {
    const p = new PhotoProgress();
    p.start('a');
    p.start('a');
    p.end('a');
    expect([p.done, p.total]).toEqual([0, 1]);
    p.end('a');
    expect([p.done, p.total]).toEqual([1, 1]);
  });

  it('finie pour un modèle pendant l’analyse, relue pour l’autre ensuite : de nouveau à faire, sans compter deux fois', () => {
    const p = new PhotoProgress();
    p.start('a'); // MobileCLIP pendant l'analyse
    p.end('a');
    p.start('b');
    p.end('b');
    expect([p.done, p.total]).toEqual([2, 2]);
    p.start('a'); // relue pour DINOv2
    expect([p.done, p.total]).toEqual([1, 2]);
    p.end('a');
    expect([p.done, p.total]).toEqual([2, 2]);
  });

  it('photo illisible à la relecture : comptée finie, la barre va au bout', () => {
    const p = new PhotoProgress();
    p.start('a');
    p.start('b');
    p.end('a'); // fichier disparu : rien envoyé aux modèles
    p.start('b');
    p.end('b');
    p.end('b');
    expect([p.done, p.total]).toEqual([2, 2]);
  });
});

describe('modelWorkers : workers par modèle', () => {
  it('carte graphique : un seul, partout', () => {
    expect(modelWorkers('webgpu', false, 16, 12)).toBe(1);
    expect(modelWorkers('webgpu', true, 8, 8)).toBe(1);
  });

  it('processeur du PC : deux', () => {
    expect(modelWorkers('wasm', false, undefined, undefined)).toBe(2);
  });

  it('téléphone : un, deux à partir de 8 Go et 8 cœurs (mémoire inconnue : un)', () => {
    expect(modelWorkers('wasm', true, 4, 8)).toBe(1);
    expect(modelWorkers('wasm', true, 8, 4)).toBe(1);
    expect(modelWorkers('wasm', true, undefined, 8)).toBe(1);
    expect(modelWorkers('wasm', true, 8, 8)).toBe(2);
  });

  it('téléphone à page isolée : un seul, ONNX Runtime calcule déjà sur plusieurs cœurs', () => {
    expect(modelWorkers('wasm', true, 8, 8, true)).toBe(1);
  });
});

describe('gpuDtype : précision sur la carte graphique', () => {
  it('demi-précision si elle la calcule, sinon pleine précision (plus de repli sur le processeur)', () => {
    expect(gpuDtype(new Set(['shader-f16', 'timestamp-query']))).toBe('fp16');
    expect(gpuDtype(new Set(['timestamp-query']))).toBe('fp32');
    expect(gpuDtype(new Set())).toBe('fp32');
  });

  it('pas de carte graphique utilisable : le processeur', () => {
    expect(gpuDtype(null)).toBeNull();
    expect(gpuDtype(undefined)).toBeNull();
  });
});

describe('shortTime : vitesse par photo', () => {
  it('millisecondes sous la seconde, secondes à une décimale ensuite', () => {
    // Intl met une espace insécable fine entre le nombre et l'unité.
    const t = (ms: number, lang: string) => shortTime(ms, lang).replace(/\s/g, ' ');
    expect(t(850.4, 'fr')).toBe('850 ms');
    expect(t(1430, 'fr')).toBe('1,4 s');
    expect(t(1430, 'en')).toBe('1.4 sec');
    expect(t(12_600, 'fr')).toBe('13 s');
  });
});
