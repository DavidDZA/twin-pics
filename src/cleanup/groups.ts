/**
 * Des paires de photos qui se ressemblent (`analysis/pairs.ts`) aux groupes de doublons, avec les seuils choisis :
 * instantané, d'où les curseurs de réglage qui regroupent en direct. Et, pour chaque groupe, la photo proposée à garder.
 */
import { cosine, hamming } from '../analysis/imagehash';
import type { DupKind, Pair, Params, PhotoInfo } from '../analysis/pairs';
import type { JunkReason } from './junk';

/** Nature d'un groupe : trois niveaux de doublons, les photos inutiles (`junk.ts`) et celles déjà écartées (`returning.ts`). */
export type Kind = DupKind | 'junk' | 'back';

/** Réglages par défaut (à ajuster sur de vraies photos : ROADMAP). */
export const DEFAULTS: Params = { nearMax: 8, simMin: 0.9, windowMin: 10 };

/**
 * Marge du garde-fou contre les chaînes : deux groupes « similaires » ne fusionnent que si **toutes** leurs photos
 * se ressemblent au moins à `simMin − CHAIN_SLACK`. Sans lui, A ressemble à B, B à C… et le groupe finit par réunir
 * des photos qui n'ont rien à voir.
 */
export const CHAIN_SLACK = 0.05;

const MINUTE = 60_000;

/** Écart minimal entre deux prises de vue différentes : les dates EXIF sont à la seconde. */
const BURST_GAP = 1000;

/**
 * Rafale cachée parmi les quasi identiques : deux prises de vue presque pareilles ont des dHash aussi proches qu'une photo
 * et sa copie. Leurs dates les trahissent : une copie garde la date de l'originale. Rend les prises de vue à départager
 * (datées, et de la plus grande définition : une copie réduite n'en est pas une), ou `null` si ce n'est pas une rafale.
 * Deux dates trop éloignées (plus que l'écart réglé) ne prouvent rien : un logiciel a pu réécrire celle d'une retouche.
 * Les dates EXIF et celles lues dans les noms sont comparées à part (1 à 3 s d'écart pour une même photo) : une photo et sa
 * copie sans EXIF ne sont pas une rafale. Les photos à date EXIF d'abord : les autres peuvent en être des copies.
 */
export function burstShots(photos: PhotoInfo[], members: number[], window: number): number[] | null {
  const top = Math.max(...members.map((i) => pixels(photos[i])));
  if (!top) return null;
  for (const named of [false, true]) {
    const shots = members.filter((i) => photos[i].time !== undefined && !!photos[i].named === named && pixels(photos[i]) === top);
    const times = shots.map((i) => photos[i].time!).sort((a, b) => a - b);
    if (times.some((t, k) => k > 0 && t - times[k - 1] >= BURST_GAP && t - times[k - 1] <= window)) return shots;
  }
  return null;
}

/** Pourquoi la photo suggérée est proposée. */
export type BestReason = 'original' | 'folder' | 'resolution' | 'sharpness';

export interface Group {
  /** Identifiant stable : dépend seulement des photos du groupe. */
  id: string;
  kind: Kind;
  /** Indices des photos, la suggestion d'abord, puis par date. */
  members: number[];
  /** La suggestion (−1 : pas de suggestion, photos inutiles). */
  best: number;
  reason: BestReason;
  /** Place libérée si l'on ne garde que la suggestion (octets). */
  wasted: number;
  /** Date du groupe (première prise de vue, sinon modification du fichier). */
  time: number;
  /** Photos inutiles : les raisons de chaque photo (indice → raisons) et la plus fréquente. */
  junk?: { reasons: Record<number, JunkReason[]>; main: JunkReason };
  /**
   * Déjà écartées ? Le dossier trié et les jours de la sortie, ses photos gardées (montrées à côté, jamais supprimées ici) et les
   * photos du groupe qui ressemblent à l'une d'elles. `folder` nul : photos déjà supprimées avec Twin Pics.
   */
  back?: { folder: string | null; from: number; to: number; kept: number[]; alike: number[] };
}

/** Chaque photo se décide seule (inutiles, déjà écartées) : pas de suggestion, ni de photo à garder par groupe. */
export const decidedAlone = (g: Group): boolean => !!(g.junk || g.back);

/** Dossiers et noms qui trahissent une copie (messageries, téléchargements, « (1) », « - Copie »). */
const COPY_HINTS = /whatsapp|telegram|messenger|signal|snapchat|download|t[ée]l[ée]charg|copie|copy|\(\d+\)|-\d+\.\w+$/i;

const rankOf = (p: PhotoInfo) => p.rank ?? 0;

function copyPenalty(p: PhotoInfo): number {
  return COPY_HINTS.test(p.path) ? 1 : 0;
}

/**
 * Comparaison « laquelle est l'originale ? » : dans le dossier le plus haut (l'ordre choisi par l'utilisateur), pas dans un
 * dossier de messagerie, la plus ancienne, le chemin le plus court.
 */
function compareOriginal(a: PhotoInfo, b: PhotoInfo): number {
  return rankOf(a) - rankOf(b) || copyPenalty(a) - copyPenalty(b) || a.lastModified - b.lastModified || a.path.length - b.path.length || a.path.localeCompare(b.path);
}

/** Dossiers (leurs rangs) d'où viennent ces photos, dans l'ordre. */
export function usedRanks(photos: PhotoInfo[]): number[] {
  return [...new Set(photos.map(rankOf))].sort((a, b) => a - b);
}

const pixels = (p: PhotoInfo) => (p.width ?? 0) * (p.height ?? 0);

/**
 * La photo à garder, proposée (l'utilisateur décide) :
 * - copies exactes : celle du dossier le plus haut, sinon l'originale (pas celle de WhatsApp, la plus ancienne) ;
 * - quasi identiques : la plus grande (définition), puis le plus gros fichier (moins compressé) ;
 * - similaires : la plus nette (dans une rafale de quasi identiques, parmi les prises de vue : `burstShots`).
 */
export function suggestBest(photos: PhotoInfo[], members: number[], kind: DupKind): { best: number; reason: BestReason } {
  const sorted = [...members].sort((i, j) => {
    const a = photos[i];
    const b = photos[j];
    if (kind === 'near') return pixels(b) - pixels(a) || b.size - a.size || compareOriginal(a, b);
    if (kind === 'similar') return (b.sharpness ?? 0) - (a.sharpness ?? 0) || pixels(b) - pixels(a) || compareOriginal(a, b);
    return compareOriginal(a, b);
  });
  const best = sorted[0];
  // Copies de plusieurs dossiers : c'est l'ordre des dossiers qui a choisi.
  const original = members.some((i) => rankOf(photos[i]) !== rankOf(photos[best])) ? 'folder' : 'original';
  if (kind === 'exact') return { best, reason: original };
  if (kind === 'near') {
    const tie = members.every((i) => pixels(photos[i]) === pixels(photos[best]));
    return { best, reason: tie ? original : 'resolution' };
  }
  return { best, reason: 'sharpness' };
}

/** Empreinte courte (FNV-1a) d'un texte : identifiant de groupe. */
export function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Identifiant d'un groupe : les clés de ses photos, triées. */
export function groupId(photos: PhotoInfo[], members: number[]): string {
  return shortHash(members.map((i) => photos[i].key).sort().join('\n'));
}

/** Les groupes, pour les réglages choisis. */
export function buildGroups(photos: PhotoInfo[], pairs: Pair[], params: Params): Group[] {
  const parent = photos.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const members = new Map<number, number[]>();
  const usedSimilar = new Set<number>();
  const membersOf = (r: number) => members.get(r) ?? [r];
  const union = (a: number, b: number, similar: boolean) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    parent[rb] = ra;
    members.set(ra, [...membersOf(ra), ...membersOf(rb)]);
    members.delete(rb);
    if (similar || usedSimilar.has(rb)) usedSimilar.add(ra);
    usedSimilar.delete(rb);
  };

  // 1. Copies exactes et quasi identiques : reliées directement.
  for (const p of pairs) {
    if (p.kind === 'exact' || (p.kind === 'near' && p.dist! <= params.nearMax)) union(p.a, p.b, false);
  }

  // 2. Similaires : des plus ressemblantes aux moins ressemblantes, avec le garde-fou contre les chaînes.
  const window = params.windowMin * MINUTE;
  const similar = pairs
    .filter((p) => p.kind === 'similar' && p.sim! >= params.simMin && p.dt! <= window)
    .sort((x, y) => y.sim! - x.sim!);
  const floor = params.simMin - CHAIN_SLACK;
  for (const p of similar) {
    const ra = find(p.a);
    const rb = find(p.b);
    if (ra === rb) continue;
    const A = membersOf(ra);
    const B = membersOf(rb);
    let ok = true;
    for (const x of A) {
      for (const y of B) {
        const ex = photos[x].emb;
        const ey = photos[y].emb;
        if (!ex || !ey) continue;
        if (cosine(ex, ey) < floor) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
    }
    if (ok) union(p.a, p.b, true);
  }

  const groups: Group[] = [];
  for (const [root, list] of members) {
    if (list.length < 2) continue;
    const allSame = list.every((i) => photos[i].sha && photos[i].sha === photos[list[0]].sha);
    const shots = allSame || usedSimilar.has(root) ? null : burstShots(photos, list, window);
    const kind: DupKind = allSame ? 'exact' : usedSimilar.has(root) || shots ? 'similar' : 'near';
    const { best, reason } = suggestBest(photos, shots ?? list, kind);
    const when = (i: number) => photos[i].time ?? photos[i].lastModified;
    const rest = list.filter((i) => i !== best).sort((i, j) => when(i) - when(j) || photos[i].path.localeCompare(photos[j].path));
    groups.push({
      id: groupId(photos, list),
      kind,
      members: [best, ...rest],
      best,
      reason,
      wasted: rest.reduce((s, i) => s + photos[i].size, 0),
      time: Math.min(...list.map(when)),
    });
  }
  return groups.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

/** Ressemblance d'une photo avec la suggestion de son groupe, pour l'afficher (et régler les seuils). */
export function likeness(photos: PhotoInfo[], best: number, other: number): { dist?: number; sim?: number } {
  const a = photos[best];
  const b = photos[other];
  const out: { dist?: number; sim?: number } = {};
  if (a.dhash && b.dhash) out.dist = hamming(a.dhash, b.dhash);
  if (a.emb && b.emb) out.sim = cosine(a.emb, b.emb);
  return out;
}
