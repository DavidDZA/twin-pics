/**
 * Visages, la partie calcul (code pur, testé sous Node) : lire les sorties de YuNet (où sont les visages), redresser
 * chaque visage en un carré de 112 px (yeux, nez et bouche toujours à la même place) pour le modèle qui le reconnaît.
 */

/** Entrée de YuNet : la photo entière, réduite dans un carré de 640 px (bas et droite remplis de noir). */
export const DETECT_SIZE = 640;
/** Entrée du modèle de reconnaissance. */
export const FACE_SIZE = 112;

/** Un visage, en fractions de la photo (0 à 1) : valable quelle que soit la taille affichée. */
export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  /** Œil gauche de l'image, œil droit, nez, coin gauche de la bouche, coin droit : x, y, x, y… */
  points: number[];
}

/** Sorties de YuNet pour un pas de grille (8, 16 ou 32 px). */
export interface YunetLevel {
  stride: number;
  cls: ArrayLike<number>;
  obj: ArrayLike<number>;
  bbox: ArrayLike<number>;
  kps: ArrayLike<number>;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function iou(a: FaceBox, b: FaceBox): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / (a.w * a.h + b.w * b.h - inter);
}

/**
 * Visages trouvés par YuNet. `width` et `height` : la photo réduite, dans le carré de 640 px. Deux cadres qui se
 * recouvrent à plus de 30 % sont le même visage : le plus sûr reste.
 */
export function decodeYunet(levels: YunetLevel[], width: number, height: number, minScore: number): FaceBox[] {
  const found: FaceBox[] = [];
  for (const { stride, cls, obj, bbox, kps } of levels) {
    const cols = DETECT_SIZE / stride;
    for (let i = 0; i < cols * cols; i++) {
      const score = Math.sqrt(clamp01(cls[i]) * clamp01(obj[i]));
      if (score < minScore) continue;
      const col = i % cols;
      const row = (i - col) / cols;
      const cx = (col + bbox[i * 4]) * stride;
      const cy = (row + bbox[i * 4 + 1]) * stride;
      const w = Math.exp(bbox[i * 4 + 2]) * stride;
      const h = Math.exp(bbox[i * 4 + 3]) * stride;
      const points: number[] = [];
      for (let k = 0; k < 5; k++) points.push(((kps[i * 10 + k * 2] + col) * stride) / width, ((kps[i * 10 + k * 2 + 1] + row) * stride) / height);
      found.push({ x: (cx - w / 2) / width, y: (cy - h / 2) / height, w: w / width, h: h / height, score, points });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const kept: FaceBox[] = [];
  for (const f of found) if (kept.every((k) => iou(k, f) < 0.3)) kept.push(f);
  return kept;
}

/** Place des cinq points dans le carré de 112 px (gabarit d'ArcFace). */
const TEMPLATE = [38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041];

/**
 * Similitude (rotation, échelle, déplacement) qui envoie le carré de 112 px vers l'image : `x' = a·x − b·y + tx`,
 * `y' = b·x + a·y + ty`. Moindres carrés sur les cinq points (en pixels de l'image).
 */
export function faceTransform(points: number[]): { a: number; b: number; tx: number; ty: number } {
  let mx = 0, my = 0, ux = 0, uy = 0;
  for (let i = 0; i < 10; i += 2) {
    mx += TEMPLATE[i] / 5;
    my += TEMPLATE[i + 1] / 5;
    ux += points[i] / 5;
    uy += points[i + 1] / 5;
  }
  let dot = 0, cross = 0, norm = 0;
  for (let i = 0; i < 10; i += 2) {
    const x = TEMPLATE[i] - mx;
    const y = TEMPLATE[i + 1] - my;
    const u = points[i] - ux;
    const v = points[i + 1] - uy;
    dot += x * u + y * v;
    cross += x * v - y * u;
    norm += x * x + y * y;
  }
  const a = dot / norm;
  const b = cross / norm;
  return { a, b, tx: ux - (a * mx - b * my), ty: uy - (b * mx + a * my) };
}

/**
 * Le visage redressé, 112 × 112, en RVB. `data` : pixels de l'image (`channels` par pixel). Un grand visage est réduit
 * en faisant la moyenne de plusieurs points par pixel (sinon la réduction crée de faux détails).
 */
export function alignFace(data: ArrayLike<number>, width: number, height: number, channels: number, points: number[]): Uint8ClampedArray {
  const { a, b, tx, ty } = faceTransform(points);
  const n = Math.min(6, Math.max(1, Math.ceil(Math.hypot(a, b))));
  const out = new Uint8ClampedArray(FACE_SIZE * FACE_SIZE * 3);
  for (let y = 0; y < FACE_SIZE; y++)
    for (let x = 0; x < FACE_SIZE; x++) {
      let r = 0, g = 0, bl = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const px = x + (i + 0.5) / n - 0.5;
          const py = y + (j + 0.5) / n - 0.5;
          const sx = a * px - b * py + tx;
          const sy = b * px + a * py + ty;
          const x0 = Math.floor(sx);
          const y0 = Math.floor(sy);
          const fx = sx - x0;
          const fy = sy - y0;
          for (let k = 0; k < 4; k++) {
            const xx = x0 + (k & 1);
            const yy = y0 + (k >> 1);
            if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
            const w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
            const o = (yy * width + xx) * channels;
            r += data[o] * w;
            g += data[o + 1] * w;
            bl += data[o + 2] * w;
          }
        }
      const o = (y * FACE_SIZE + x) * 3;
      out[o] = r / (n * n);
      out[o + 1] = g / (n * n);
      out[o + 2] = bl / (n * n);
    }
  return out;
}

/** Tête tournée : 0 de face, 1 de profil (le nez est au-dessus d'un œil). */
export function turned(points: number[]): number {
  const [lx, ly, rx, ry, nx, ny] = points;
  const dx = rx - lx;
  const dy = ry - ly;
  const len = dx * dx + dy * dy;
  if (!len) return 1;
  const t = ((nx - lx) * dx + (ny - ly) * dy) / len;
  return Math.min(1, Math.abs(t - 0.5) * 2);
}
