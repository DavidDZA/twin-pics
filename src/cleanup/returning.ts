/**
 * « Déjà écartées ? » : des photos supprimées en triant un dossier reviennent avec une nouvelle sauvegarde du téléphone. Elles
 * n'ont plus de double : la recherche des doublons ne les voit pas. Code pur, testé sous Node (docs/MENAGE.md § 4.7).
 *
 * L'utilisateur dit quels dossiers sont **déjà triés**. Deux indices, sur les photos des **autres** dossiers :
 * - **sortie** : prise pendant une sortie du dossier trié, et absente de ce dossier. Rien ne prouve qu'elle a été supprimée
 *   plutôt que jamais copiée : on la propose, gardée d'avance ;
 * - **mémoire** (`discarded.ts`) : l'utilisateur l'a déjà supprimée ici ; à supprimer d'avance.
 */
import { cosine } from '../analysis/imagehash';
import type { Pair, Params, PhotoInfo } from '../analysis/pairs';
import { groupId, shortHash, type Group } from './groups';

/** Les dossiers déjà triés, parmi ceux analysés. */
export interface Reference {
  /** Leurs rangs. */
  ranks: number[];
  /** Début des chemins de chaque dossier analysé (rang → chemin ou nom). */
  bases: string[];
  /** Sous-dossiers pas encore triés : ceux dont le nom commence ainsi (vide : tous sont triés). */
  except: string;
}

/** Une sortie : photos d'un même dossier à moins de 36 h l'une de l'autre (une nuit, un jour sans photo). */
export const OUTING_GAP = 36 * 3_600_000;
/** En dessous, le dossier n'a pas assez de photos de ces jours-là pour dire que la sortie a été triée. */
export const OUTING_MIN = 5;

/** Deux dates EXIF à une seconde ou plus : deux prises de vue (`burstShots`, groups.ts). */
const SHOT_GAP = 1000;
const MINUTE = 60_000;

const inReference = (p: PhotoInfo, ref: Reference) => ref.ranks.includes(p.rank ?? 0);

/** Le dossier trié où est la photo, ou `null` : dans un autre dossier, ou dans un sous-dossier pas encore trié. */
export function sortedFolderOf(p: PhotoInfo, ref: Reference): string | null {
  if (!inReference(p, ref)) return null;
  const base = (ref.bases[p.rank ?? 0] ?? '').replace(/\/+$/, '');
  const dirs = p.path.slice(base.length + 1).split('/').slice(0, -1);
  if (ref.except && dirs.some((d) => d.startsWith(ref.except))) return null;
  return p.path.slice(0, p.path.lastIndexOf('/'));
}

/** Deux prises de vue différentes, malgré des images presque pareilles (rafale) ? Sans dates EXIF proches, on ne sait pas. */
function otherShot(a: PhotoInfo, b: PhotoInfo, window: number): boolean {
  if (a.time === undefined || b.time === undefined || !!a.named !== !!b.named) return false;
  const dt = Math.abs(a.time - b.time);
  return dt >= SHOT_GAP && dt <= window;
}

/**
 * Photos des autres dossiers reliées à une photo d'un dossier trié : `known`, la même photo y est (c'est un doublon, pas un
 * retour) ; `alike`, seulement une ressemblance (rafale, même scène) : une autre prise de vue a été gardée.
 */
export function linksToReference(photos: PhotoInfo[], pairs: Pair[], params: Params, ref: Reference): { known: Set<number>; alike: Set<number> } {
  const known = new Set<number>();
  const alike = new Set<number>();
  const window = params.windowMin * MINUTE;
  // Copies exactes : reliées à la première de leur empreinte seulement (`findPairs`), donc comparées ici par empreinte.
  const shas = new Set(photos.flatMap((p) => (p.sha && inReference(p, ref) ? [p.sha] : [])));
  photos.forEach((p, i) => {
    if (p.sha && shas.has(p.sha) && !inReference(p, ref)) known.add(i);
  });
  for (const { a, b, kind, dist, sim, dt } of pairs) {
    const ra = inReference(photos[a], ref);
    if (ra === inReference(photos[b], ref)) continue;
    const other = ra ? b : a;
    if (kind === 'near' && dist! <= params.nearMax) (otherShot(photos[a], photos[b], window) ? alike : known).add(other);
    else if (kind === 'similar' && sim! >= params.simMin && dt! <= window && sortedFolderOf(photos[ra ? a : b], ref) !== null) alike.add(other);
  }
  return { known, alike };
}

interface Outing {
  folder: string;
  from: number;
  to: number;
  kept: number[];
  members: number[];
}

const dayStart = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const dayEnd = (t: number) => new Date(t).setHours(23, 59, 59, 999);

/** Les sorties des dossiers triés, du premier au dernier jour entiers. */
export function findOutings(photos: PhotoInfo[], ref: Reference, hidden: ReadonlySet<number> = new Set()): Outing[] {
  const byFolder = new Map<string, number[]>();
  photos.forEach((p, i) => {
    if (p.time === undefined || hidden.has(i)) return;
    const folder = sortedFolderOf(p, ref);
    if (folder === null) return;
    const list = byFolder.get(folder);
    if (list) list.push(i);
    else byFolder.set(folder, [i]);
  });
  const out: Outing[] = [];
  for (const [folder, list] of byFolder) {
    list.sort((a, b) => photos[a].time! - photos[b].time!);
    let start = 0;
    for (let k = 1; k <= list.length; k++) {
      if (k < list.length && photos[list[k]].time! - photos[list[k - 1]].time! <= OUTING_GAP) continue;
      const kept = list.slice(start, k);
      if (kept.length >= OUTING_MIN) out.push({ folder, from: dayStart(photos[kept[0]].time!), to: dayEnd(photos[kept[kept.length - 1]].time!), kept, members: [] });
      start = k;
    }
  }
  return out;
}

/**
 * Les groupes à montrer : les photos déjà supprimées ici (`seen`), puis une par sortie, la plus fournie d'abord. `hidden` :
 * photos parties, ou mises de côté.
 */
export function buildReturningGroups(photos: PhotoInfo[], pairs: Pair[], params: Params, ref: Reference | null, seen: ReadonlySet<number>, hidden: ReadonlySet<number>, gone: ReadonlySet<number>): Group[] {
  const { known, alike } = ref ? linksToReference(photos, pairs, params, ref) : { known: new Set<number>(), alike: new Set<number>() };
  const candidate = (i: number) => !hidden.has(i) && !known.has(i) && !(ref && inReference(photos[i], ref));
  const when = (i: number) => photos[i].time ?? photos[i].lastModified;
  const group = (id: string, members: number[], back: NonNullable<Group['back']>): Group => ({
    id,
    kind: 'back',
    members: members.sort((a, b) => when(a) - when(b) || photos[a].path.localeCompare(photos[b].path)),
    best: -1,
    reason: 'original',
    wasted: members.reduce((s, i) => s + photos[i].size, 0),
    time: Math.min(...members.map(when)),
    back,
  });

  const before = [...seen].filter(candidate);
  const groups = before.length ? [group(`s${groupId(photos, before)}`, before, { folder: null, from: 0, to: 0, kept: [], alike: [] })] : [];
  if (!ref?.ranks.length) return groups;

  const outings = findOutings(photos, ref, gone);
  photos.forEach((p, i) => {
    if (p.time === undefined || seen.has(i) || !candidate(i)) return;
    // Plusieurs sorties ce jour-là : celle qui a le plus de photos.
    let best: Outing | null = null;
    for (const o of outings) if (p.time >= o.from && p.time <= o.to && (!best || o.kept.length > best.kept.length)) best = o;
    best?.members.push(i);
  });
  const found = outings
    .filter((o) => o.members.length)
    .map(({ folder, from, to, kept, members }) => group(`r${shortHash(`${folder}\n${from}`)}`, members, { folder, from, to, kept, alike: members.filter((i) => alike.has(i)) }));
  return [...groups, ...found.sort((a, b) => b.members.length - a.members.length || a.time - b.time)];
}

/**
 * Les photos gardées à montrer à côté de celles qui reviennent : pour chacune, les `each` plus proches dans le temps (et, si le
 * modèle a tourné, la plus ressemblante de la même journée), `max` en tout, dans l'ordre des prises de vue.
 */
export function nearestKept(photos: PhotoInfo[], kept: number[], targets: number[], each: number, max: number): number[] {
  const out = new Set<number>();
  const t = (i: number) => photos[i].time ?? 0;
  const lists = targets.map((x) => {
    const near = [...kept].sort((a, b) => Math.abs(t(a) - t(x)) - Math.abs(t(b) - t(x))).slice(0, each);
    const emb = photos[x].emb;
    if (!emb) return near;
    let top = -1;
    let sim = 0.75;
    for (const k of kept) {
      if (!photos[k].emb || Math.abs(t(k) - t(x)) > 12 * 60 * MINUTE) continue;
      const s = cosine(emb, photos[k].emb!);
      if (s > sim) [top, sim] = [k, s];
    }
    return top < 0 ? near : [top, ...near];
  });
  // À tour de rôle : la plus proche de chaque photo d'abord.
  for (let n = 0; n <= each; n++) for (const l of lists) if (l[n] !== undefined && out.size < max) out.add(l[n]);
  return [...out].sort((a, b) => t(a) - t(b));
}
