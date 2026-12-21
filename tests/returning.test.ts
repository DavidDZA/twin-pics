import { describe, expect, it } from 'vitest';
import type { Pair, PhotoInfo } from '../src/analysis/pairs';
import { allAs, initialChoice, pendingRemoval, type Mark } from '../src/cleanup/choices';
import { discardedRow, matchDiscarded, samePhoto, toRemember } from '../src/cleanup/discarded';
import { DEFAULTS, type Group } from '../src/cleanup/groups';
import { buildReturningGroups, nearestKept, sortedFolderOf, type Reference } from '../src/cleanup/returning';

/** Deux dossiers analysés : « Nos photos » (rang 0, déjà trié) et la sauvegarde du téléphone (rang 1). */
const REF: Reference = { ranks: [0], bases: ['F:/Nos photos', 'F:/Tel'], except: '!' };
const photo = (path: string, date?: string, o: Partial<PhotoInfo> = {}): PhotoInfo => ({
  key: path,
  path,
  name: path.slice(path.lastIndexOf('/') + 1),
  size: 1000,
  lastModified: 1,
  time: date ? new Date(date).getTime() : undefined,
  rank: path.startsWith('F:/Tel') ? 1 : 0,
  ...o,
});
const JAPON = [9, 10, 11, 12, 13].map((h) => photo(`F:/Nos photos/Japon/${h}.jpg`, `2019-05-14T${String(h).padStart(2, '0')}:00:00`));
const build = (photos: PhotoInfo[], o: { pairs?: Pair[]; ref?: Reference | null; seen?: number[]; hidden?: number[]; gone?: number[] } = {}) =>
  buildReturningGroups(photos, o.pairs ?? [], DEFAULTS, o.ref === undefined ? REF : o.ref, new Set(o.seen), new Set(o.hidden), new Set(o.gone));
const names = (photos: PhotoInfo[], g: Group) => g.members.map((i) => photos[i].name);

describe('dossier déjà trié', () => {
  it('le dossier de la photo ; pas les sous-dossiers en « ! », ni les autres dossiers', () => {
    const of = (path: string, ref = REF) => sortedFolderOf(photo(path), ref);
    expect(of('F:/Nos photos/Japon/a.jpg')).toBe('F:/Nos photos/Japon');
    expect(of('F:/Nos photos/!a.jpg')).toBe('F:/Nos photos');
    expect(of('F:/Nos photos/!Cuba/David/a.jpg')).toBeNull();
    expect(of('F:/Nos photos/!Cuba/David/a.jpg', { ...REF, except: '' })).toBe('F:/Nos photos/!Cuba/David');
    expect(of('F:/Tel/2019/a.jpg')).toBeNull();
  });
});

describe('photos d’une sortie déjà triée', () => {
  it('le même jour, même avant la première gardée ; pas deux jours après', () => {
    const photos = [...JAPON, photo('F:/Tel/a.jpg', '2019-05-14T07:00:00'), photo('F:/Tel/b.jpg', '2019-05-16T08:00:00')];
    const [g, ...rest] = build(photos);
    expect(rest).toEqual([]);
    expect(names(photos, g)).toEqual(['a.jpg']);
    expect(g.back).toMatchObject({ folder: 'F:/Nos photos/Japon', kept: [0, 1, 2, 3, 4], alike: [] });
  });

  it('jamais une photo du dossier trié, ni de ses sous-dossiers en « ! »', () => {
    const photos = [...JAPON, photo('F:/Nos photos/!Japon/x.jpg', '2019-05-14T10:30:00')];
    expect(build(photos)).toEqual([]);
  });

  it('rien pour une photo sans date, un dossier « ! » ou une sortie de moins de 5 photos', () => {
    const back = photo('F:/Tel/a.jpg', '2019-05-14T10:30:00');
    expect(build([...JAPON, photo('F:/Tel/a.jpg')])).toEqual([]);
    expect(build([...JAPON.slice(1), back])).toEqual([]);
    expect(build([...JAPON.map((p) => ({ ...p, path: p.path.replace('Japon', '!Japon') })), back])).toEqual([]);
  });

  it('sorties séparées de plus de 36 h ; la plus fournie quand deux dossiers ont le même jour', () => {
    const tokyo = [0, 1, 2, 3, 4, 5].map((k) => photo(`F:/Nos photos/Tokyo/${k}.jpg`, `2019-05-14T1${k}:30:00`));
    const later = JAPON.map((_, k) => photo(`F:/Nos photos/Japon/tard-${k}.jpg`, `2019-05-20T1${k}:00:00`));
    const photos = [...JAPON, ...tokyo, ...later, photo('F:/Tel/a.jpg', '2019-05-14T09:30:00'), photo('F:/Tel/b.jpg', '2019-05-20T09:30:00'), photo('F:/Tel/c.jpg', '2019-05-17T12:00:00')];
    expect(build(photos).map((g) => [g.back!.folder, names(photos, g)])).toEqual([
      ['F:/Nos photos/Tokyo', ['a.jpg']],
      ['F:/Nos photos/Japon', ['b.jpg']],
    ]);
  });

  it('photo encore dans le dossier trié (même fichier, ou même image) : un doublon, pas un retour', () => {
    const near = [...JAPON, photo('F:/Tel/a.jpg', '2019-05-14T09:00:00')];
    expect(build(near, { pairs: [{ a: 0, b: 5, kind: 'near', dist: 2 }] })).toEqual([]);
    // Trois copies : seule la première est reliée aux autres, ici hors du dossier trié.
    const same = [photo('F:/Tel/a.jpg', '2019-05-14T09:00:00', { sha: 's' }), photo('F:/Tel/b.jpg', '2019-05-14T09:00:00', { sha: 's' }), ...JAPON.map((p, k) => (k ? p : { ...p, sha: 's' }))];
    expect(build(same, { pairs: [{ a: 0, b: 1, kind: 'exact' }, { a: 0, b: 2, kind: 'exact' }] })).toEqual([]);
  });

  it('autre prise de vue d’une rafale : elle revient, et ressemble à une photo gardée', () => {
    const photos = [...JAPON, photo('F:/Tel/a.jpg', '2019-05-14T09:00:02'), photo('F:/Tel/b.jpg', '2019-05-14T12:01:00'), photo('F:/Tel/c.jpg', '2019-05-14T12:30:00')];
    const [g] = build(photos, {
      pairs: [
        { a: 0, b: 5, kind: 'near', dist: 3 },
        { a: 3, b: 6, kind: 'similar', sim: 0.95, dt: 60_000 },
        { a: 3, b: 7, kind: 'similar', sim: 0.8, dt: 60_000 },
      ],
    });
    expect(names(photos, g)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(g.back!.alike).toEqual([5, 6]);
  });

  it('gardées et supprimées ne sont plus proposées ; sans dossier trié, rien', () => {
    const photos = [...JAPON, photo('F:/Tel/a.jpg', '2019-05-14T10:30:00')];
    expect(build(photos, { hidden: [5] })).toEqual([]);
    expect(build(photos, { ref: null })).toEqual([]);
    // Une photo du dossier trié supprimée pendant la session n'est plus montrée comme gardée.
    expect(build([...photos, photo('F:/Nos photos/Japon/x.jpg', '2019-05-14T14:00:00')], { gone: [0] })[0].back!.kept).toEqual([1, 2, 3, 4, 6]);
  });

  it('tout est gardé d’avance ; seules les photos marquées à supprimer partent', () => {
    const photos = [...JAPON, photo('F:/Tel/a.jpg', '2019-05-14T10:30:00'), photo('F:/Tel/b.jpg', '2019-05-14T10:40:00')];
    const groups = build(photos);
    expect(initialChoice(groups[0], photos, new Map())).toEqual(allAs(groups[0], photos, 'keep'));
    expect(pendingRemoval(groups, photos, new Map()).remove).toEqual([]);
    const plan = pendingRemoval(groups, photos, new Map<string, Mark>([['F:/Tel/b.jpg', 'remove'], ['F:/Nos photos/Japon/9.jpg', 'remove']]));
    expect(plan).toMatchObject({ remove: [6], noneKept: 0 });
  });
});

describe('photos gardées montrées à côté', () => {
  it('les plus proches dans le temps, dans l’ordre, sans dépasser la limite', () => {
    const photos = [...JAPON, photo('F:/Tel/a.jpg', '2019-05-14T09:10:00'), photo('F:/Tel/b.jpg', '2019-05-14T12:50:00')];
    expect(nearestKept(photos, [0, 1, 2, 3, 4], [5], 2, 8)).toEqual([0, 1]);
    expect(nearestKept(photos, [0, 1, 2, 3, 4], [5, 6], 2, 8)).toEqual([0, 1, 3, 4]);
    expect(nearestKept(photos, [0, 1, 2, 3, 4], [5, 6], 2, 2)).toEqual([0, 4]);
  });

  it('avec le modèle, celle qui lui ressemble le plus d’abord', () => {
    const emb = (x: number, y: number) => new Float32Array([x, y]);
    const photos = JAPON.map((p, k) => ({ ...p, emb: k === 4 ? emb(1, 0) : emb(0, 1) }));
    photos.push({ ...photo('F:/Tel/a.jpg', '2019-05-14T09:10:00'), emb: emb(1, 0) } as (typeof photos)[number]);
    expect(nearestKept(photos, [0, 1, 2, 3, 4], [5], 1, 8)).toEqual([0, 4]);
  });
});

describe('photos déjà supprimées avec Twin Pics', () => {
  const lost = photo('F:/Tel/IMG_1.jpg', '2024-01-01T10:00:00', { dhash: 'a1', size: 5000 });
  const row = discardedRow(lost, 1);

  it('on retient de quoi la reconnaître, jamais la photo', () => {
    expect(Object.keys(row).sort()).toEqual(['at', 'dhash', 'id', 'name', 'sha', 'size', 'time']);
    expect(JSON.stringify(row).length).toBeLessThan(300);
  });

  it('reconnue ailleurs, sous un autre nom ou réécrite ; pas une simple ressemblance', () => {
    expect(samePhoto({ ...lost, path: 'F:/Tel 2/IMG_1.jpg', key: 'x' }, row)).toBe(true);
    expect(samePhoto({ ...lost, name: 'IMG_1 (2).jpg' }, row)).toBe(true);
    expect(samePhoto({ ...lost, size: 4000 }, row)).toBe(true);
    expect(samePhoto({ ...lost, size: 4000, time: lost.time! + 1000 }, row)).toBe(false);
    expect(samePhoto({ ...lost, dhash: 'b2' }, row)).toBe(false);
    expect(samePhoto({ ...lost, sha: 'y' }, { ...row, sha: 'z' })).toBe(false);
  });

  it('proposée à supprimer d’avance, en premier, même sans dossier trié', () => {
    const photos = [...JAPON, photo('F:/Tel/a.jpg', '2019-05-14T10:30:00'), { ...lost, path: 'F:/Tel/b.jpg', key: 'b' }];
    const seen = [...matchDiscarded(photos, [row]).keys()];
    expect(seen).toEqual([6]);
    const groups = build(photos, { seen });
    expect(groups.map((g) => g.back!.folder)).toEqual([null, 'F:/Nos photos/Japon']);
    expect(initialChoice(groups[0], photos, new Map())).toEqual({ b: 'remove' });
    expect(build(photos, { seen, ref: null })).toHaveLength(1);
  });

  it('une copie en trop n’est pas une photo écartée', () => {
    const group = (o: Partial<Group>): Group => ({ id: 'g', kind: 'near', members: [0, 1], best: 0, reason: 'original', wasted: 0, time: 0, ...o });
    const plan = (g: Group, keep: number[], remove: number[]) => ({ plans: [{ group: g, keep, remove }], remove, keep: keep.length, bytes: 0, noneKept: 0, sorted: 1 });
    expect(toRemember(plan(group({}), [0], [1]))).toEqual([]);
    expect(toRemember(plan(group({}), [], [0, 1]))).toEqual([0, 1]);
    expect(toRemember(plan(group({ kind: 'junk', junk: { reasons: {}, main: 'blurry' } }), [0], [1]))).toEqual([1]);
  });
});
