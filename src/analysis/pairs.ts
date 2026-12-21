/**
 * Les paires de photos qui se ressemblent, avec les seuils les plus larges (`LIMITS`) : la partie longue, une fois après
 * l'analyse (`pairs.worker.ts`). Les groupes en sont tirés ensuite, à chaque réglage (`cleanup/groups.ts`).
 *
 * Trois niveaux de ressemblance :
 * - **exact** : fichiers identiques octet par octet (même SHA-256), cherchés partout ;
 * - **near** (quasi identiques) : même photo redimensionnée, recompressée, un peu retouchée (dHash proches), cherchées
 *   partout, quelle que soit leur date ;
 * - **similar** (similaires) : même scène, rafale (vecteurs du modèle proches), seulement entre photos prises à peu
 *   de temps d'écart (date EXIF) : deux couchers de soleil pris à des années d'écart ne sont pas des doublons.
 */
import { cosine, hashWords, isUniformHash, popcount32 } from './imagehash';
import type { Quality } from './quality';

/** Les trois niveaux de doublons. */
export type DupKind = 'exact' | 'near' | 'similar';

/** Ce que le regroupement sait d'une photo. */
export interface PhotoInfo {
  key: string;
  path: string;
  name: string;
  size: number;
  lastModified: number;
  /** SHA-256 du fichier : calculé seulement si un autre fichier a la même taille. */
  sha?: string;
  dhash?: string;
  /** Prise de vue (date EXIF, sinon lue dans le nom du fichier), en millisecondes. */
  time?: number;
  /** La date vient du nom du fichier (`nameDate.ts`). */
  named?: boolean;
  /** Vecteur du modèle, normalisé. */
  emb?: Float32Array;
  sharpness?: number;
  width?: number;
  height?: number;
  /** Appareil photo (EXIF) : une capture d'écran n'en a pas. */
  camera?: string;
  /** Mesures de qualité (photos inutiles). */
  quality?: Quality;
  /** Vecteur MobileCLIP, normalisé (photos inutiles). */
  clip?: Float32Array;
  /** Rang de son dossier parmi les dossiers analysés (0 : le plus haut, dont on garde les copies). */
  rank?: number;
}

export interface Pair {
  a: number;
  b: number;
  kind: DupKind;
  /** Distance de Hamming des dHash (quasi identiques). */
  dist?: number;
  /** Similarité cosinus des vecteurs (similaires). */
  sim?: number;
  /** Écart entre les prises de vue, en millisecondes (similaires). */
  dt?: number;
}

export interface Params {
  /** Bits différents au plus entre deux photos « quasi identiques ». */
  nearMax: number;
  /** Similarité minimale entre deux photos « similaires ». */
  simMin: number;
  /** Écart maximal entre deux photos « similaires », en minutes. */
  windowMin: number;
}

/** Seuils les plus larges que proposent les réglages : `findPairs` garde toutes les paires qui les passent. */
export const LIMITS: Params = { nearMax: 16, simMin: 0.75, windowMin: 30 };

const MINUTE = 60_000;

/** Contraste (écart type des niveaux de gris) en dessous duquel une photo est presque vide (`junk.ts`). */
export const EMPTY_CONTRAST = 10;

/**
 * Photo presque vide : noire (prise dans la poche), blanche, unie. Jamais « quasi identique » ni « similaire » : le
 * bruit d'une photo noire donne une empreinte au hasard (31 bits sur 64, à 6 bits d'un ciel bleu sur les photos de
 * l'utilisateur), que seul le contraste trahit.
 */
export function isFlat(p: { dhash?: string; quality?: Quality }): boolean {
  return (!!p.dhash && isUniformHash(p.dhash)) || (!!p.quality && p.quality.contrast < EMPTY_CONTRAST);
}

/** Toutes les paires candidates, avec les seuils les plus larges (`LIMITS`). */
export function findPairs(photos: PhotoInfo[], limits: Params = LIMITS): Pair[] {
  const pairs: Pair[] = [];

  // Copies exactes : chaque copie reliée à la première de son empreinte.
  const bySha = new Map<string, number>();
  photos.forEach((p, i) => {
    if (!p.sha) return;
    const first = bySha.get(p.sha);
    if (first === undefined) bySha.set(p.sha, i);
    else pairs.push({ a: first, b: i, kind: 'exact' });
  });
  const sameFile = (i: number, j: number) => !!photos[i].sha && photos[i].sha === photos[j].sha;

  // Quasi identiques : toutes les empreintes comparées deux à deux (64 bits, très rapide).
  const idx: number[] = [];
  photos.forEach((p, i) => {
    if (p.dhash && !isFlat(p)) idx.push(i);
  });
  const hi = new Uint32Array(idx.length);
  const lo = new Uint32Array(idx.length);
  idx.forEach((i, k) => {
    [hi[k], lo[k]] = hashWords(photos[i].dhash!);
  });
  for (let k = 0; k < idx.length; k++) {
    for (let m = k + 1; m < idx.length; m++) {
      const dist = popcount32(hi[k] ^ hi[m]) + popcount32(lo[k] ^ lo[m]);
      if (dist <= limits.nearMax && !sameFile(idx[k], idx[m])) pairs.push({ a: idx[k], b: idx[m], kind: 'near', dist });
    }
  }

  // Similaires : seulement entre photos datées et proches dans le temps. Pas les images presque uniformes (photos
  // noires prises dans la poche) : le modèle les juge pareilles, mais ce ne sont pas des doublons à départager ;
  // elles vont dans les photos inutiles.
  const timed = photos
    .map((_, i) => i)
    .filter((i) => photos[i].time !== undefined && photos[i].emb && !isFlat(photos[i]))
    .sort((i, j) => photos[i].time! - photos[j].time!);
  const window = limits.windowMin * MINUTE;
  for (let k = 0; k < timed.length; k++) {
    const a = timed[k];
    for (let m = k + 1; m < timed.length; m++) {
      const b = timed[m];
      const dt = photos[b].time! - photos[a].time!;
      if (dt > window) break;
      if (sameFile(a, b)) continue;
      const sim = cosine(photos[a].emb!, photos[b].emb!);
      if (sim >= limits.simMin) pairs.push({ a, b, kind: 'similar', sim, dt });
    }
  }
  return pairs;
}
