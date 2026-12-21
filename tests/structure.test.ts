/** Le rangement du code (docs/ARCHITECTURE.md § 2) : les dépendances vont dans un seul sens. Les types ne comptent pas. */
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Ce que chaque dossier peut utiliser, en plus de lui-même et de `i18n`. */
const ALLOWED: Record<string, string[]> = {
  core: ['platform'],
  platform: ['core'],
  analysis: ['core', 'platform'],
  cleanup: ['core', 'platform', 'analysis', 'ui'],
  people: ['core', 'platform', 'analysis', 'ui'],
};

it.each(Object.keys(ALLOWED))('src/%s : pas de dépendance à contresens', (dir) => {
  const wrong = readdirSync(`src/${dir}`)
    .filter((f) => /\.tsx?$/.test(f))
    .flatMap((f) => [...readFileSync(`src/${dir}/${f}`, 'utf8').matchAll(/^import (?!type ).*from '\.\.\/(\w+)/gm)].map((m) => ({ f, to: m[1] })))
    .filter(({ to }) => to !== 'i18n' && !ALLOWED[dir].includes(to));
  expect(wrong).toEqual([]);
});
