/**
 * Ce que les versions déjà installées ont enregistré doit rester lisible : la base de la 0.14, les noms des réglages, la
 * façon de nommer photos, groupes, visages et vecteurs. Un changement ici fait perdre l'analyse ou le tri de
 * l'utilisateur : ne corriger ce test qu'avec une reprise des anciennes données (`db.version(n).upgrade`).
 */
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { clipId, embedId } from '../src/analysis/model';
import { FACE_VERSION, faceId, photoStamp } from '../src/people/faces';
import { groupId } from '../src/cleanup/groups';
import type { PhotoInfo } from '../src/analysis/pairs';
import { nativeId } from '../src/analysis/nativeModel';
import { QUALITY_VERSION } from '../src/analysis/quality';
import { SETTINGS } from '../src/core/settings';

const KEY = 'DCIM/Camera/a.jpg\u00001000\u00001700000000000';

/** La base telle que la 0.14 l'écrit. */
const ROWS: Record<string, Record<string, unknown>[]> = {
  photos: [{ key: KEY, path: 'DCIM/Camera/a.jpg', size: 1000, lastModified: 1700000000000, dhash: '0f0f0f0f0f0f0f0f', qv: 1, embModel: 'onnx-community/dinov2-small@q8-natif', emb: new Float32Array([1, 0]) }],
  thumbs: [{ key: KEY, blob: 'miniature' }],
  labels: [{ groupId: 'g1', verdict: 'wrong', kind: 'near', keys: [KEY], at: 1 }],
  meta: [
    { key: 'stats', value: { scans: 3, removedDup: 12 } },
    { key: 'badges', value: { first: 5 } },
    { key: 'models', value: { dino: { id: 'x', device: 'native' } } },
  ],
  marks: [{ key: KEY, mark: 'keep', groupId: 'g1', at: 2 }],
  junkMarks: [{ key: KEY, mark: 'remove', groupId: 'j1', at: 3 }],
  faces: [{ photo: '1000-1700000000000-a.jpg', v: 1, faces: [] }],
  avatars: [{ id: 'f#0', blob: 'visage' }],
  people: [{ id: 'p1', name: 'Lou' }],
  faceTags: [{ id: 'f#0', person: 'p1' }],
};

it('base de la 0.14 : chaque ligne de chaque table est encore là', async () => {
  const old = new Dexie('twin-pics');
  old.version(4).stores({
    photos: '&key',
    thumbs: '&key',
    labels: '&groupId, verdict',
    meta: '&key',
    marks: '&key, groupId',
    junkMarks: '&key, groupId',
    faces: '&photo',
    avatars: '&id',
    people: '&id',
    faceTags: '&id, person',
  });
  for (const [table, rows] of Object.entries(ROWS)) await old.table(table).bulkPut(rows);
  old.close();

  const { db, getMeta, photoKey } = await import('../src/core/db');
  for (const [table, rows] of Object.entries(ROWS)) expect(await db.table(table).toArray(), table).toEqual([...rows].sort((a, b) => (String(a.key ?? '') < String(b.key ?? '') ? -1 : 1)));
  expect(await getMeta('stats')).toEqual({ scans: 3, removedDup: 12 });
  expect(photoKey('DCIM/Camera/a.jpg', 1000, 1700000000000)).toBe(KEY);
});

it('noms des photos, groupes, visages et vecteurs : inchangés', () => {
  const photo = (key: string) => ({ key }) as PhotoInfo;
  expect(groupId([photo('b'), photo('a')], [0, 1])).toBe(groupId([photo('a'), photo('b')], [0, 1]));
  expect(groupId([photo('a'), photo('b')], [0, 1])).toBe('bch440');
  expect(photoStamp('DCIM/Camera/a.jpg', 1000, 1700000000000)).toBe('1000-1700000000000-a.jpg');
  expect(faceId('p', 2)).toBe('p#2');
  expect([embedId('q8'), clipId('fp32'), nativeId('dino', undefined), nativeId('dino', 'fp32'), nativeId('clip', 'fp32')]).toEqual([
    'onnx-community/dinov2-small@q8',
    'Xenova/mobileclip_s1@fp32',
    'onnx-community/dinov2-small@q8-natif',
    'onnx-community/dinov2-small@fp32-natif',
    'Xenova/mobileclip_s1@fp32-natif',
  ]);
  // Une version plus grande fait tout réanalyser : seulement si les mesures changent vraiment.
  expect([QUALITY_VERSION, FACE_VERSION]).toEqual([1, 1]);
});

it('noms des réglages : inchangés', () => {
  expect(SETTINGS).toEqual({
    lang: 'app-lang',
    similar: 'opt-similar',
    junkModel: 'opt-junk-model',
    params: 'detect-params',
    junkParams: 'junk-params',
    lastFunction: 'last-function',
    dupView: 'sort-view',
    junkView: 'junk-view',
    backView: 'back-view',
    sortedFolders: 'sorted-folders',
    sortedExcept: 'sorted-except',
    albumsOff: 'albums-off',
    removeMode: 'remove-mode',
    removeFolder: 'remove-folder',
    device: 'model-device',
    tuningDino: 'native-tuning-dino',
    tuningClip: 'native-tuning-clip',
  });
});
