import { describe, expect, it } from 'vitest';
import { backgroundReporter, type BackgroundApi } from '../src/lib/background';
import { progressLine } from '../src/components/scanText';
import { T, bytes, num } from '../src/i18n';

/**
 * Analyse en arrière-plan sur Android (0.13.2) : ce que la page envoie à la notification du service au premier plan
 * (`AnalysisService.java`). Le service lui-même : téléphone simulé (`e2e-android`).
 */

function fakeService() {
  const sent: { text: string; done: number; total: number }[] = [];
  const api: BackgroundApi = {
    start: () => undefined,
    progress: (text, done, total) => void sent.push({ text, done, total }),
    stop: () => undefined,
  };
  return { api, sent };
}

describe('backgroundReporter : la progression dans la notification', () => {
  it('pas plus d’une fois toutes les 2 s pour une même étape', () => {
    const { api, sent } = fakeService();
    let now = 0;
    const report = backgroundReporter(api, (p) => `${p.phase} ${p.done}`, { now: () => now });
    for (let i = 1; i <= 100; i++) {
      now = i * 100; // une photo toutes les 100 ms, pendant 10 s
      report({ phase: 'analyze', done: i, total: 100 });
    }
    // 10 s / 2 s : 5 envois, le premier tout de suite.
    expect(sent.map((s) => s.done)).toEqual([1, 21, 41, 61, 81]);
    expect(sent.every((s) => s.total === 100)).toBe(true);
  });

  it('nouvelle étape : envoyée aussitôt', () => {
    const { api, sent } = fakeService();
    let now = 0;
    const report = backgroundReporter(api, (p) => p.phase, { now: () => now });
    report({ phase: 'analyze', done: 1, total: 10 });
    now = 10;
    report({ phase: 'analyze', done: 2, total: 10 });
    report({ phase: 'similar', done: 0, total: 10 });
    now = 20;
    report({ phase: 'pairs', done: 0, total: 0 });
    expect(sent.map((s) => s.text)).toEqual(['analyze', 'similar', 'pairs']);
  });
});

describe('progressLine : une ligne pour la notification', () => {
  it('étapes comptées en photos, téléchargement en octets, les autres sans compte', () => {
    expect(progressLine({ phase: 'analyze', done: 120, total: 18000 })).toBe(`${T.scan.analyze} : ${num(120)} / ${num(18000)}`);
    expect(progressLine({ phase: 'similar', done: 5, total: 10 })).toBe(`${T.scan.similar} : 5 / 10`);
    expect(progressLine({ phase: 'model', done: 5_000_000, total: 24_000_000 })).toBe(`${T.scan.model} : ${bytes(5_000_000)} / ${bytes(24_000_000)}`);
    expect(progressLine({ phase: 'listing', done: 0, total: 0 })).toBe(`${T.scan.listing} : 0`);
    expect(progressLine({ phase: 'loading', done: 0, total: 0 })).toBe(`${T.scan.loading}…`);
    // 0.13.3 : les essais de vitesse du téléphone, la première fois (avant : « 199 Mo / 199 Mo » sans bouger).
    expect(progressLine({ phase: 'tuning', done: 3, total: 9 })).toBe(`${T.scan.tuning} : 3 / 9`);
    expect(progressLine({ phase: 'pairs', done: 0, total: 10 })).toBe(`${T.scan.pairs}…`);
  });
});
