/** Photos par personne : le filtre (une ou plusieurs personnes, ensemble sur la photo) et le rangement par année. Code pur. */
import type { PeoplePhoto } from './faceScan';
import type { FaceInfo, Recognized } from './recognize';

/** Qui est sur chaque photo (rang de la photo → personne → rang de son visage). */
export function whoIsOn(photos: PeoplePhoto[], faces: FaceInfo[], who: Recognized['who']): Map<string, number>[] {
  const at = new Map(photos.map((p, i) => [p.stamp, i]));
  const out = photos.map(() => new Map<string, number>());
  faces.forEach((f, i) => {
    const w = who[i];
    const p = at.get(f.photo);
    if (w && p !== undefined) out[p].set(w.person, i);
  });
  return out;
}

/** Les photos où **toutes** ces personnes sont ensemble (aucune : toutes les photos). */
export const together = (on: Map<string, number>[], people: string[]): number[] => on.flatMap((m, i) => (people.every((p) => m.has(p)) ? [i] : []));

/** Nombre de photos de chaque personne parmi celles-ci. */
export function countPeople(on: Map<string, number>[], photos: number[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const i of photos) for (const p of on[i].keys()) n.set(p, (n.get(p) ?? 0) + 1);
  return n;
}

export interface MonthFolder {
  /** 0 à 11 ; absent : sans date. */
  month?: number;
  photos: number[];
}
export interface YearFolder {
  year?: number;
  months: MonthFolder[];
  photos: number[];
}

/** Un dossier par année, du plus récent au plus ancien (« sans date » à la fin) ; dans l'année, par mois, dans l'ordre. */
export function byYear(photos: PeoplePhoto[], list: number[]): YearFolder[] {
  const years = new Map<number | undefined, Map<number | undefined, number[]>>();
  const sorted = [...list].sort((a, b) => (photos[a].time ?? 0) - (photos[b].time ?? 0) || (photos[a].info.path < photos[b].info.path ? -1 : 1));
  for (const i of sorted) {
    const t = photos[i].time;
    const d = t === undefined ? undefined : new Date(t);
    const y = d?.getFullYear();
    const m = d?.getMonth();
    if (!years.has(y)) years.set(y, new Map());
    const months = years.get(y)!;
    const l = months.get(m);
    if (l) l.push(i);
    else months.set(m, [i]);
  }
  return [...years]
    .map(([year, months]) => ({ year, months: [...months].map(([month, p]) => ({ month, photos: p })), photos: [...months.values()].flat() }))
    .sort((a, b) => (b.year ?? -Infinity) - (a.year ?? -Infinity));
}
