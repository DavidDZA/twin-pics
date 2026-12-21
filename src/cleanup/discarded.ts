/**
 * La mémoire des photos écartées (demandée par l'utilisateur le 21/12/2026) : de quoi les reconnaître si elles reviennent,
 * **jamais la photo** (ni miniature) : son nom, sa taille, sa date et ses empreintes, environ 200 octets. Code pur.
 *
 * On retient une photo dont rien n'a été gardé : inutile, déjà écartée, ou groupe de doublons supprimé en entier. Une copie en
 * trop n'est pas une photo écartée : l'autre exemplaire est toujours là.
 */
import type { PhotoInfo } from '../analysis/pairs';
import type { Pending } from './choices';
import { decidedAlone } from './groups';

export interface DiscardedRow {
  id: string;
  name: string;
  size: number;
  time?: number;
  dhash?: string;
  sha?: string;
  /** Quand elle a été supprimée. */
  at: number;
}

export function discardedRow(p: PhotoInfo, at: number): DiscardedRow {
  return { id: `${p.size}|${p.dhash ?? ''}|${p.name.toLowerCase()}`, name: p.name, size: p.size, time: p.time, dhash: p.dhash, sha: p.sha, at };
}

/** Les photos à retenir d'une suppression (indices). */
export function toRemember(plan: Pending): number[] {
  return plan.plans.flatMap((p) => (decidedAlone(p.group) || !p.keep.length ? p.remove : []));
}

/**
 * La même photo ? Même fichier (empreinte SHA-256, ou même taille et même nom ou même image), ou même image prise à la même
 * seconde (fichier réécrit par une appli). Une ressemblance seule ne suffit pas.
 */
export function samePhoto(p: PhotoInfo, r: DiscardedRow): boolean {
  if (p.sha && r.sha) return p.sha === r.sha;
  const sameImage = !!p.dhash && p.dhash === r.dhash;
  if (p.size === r.size && (sameImage || (!p.dhash && p.name.toLowerCase() === r.name.toLowerCase()))) return true;
  return sameImage && p.time !== undefined && p.time === r.time;
}

/** Les photos déjà écartées (indice → ce qui avait été retenu). */
export function matchDiscarded(photos: PhotoInfo[], rows: DiscardedRow[]): Map<number, DiscardedRow> {
  const out = new Map<number, DiscardedRow>();
  if (!rows.length) return out;
  const index = new Map<string | number, DiscardedRow[]>();
  const add = (k: string | number | undefined, r: DiscardedRow) => k !== undefined && index.set(k, [...(index.get(k) ?? []), r]);
  for (const r of rows) {
    add(r.size, r);
    add(r.dhash, r);
  }
  photos.forEach((p, i) => {
    const found = [...(index.get(p.size) ?? []), ...(p.dhash ? (index.get(p.dhash) ?? []) : [])].find((r) => samePhoto(p, r));
    if (found) out.set(i, found);
  });
  return out;
}
