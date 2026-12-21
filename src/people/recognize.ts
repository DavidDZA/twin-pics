/**
 * Qui est sur les photos : à partir des visages (un vecteur de 512 nombres chacun, `faces.worker.ts`) et de ce que
 * l'utilisateur a dit (« c'est Lou », « ignorer », « ce n'est pas Lou »). Code pur, testé sous Node.
 *
 * Trois étapes (`recognize`), refaites à chaque réponse :
 * 1. **confirmés** : les visages nommés par l'utilisateur ;
 * 2. **reconnus** : un visage très proche d'une personne (et nettement plus que de toute autre) lui est attribué seul ;
 * 3. **inconnus** : les autres sont regroupés par ressemblance, les plus gros groupes d'abord, avec une proposition
 *    (« C'est Lou ? ») quand une personne ressemble sans certitude.
 *
 * **Enfants** : un visage d'enfant change d'une année à l'autre. Une personne n'a donc pas un portrait, mais un par
 * année (`portraits`) ; un visage est comparé surtout aux portraits de la même époque (`AGE_COST` par année d'écart). De
 * proche en proche, Lou à 2 ans mène à Lou à 3 ans. Cela sépare aussi deux frères et sœurs qui se ressemblent au même âge,
 * puisqu'ils n'ont pas cet âge la même année. Avec une année de naissance, jamais avant la naissance.
 */

/** Un rectangle dans une photo, en fractions de sa largeur et de sa hauteur (photo redressée d'après l'EXIF). */
export interface FaceSpot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FaceInfo {
  /** `<photo>#<rang>` */
  id: string;
  photo: string;
  emb: Float32Array;
  time?: number;
  /** Où il est sur la photo (fractions de la largeur et de la hauteur), pour l'entourer en grand. */
  box?: FaceSpot;
  /** Assez grand et assez sûr pour être proposé à l'utilisateur (sinon : seulement reconnu, jamais demandé). */
  good: boolean;
}

export interface Person {
  id: string;
  /** Vide pour un visage ignoré. */
  name: string;
  /** « Ignorer » : ne plus demander, ne pas montrer. */
  ignored?: boolean;
  birthYear?: number;
  at: number;
}

/** Réponse de l'utilisateur pour un visage. */
export interface FaceTag {
  id: string;
  person?: string;
  /** « Ce n'est pas… » : jamais reproposé. */
  not?: string[];
  at: number;
}

/** Reconnu tout seul : ressemblance minimale, et avance sur la deuxième personne. */
export const AUTO_MIN = 0.4;
export const AUTO_MARGIN = 0.08;
/** « C'est Lou ? » */
export const ASK_MIN = 0.24;
/** Regrouper les inconnus : ressemblance moyenne entre deux groupes. */
export const GROUP_MIN = 0.27;
/** Premier tri, rapide : un visage rejoint un groupe dont il est très proche. */
const LEADER_MIN = 0.45;
/** Ce que coûte une année d'écart (4 au plus comptées). */
export const AGE_COST = 0.015;
const AGE_MAX = 4;

export interface Portrait {
  year?: number;
  v: Float32Array;
}

export interface FaceGroup {
  /** Visages, les plus typiques d'abord. */
  faces: number[];
  /** Nombre de photos. */
  photos: number;
  ask?: { person: string; score: number };
}

export interface Recognized {
  /** Pour chaque visage : sa personne, et si l'utilisateur l'a dit. */
  who: ({ person: string; sure: boolean; score: number } | undefined)[];
  /** Les inconnus, du plus fréquent au moins fréquent. */
  groups: FaceGroup[];
}

export function dot(a: Float32Array, b: Float32Array): number {
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
  const n = a.length;
  for (let i = 0; i < n; i += 4) {
    s0 += a[i] * b[i];
    s1 += a[i + 1] * b[i + 1];
    s2 += a[i + 2] * b[i + 2];
    s3 += a[i + 3] * b[i + 3];
  }
  return s0 + s1 + s2 + s3;
}

function unit(v: Float32Array): Float32Array {
  const n = Math.sqrt(dot(v, v)) || 1;
  return v.map((x) => x / n);
}

function add(to: Float32Array, v: Float32Array): void {
  for (let i = 0; i < to.length; i++) to[i] += v[i];
}

export const yearOf = (time: number | undefined) => (time === undefined ? undefined : new Date(time).getFullYear());

/** Un portrait par année (moyenne des visages confirmés de cette année-là). */
export function portraits(faces: FaceInfo[]): Portrait[] {
  const sums = new Map<number | undefined, Float32Array>();
  for (const f of faces) {
    const y = yearOf(f.time);
    const s = sums.get(y);
    if (s) add(s, f.emb);
    else sums.set(y, new Float32Array(f.emb));
  }
  return [...sums].map(([year, v]) => ({ year, v: unit(v) }));
}

/** Ressemblance d'un vecteur avec une personne, à une date donnée : le meilleur de ses portraits, les proches d'abord. */
export function likePerson(emb: Float32Array, year: number | undefined, list: Portrait[], birthYear?: number): number {
  if (birthYear !== undefined && year !== undefined && year < birthYear) return -1;
  let best = -1;
  for (const p of list) {
    const gap = year === undefined || p.year === undefined ? 0 : Math.min(AGE_MAX, Math.abs(year - p.year));
    best = Math.max(best, dot(emb, p.v) - gap * AGE_COST);
  }
  return best;
}

interface Cluster {
  ids: number[];
  photos: Set<string>;
  sum: Float32Array;
  alive: boolean;
}

/**
 * Regroupe des visages inconnus : d'abord chacun rejoint le groupe dont il est très proche (rapide), puis les groupes
 * fusionnent deux à deux, les plus ressemblants d'abord, tant que leur ressemblance moyenne dépasse `min`. Deux visages de
 * la même photo ne sont jamais la même personne.
 */
export function groupFaces(faces: FaceInfo[], indexes: number[], min = GROUP_MIN): number[][] {
  const list: Cluster[] = [];
  const centers: Float32Array[] = [];
  for (const i of indexes) {
    const f = faces[i];
    let best = LEADER_MIN;
    let at = -1;
    for (let c = 0; c < list.length; c++) {
      const s = dot(f.emb, centers[c]);
      if (s > best && !list[c].photos.has(f.photo)) {
        best = s;
        at = c;
      }
    }
    if (at < 0) {
      list.push({ ids: [i], photos: new Set([f.photo]), sum: new Float32Array(f.emb), alive: true });
      centers.push(f.emb);
    } else {
      const c = list[at];
      c.ids.push(i);
      c.photos.add(f.photo);
      add(c.sum, f.emb);
      centers[at] = unit(c.sum);
    }
  }

  // Ressemblance moyenne de toutes les paires de deux groupes = produit des sommes / nombre de paires.
  const like = (a: Cluster, b: Cluster) => dot(a.sum, b.sum) / (a.ids.length * b.ids.length);
  const apart = (a: Cluster, b: Cluster) => {
    const [s, l] = a.photos.size < b.photos.size ? [a, b] : [b, a];
    for (const p of s.photos) if (l.photos.has(p)) return false;
    return true;
  };
  // Le meilleur voisin de chaque groupe, parmi ceux qui le précèdent ; recalculé seulement quand il a changé.
  const near: { at: number; s: number }[] = [];
  const look = (i: number) => {
    let s = min;
    let at = -1;
    for (let j = 0; j < i; j++) {
      if (!list[j].alive) continue;
      const v = like(list[i], list[j]);
      if (v > s && apart(list[i], list[j])) {
        s = v;
        at = j;
      }
    }
    near[i] = { at, s };
  };
  for (let i = 0; i < list.length; i++) look(i);
  for (;;) {
    let i = -1;
    let s = min;
    for (let k = 0; k < list.length; k++)
      if (list[k].alive && near[k].at >= 0 && near[k].s > s) {
        s = near[k].s;
        i = k;
      }
    if (i < 0) break;
    const j = near[i].at;
    const a = list[j];
    const b = list[i];
    a.ids.push(...b.ids);
    b.photos.forEach((p) => a.photos.add(p));
    add(a.sum, b.sum);
    b.alive = false;
    look(j);
    for (let k = 0; k < list.length; k++) {
      if (!list[k].alive || k === j) continue;
      if (near[k].at === i || near[k].at === j) look(k);
      else if (k > j) {
        const v = like(list[k], a);
        if (v > near[k].s && apart(list[k], a)) near[k] = { at: j, s: v };
      }
    }
  }
  return list
    .filter((c) => c.alive)
    .map((c) => {
      const center = unit(c.sum);
      return c.ids.map((i) => ({ i, s: dot(faces[i].emb, center) })).sort((x, y) => y.s - x.s).map((x) => x.i);
    });
}

/**
 * Les groupes d'inconnus, faits une fois puis seulement amputés des visages qui trouvent leur nom (et complétés si un
 * visage redevient inconnu : « Annuler », personne oubliée). L'ordre et le contenu de la liste ne bougent donc pas pendant
 * qu'on répond.
 */
export class Grouper {
  private base: number[][] = [];
  private seen = new Set<number>();

  constructor(private readonly faces: FaceInfo[]) {}

  groups(unknown: number[]): number[][] {
    const fresh = unknown.filter((i) => !this.seen.has(i));
    if (fresh.length) {
      this.base.push(...groupFaces(this.faces, fresh));
      for (const i of fresh) this.seen.add(i);
    }
    const now = new Set(unknown);
    return this.base.map((g) => g.filter((i) => now.has(i))).filter((g) => g.length);
  }
}

/**
 * `grouping` : les groupes d'une fois précédente (`Grouper`) ; les refaire prend 40 s pour 20 000 visages, alors que le
 * reste est immédiat.
 */
export function recognize(faces: FaceInfo[], people: Person[], tags: Map<string, FaceTag>, grouping: Grouper = new Grouper(faces)): Recognized {
  const who: Recognized['who'] = faces.map(() => undefined);
  const known = new Set(people.map((p) => p.id));
  const confirmed = new Map<string, FaceInfo[]>();
  /** Personnes déjà placées sur chaque photo : une seule fois chacune. */
  const taken = new Set<string>();
  faces.forEach((f, i) => {
    const person = tags.get(f.id)?.person;
    if (!person || !known.has(person)) return;
    who[i] = { person, sure: true, score: 1 };
    taken.add(`${f.photo}\u0000${person}`);
    const list = confirmed.get(person);
    if (list) list.push(f);
    else confirmed.set(person, [f]);
  });

  const modelsOf = (known: Map<string, FaceInfo[]>) =>
    people.flatMap((p) => {
      const list = known.get(p.id);
      return list ? [{ id: p.id, birthYear: p.birthYear, portraits: portraits(list) }] : [];
    });
  const models = modelsOf(confirmed);
  /** Les deux personnes les plus proches. */
  const closest = (emb: Float32Array, year: number | undefined, no: Set<string>, models: ReturnType<typeof modelsOf>) => {
    let first = { person: '', score: -1 };
    let second = -1;
    for (const m of models) {
      const s = likePerson(emb, year, m.portraits, m.birthYear);
      // Une personne refusée ne peut pas être proposée, mais ne compte plus non plus comme rivale.
      if (no.has(m.id)) continue;
      if (s > first.score) {
        second = first.score;
        first = { person: m.id, score: s };
      } else if (s > second) second = s;
    }
    return { ...first, second };
  };

  // Reconnus : les plus sûrs d'abord, pour qu'une personne n'aille qu'à un visage par photo.
  const sure: { i: number; person: string; score: number }[] = [];
  faces.forEach((f, i) => {
    if (who[i]) return;
    const c = closest(f.emb, yearOf(f.time), new Set(tags.get(f.id)?.not), models);
    if (c.person && c.score >= AUTO_MIN && c.score - c.second >= AUTO_MARGIN) sure.push({ i, person: c.person, score: c.score });
  });
  sure.sort((a, b) => b.score - a.score);
  for (const { i, person, score } of sure) {
    const k = `${faces[i].photo}\u0000${person}`;
    if (taken.has(k)) continue;
    taken.add(k);
    who[i] = { person, sure: false, score };
  }

  // Pour demander « C'est Lou ? », les visages reconnus tout seuls comptent aussi : sans eux, un enfant reconnu en 2017 à
  // partir de 2016 ne mènerait pas à 2018. Jamais pour attribuer : une erreur en entraînerait d'autres.
  const wider = new Map([...confirmed].map(([p, l]) => [p, [...l]]));
  who.forEach((w, i) => w && !w.sure && wider.get(w.person)!.push(faces[i]));
  const askModels = modelsOf(wider);

  const unknown = faces.flatMap((f, i) => (!who[i] && f.good ? [i] : []));
  const groups = grouping.groups(unknown).map((ids): FaceGroup => {
    const sum = new Float32Array(faces[ids[0]].emb.length);
    for (const i of ids) add(sum, faces[i].emb);
    const years = ids.map((i) => yearOf(faces[i].time)).filter((y): y is number => y !== undefined).sort((a, b) => a - b);
    const no = new Set(ids.flatMap((i) => tags.get(faces[i].id)?.not ?? []));
    const c = closest(unit(sum), years[years.length >> 1], no, askModels);
    return { faces: ids, photos: new Set(ids.map((i) => faces[i].photo)).size, ask: c.person && c.score >= ASK_MIN ? { person: c.person, score: c.score } : undefined };
  });
  groups.sort((a, b) => b.photos - a.photos || b.faces.length - a.faces.length);
  return { who, groups };
}
