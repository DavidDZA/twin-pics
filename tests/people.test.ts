import { describe, expect, it } from 'vitest';
import { changes, edit, forget, ignore, name, refuse, type Answers } from '../src/people/answers';
import { byYear, countPeople, together, whoIsOn } from '../src/people/album';
import { toResult, type PeoplePhoto } from '../src/people/faceScan';
import { FACE_VERSION, faceId, photoStamp, type PhotoFacesRow } from '../src/people/faces';
import type { FoundFile } from '../src/platform/listing';
import { alignFace, decodeYunet, DETECT_SIZE, FACE_SIZE, faceTransform } from '../src/people/faceGeometry';
import { nameDay } from '../src/analysis/nameDate';
import { dot, Grouper, groupFaces, likePerson, portraits, recognize, type FaceInfo } from '../src/people/recognize';

const SIZE = 64;
/** Vecteur de longueur 1 à partir de quelques axes : `{ 0: 1, 5: 0.5 }`. */
function vec(axes: Record<number, number>): Float32Array {
  const v = new Float32Array(SIZE);
  for (const [i, x] of Object.entries(axes)) v[Number(i)] = x;
  const n = Math.sqrt(dot(v, v));
  return v.map((x) => x / n);
}
const at = (year: number, month = 6) => new Date(year, month, 15).getTime();
let n = 0;
/** Un visage : la personne est un axe, plus un détail propre à chaque photo. */
const face = (axes: Record<number, number>, year?: number, photo = `p${n}`, good = true): FaceInfo => ({
  id: `${photo}#${n}`,
  photo,
  emb: vec({ ...axes, [20 + (n++ % 40)]: 0.5 }),
  time: year === undefined ? undefined : at(year),
  good,
});
const empty: Answers = { people: [], tags: new Map() };
const idsOf = (faces: FaceInfo[], list: number[]) => list.map((i) => faces[i].id);

describe('reconnaître les personnes', () => {
  it('inconnus regroupés, les plus fréquents d’abord', () => {
    const faces = [face({ 1: 1 }), face({ 0: 1 }), face({ 0: 1 }), face({ 1: 1 }), face({ 0: 1 }), face({ 2: 1 })];
    const { groups, who } = recognize(faces, [], new Map());
    expect(groups.map((g) => [...g.faces].sort())).toEqual([[1, 2, 4], [0, 3], [5]]);
    expect(groups.map((g) => g.photos)).toEqual([3, 2, 1]);
    expect(who.every((w) => !w)).toBe(true);
  });

  it('deux visages d’une même photo ne sont jamais la même personne', () => {
    const faces = [face({ 0: 1 }, 2020, 'photo'), face({ 0: 1 }, 2020, 'photo')];
    expect(groupFaces(faces, [0, 1])).toHaveLength(2);
    // Reconnus : un seul des deux prend le nom.
    const known = [...faces, face({ 0: 1 }, 2020)];
    const a = name(empty, [known[2].id], 'Lou');
    expect(recognize(known, a.people, a.tags).who.filter((w) => w && !w.sure)).toHaveLength(1);
  });

  it('un nom donné à quelques visages retrouve les autres, sans toucher aux inconnus', () => {
    const faces = [...Array.from({ length: 6 }, () => face({ 0: 1 })), ...Array.from({ length: 3 }, () => face({ 1: 1 }))];
    const a = name(empty, idsOf(faces, [0, 1]), 'Lou');
    const { who, groups } = recognize(faces, a.people, a.tags);
    expect(who.slice(0, 6).map((w) => w?.sure)).toEqual([true, true, false, false, false, false]);
    expect(who.slice(6).every((w) => !w)).toBe(true);
    expect(groups).toHaveLength(1);
  });

  it('entre deux personnes aussi proches l’une que l’autre, l’appli demande', () => {
    const faces = [face({ 0: 1 }), face({ 1: 1 }), face({ 0: 1, 1: 1 })];
    let a = name(empty, [faces[0].id], 'Lou');
    a = name(a, [faces[1].id], 'Tom');
    const { who, groups } = recognize(faces, a.people, a.tags);
    expect(who[2]).toBeUndefined();
    expect(groups[0].ask).toBeDefined();
  });

  it('petit visage flou : reconnu si possible, jamais demandé', () => {
    const faces = [face({ 0: 1 }), face({ 0: 1 }, undefined, 'a', false), face({ 1: 1 }, undefined, 'b', false)];
    const a = name(empty, [faces[0].id], 'Lou');
    const { who, groups } = recognize(faces, a.people, a.tags);
    expect(who[1]).toBeDefined();
    expect(groups).toEqual([]);
  });
});

describe('enfants : le visage change avec l’âge', () => {
  // Lou glisse d'un axe à l'autre : ressemblante d'une année à la suivante, plus du tout à cinq ans d'écart.
  const lou = (year: number) => face({ [year - 2015]: 1, [year - 2014]: 0.9 }, year);

  it('« C’est Lou ? » de proche en proche, une année après l’autre', () => {
    const years = [2015, 2016, 2017, 2018, 2019];
    const faces = years.flatMap((y) => [lou(y), lou(y)]);
    let a = name(empty, idsOf(faces, [0, 1]), 'Lou');
    // 2019 ne ressemble pas à 2015…
    expect(dot(faces[0].emb, faces[8].emb)).toBeLessThan(0.05);
    // … mais chaque « oui » mène à l'année suivante.
    for (let step = 0; step < 6; step++) {
      const { groups } = recognize(faces, a.people, a.tags);
      const next = groups.find((g) => g.ask);
      if (!next) break;
      a = name(a, idsOf(faces, next.faces), a.people.find((p) => p.id === next.ask!.person)!.name);
    }
    expect(a.people).toHaveLength(1);
    expect(recognize(faces, a.people, a.tags).groups).toEqual([]);
  });

  it('un portrait par année, les photos de la même époque comptent plus', () => {
    const list = portraits([lou(2015), lou(2015), lou(2018)]);
    expect(list.map((p) => p.year)).toEqual([2015, 2018]);
    const probe = vec({ 0: 1, 1: 0.9 });
    expect(likePerson(probe, 2015, list)).toBeGreaterThan(likePerson(probe, 2018, list));
  });

  it('jamais reconnu avant sa naissance', () => {
    const faces = [face({ 0: 1 }, 2020), face({ 0: 1 }, 2012)];
    let a = name(empty, [faces[0].id], 'Lou');
    expect(recognize(faces, a.people, a.tags).who[1]).toBeDefined();
    a = edit(a, a.people[0].id, 'Lou', 2018);
    const r = recognize(faces, a.people, a.tags);
    expect(r.who[1]).toBeUndefined();
    expect(r.groups[0].ask).toBeUndefined();
  });

  it('deux enfants pareils au même âge : la date les départage', () => {
    // Tom à 3 ans (2018) et Lou à 3 ans (2021) ont presque le même visage ; en 2021, Tom en a déjà un autre.
    const faces = [face({ 0: 1, 9: 0.45 }, 2018), face({ 1: 1 }, 2021), face({ 0: 1, 8: 0.45 }, 2021), face({ 0: 1, 8: 0.45 }, 2021)];
    let a = name(empty, idsOf(faces, [0, 1]), 'Tom');
    a = name(a, [faces[2].id], 'Lou');
    expect(recognize(faces, a.people, a.tags).who[3]?.person).toBe(a.people[1].id);
  });
});

describe('liste des inconnus stable pendant les réponses', () => {
  it('les groupes ne sont pas refaits, seulement amputés ; un visage redevenu inconnu revient', () => {
    const faces = Array.from({ length: 9 }, (_, i) => face({ [i % 3]: 1 }));
    const grouping = new Grouper(faces);
    const before = recognize(faces, [], new Map(), grouping).groups.map((g) => g.faces);
    const a = name(empty, idsOf(faces, before[0]), 'Lou');
    const after = recognize(faces, a.people, a.tags, grouping).groups.map((g) => g.faces);
    expect(after).toEqual(before.slice(1));
    expect(recognize(faces, [], new Map(), grouping).groups.map((g) => g.faces)).toEqual(before);
    // Nommé dès l'ouverture, puis oublié.
    const late = new Grouper(faces);
    recognize(faces, a.people, a.tags, late);
    const back = forget(a, a.people[0].id);
    expect(recognize(faces, back.people, back.tags, late).groups).toHaveLength(3);
  });
});

describe('réponses', () => {
  it('le même nom (accents et majuscules ignorés) complète la même personne', () => {
    let a = name(empty, ['1', '2'], ' Léo  Martin ');
    a = name(a, ['3'], 'leo martin');
    expect(a.people.map((p) => p.name)).toEqual(['Léo Martin']);
    expect([...a.tags.values()].map((t) => t.person)).toEqual(Array(3).fill(a.people[0].id));
    expect(name(a, ['4'], '  ')).toBe(a);
  });

  it('visages retirés du groupe : pas cette personne', () => {
    const a = name(empty, ['1', '2'], 'Lou', ['3']);
    expect(a.tags.get('3')).toMatchObject({ person: undefined, not: [a.people[0].id] });
  });

  it('« Ce n’est pas Lou » : plus attribué, ni reproposé ; se corrige en redonnant le nom', () => {
    const faces = [face({ 0: 1 }), face({ 0: 1 })];
    let a = name(empty, [faces[0].id], 'Lou');
    a = refuse(a, [faces[1].id], a.people[0].id);
    const r = recognize(faces, a.people, a.tags);
    expect(r.who[1]).toBeUndefined();
    expect(r.groups[0].ask).toBeUndefined();
    a = name(a, [faces[1].id], 'Lou');
    expect(recognize(faces, a.people, a.tags).who[1]?.sure).toBe(true);
  });

  it('« Ignorer » : les autres visages de cet inconnu ne sont plus demandés ; « Remettre » les rend', () => {
    const faces = [face({ 0: 1 }), face({ 0: 1 }), face({ 0: 1 })];
    const a = ignore(empty, [faces[0].id, faces[1].id]);
    expect(recognize(faces, a.people, a.tags).groups).toEqual([]);
    const back = forget(a, a.people[0].id);
    expect(back).toEqual({ people: [], tags: new Map() });
  });

  it('renommer avec un nom déjà pris réunit les deux personnes', () => {
    let a = name(empty, ['1'], 'Lou');
    a = name(a, ['2'], 'Louise');
    a = refuse(a, ['3'], a.people[1].id);
    const [lou, louise] = a.people;
    const m = edit(a, louise.id, 'lou', 2018);
    expect(m.people).toEqual([{ ...lou, birthYear: 2018 }]);
    expect(m.tags.get('2')?.person).toBe(lou.id);
    expect(m.tags.get('3')?.not).toEqual([lou.id]);
  });

  it('seul ce qui change est écrit en base, et « Annuler » l’efface', () => {
    const a = name(empty, ['1'], 'Lou');
    const b = name(a, ['2'], 'Tom');
    expect(changes(a, b)).toEqual({ putPeople: [b.people[1]], dropPeople: [], putTags: [b.tags.get('2')], dropTags: [] });
    expect(changes(b, a)).toEqual({ putPeople: [], dropPeople: [b.people[1].id], putTags: [], dropTags: ['2'] });
  });
});

describe('filtre et dossiers par année', () => {
  const photo = (stamp: string, time?: number): PeoplePhoto => ({ stamp, time, info: { key: stamp, path: stamp, name: stamp, size: 1, lastModified: 1 } });
  const photos = [photo('a', at(2022, 4)), photo('b', at(2024, 0)), photo('c'), photo('d', at(2022, 1)), photo('e', at(2022, 4) + 5)];
  const on = [new Map([['lou', 0], ['tom', 1]]), new Map([['lou', 2]]), new Map([['tom', 3]]), new Map(), new Map([['tom', 4], ['lou', 5]])];

  it('plusieurs personnes : seulement les photos où elles sont ensemble', () => {
    expect(together(on, [])).toEqual([0, 1, 2, 3, 4]);
    expect(together(on, ['lou'])).toEqual([0, 1, 4]);
    expect(together(on, ['lou', 'tom'])).toEqual([0, 4]);
    expect(Object.fromEntries(countPeople(on, [0, 1]))).toEqual({ lou: 2, tom: 1 });
  });

  it('années de la plus récente à la plus ancienne, sans date à la fin, mois dans l’ordre', () => {
    const years = byYear(photos, [0, 1, 2, 3, 4]);
    expect(years.map((y) => y.year)).toEqual([2024, 2022, undefined]);
    expect(years[1].months).toEqual([
      { month: 1, photos: [3] },
      { month: 4, photos: [0, 4] },
    ]);
    expect(years[1].photos).toEqual([3, 0, 4]);
  });

  it('qui est sur chaque photo', () => {
    const faces = [face({ 0: 1 }, 2022, 'a'), face({ 1: 1 }, 2022, 'a'), face({ 0: 1 }, 2024, 'ailleurs')];
    const who = [{ person: 'lou', sure: true, score: 1 }, undefined, { person: 'lou', sure: true, score: 1 }];
    expect(whoIsOn(photos.slice(0, 2), faces, who).map((m) => [...m])).toEqual([[['lou', 0]], []]);
  });

  it('le jour lu dans le nom suffit pour ranger : messageries, captures', () => {
    const day = (p: string) => {
      const t = nameDay(p);
      return t === undefined ? undefined : new Date(t).toLocaleDateString('fr-CA');
    };
    expect(day('WhatsApp Images/IMG-20210505-WA0001.jpg')).toBe('2021-05-05');
    expect(day('Screenshot_20240714-101112.png')).toBe('2024-07-14');
    expect(day('2019-12-31 fête.png')).toBe('2019-12-31');
    expect(day('photo.jpg')).toBeUndefined();
    expect(day('20211345.jpg')).toBeUndefined();
    expect(day('1234202105051.jpg')).toBeUndefined();
  });
});

describe('photos et visages prêts à afficher', () => {
  const file = (path: string, size: number): FoundFile => ({ path, size, lastModified: 7, rank: 0, read: async () => new ArrayBuffer(0), open: () => ({ url: '', release: () => undefined }) });

  it('une photo déplacée garde ses visages ; illisibles à part', () => {
    const stamp = photoStamp('Ancien/2021/IMG-20210505-WA0001.jpg', 10, 7);
    expect(photoStamp('Nouveau/IMG-20210505-WA0001.jpg', 10, 7)).toBe(stamp);
    // Même taille et même date (archive décompressée), mais une autre photo.
    expect(photoStamp('Nouveau/IMG-20210505-WA0002.jpg', 10, 7)).not.toBe(stamp);
    const row: PhotoFacesRow = { photo: stamp, v: FACE_VERSION, faces: [{ x: 0, y: 0, w: 0.1, h: 0.1, score: 0.9, points: [], px: 80, emb: vec({ 0: 1 }) }] };
    const rows = new Map([[stamp, row], ['bad', { photo: 'bad', v: FACE_VERSION, faces: [], error: 'decode' }]]);
    const r = toResult(new Map([[stamp, file('Nouveau/IMG-20210505-WA0001.jpg', 10)], ['bad', file('x.jpg', 1)]]), rows);
    expect(r.unreadable).toBe(1);
    expect(r.faces).toMatchObject([{ id: faceId(stamp, 0), photo: stamp, good: true }]);
    // Le jour du nom range la photo, mais n'est pas donné comme date de prise de vue.
    expect(new Date(r.photos[0].time!).getFullYear()).toBe(2021);
    expect(r.photos[0].info.time).toBeUndefined();
  });
});

describe('trouver et redresser un visage', () => {
  const TEMPLATE = [38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041];

  it('YuNet : cadre et points en fractions de la photo, doublons écartés', () => {
    const cells = (DETECT_SIZE / 32) ** 2;
    const level = { stride: 32, cls: new Float32Array(cells), obj: new Float32Array(cells), bbox: new Float32Array(cells * 4), kps: new Float32Array(cells * 10) };
    const i = 5 * 20 + 10; // ligne 5, colonne 10
    for (const [cell, s] of [[i, 0.9], [i + 1, 0.8]]) {
      level.cls[cell] = level.obj[cell] = s;
      level.bbox.set([cell === i ? 0.5 : -0.5, 0.5, Math.log(4), Math.log(5)], cell * 4);
    }
    const found = decodeYunet([level], 640, 480, 0.6);
    expect(found).toHaveLength(1);
    expect(found[0].score).toBeCloseTo(0.9);
    expect(found[0].x + found[0].w / 2).toBeCloseTo((10.5 * 32) / 640);
    expect(found[0].y + found[0].h / 2).toBeCloseTo((5.5 * 32) / 480);
    expect(found[0].w).toBeCloseTo(128 / 640);
    expect(found[0].points[0]).toBeCloseTo(0.5);
  });

  it('visage penché et agrandi : les yeux reviennent à leur place', () => {
    const angle = 0.4;
    const scale = 2.5;
    const points = TEMPLATE.map((_, k) => {
      const [x, y] = [TEMPLATE[k - (k % 2)], TEMPLATE[k - (k % 2) + 1]];
      return k % 2 ? scale * (Math.sin(angle) * x + Math.cos(angle) * y) + 20 : scale * (Math.cos(angle) * x - Math.sin(angle) * y) + 150;
    });
    const t = faceTransform(points);
    expect(Math.hypot(t.a, t.b)).toBeCloseTo(scale);
    expect(Math.atan2(t.b, t.a)).toBeCloseTo(angle);

    // Un point blanc sur l'œil gauche de l'image se retrouve à la place de l'œil gauche.
    const W = 500;
    const img = new Uint8ClampedArray(W * W * 4);
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) img.fill(255, ((Math.round(points[1]) + dy) * W + Math.round(points[0]) + dx) * 4, ((Math.round(points[1]) + dy) * W + Math.round(points[0]) + dx) * 4 + 4);
    const out = alignFace(img, W, W, 4, points);
    expect(out[(52 * FACE_SIZE + 38) * 3]).toBeGreaterThan(200);
    expect(out[(52 * FACE_SIZE + 74) * 3]).toBe(0);
  });
});
