/**
 * Les modèles calculés par le téléphone (appli Android, `ModelsPlugin.java`, 0.13) au lieu de la page : la WebView
 * d'Android ne calcule que sur un cœur par modèle (docs/ARCHITECTURE.md § 3.6), le moteur natif sur plusieurs.
 *
 * Pour le reste de l'analyse (`scan.ts`), un modèle natif ressemble à un modèle de la page : un `WorkerPool` dont le
 * « worker » transmet chaque photo au téléphone. La photo part en carré RVB de 256 px (`squareRgb`) : le carré central
 * que Transformers.js donnerait à MobileCLIP, et qui contient celui de 224 px de DINOv2. Le téléphone fait le reste
 * (couleurs, normalisation : `Models.java`).
 */
import type { NativeKind, NativeModels } from '../platform/bridge';
import { clipId } from './junk';
import type { EmbedMessage, EmbedRequest, Pixels } from './messages';
import { embedId } from './model';
import { WorkerPool, type WorkerLike } from './pool';

/** Côté du carré envoyé au téléphone. */
export const NATIVE_SIDE = 256;

/**
 * Nom des vecteurs du moteur natif : mêmes fichiers de modèles que dans la page (`q8`, `fp32`), mais une préparation un
 * peu différente (recadrage au pixel près, agrandissement des petites photos) : jamais mélangés avec ceux de la page,
 * une photo déjà vue par la page est recalculée une fois.
 */
export const NATIVE_IDS: Record<NativeKind, string> = { dino: embedId('q8-natif'), clip: clipId('fp32-natif') };

/**
 * Nom des vecteurs d'une version précise (0.13.2 : le téléphone peut choisir DINOv2 `fp32`, `Models.variants`). La façon
 * de calculer (processeur, XNNPACK, puce d'IA) ne change pas le nom : le téléphone ne la garde que si elle donne le même
 * vecteur que le processeur seul.
 */
export function nativeId(kind: NativeKind, dtype: string | undefined): string {
  if (!dtype) return NATIVE_IDS[kind];
  return kind === 'dino' ? embedId(`${dtype}-natif`) : clipId(`${dtype}-natif`);
}

/** Ce que le téléphone a essayé (`ModelsPlugin.tune`), gardé pour les tests du téléphone simulé et le dépannage. */
export const TUNING_KEY = 'native-tuning';

/**
 * Le carré central `side` × `side` de la photo, en RVB (3 octets par pixel), après avoir ramené son petit côté à `side`
 * (comme le `shortest_edge` de Transformers.js). L'analyse fournit déjà un petit côté de 256 px : simple recadrage ;
 * une photo plus petite est agrandie (bilinéaire).
 */
export function squareRgb(p: Pixels, side = NATIVE_SIDE): Uint8Array {
  const short = Math.min(p.width, p.height);
  const scale = side / short;
  const w = short === side ? p.width : Math.max(side, Math.round(p.width * scale));
  const h = short === side ? p.height : Math.max(side, Math.round(p.height * scale));
  const offX = Math.floor((w - side) / 2);
  const offY = Math.floor((h - side) / 2);
  const out = new Uint8Array(side * side * 3);
  const src = p.data;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const o = (y * side + x) * 3;
      if (short === side) {
        const i = ((y + offY) * p.width + (x + offX)) * 4;
        out[o] = src[i];
        out[o + 1] = src[i + 1];
        out[o + 2] = src[i + 2];
        continue;
      }
      // Agrandissement : centre du pixel d'arrivée, ramené dans la photo d'origine.
      const sx = Math.min(p.width - 1, Math.max(0, (x + offX + 0.5) * (p.width / w) - 0.5));
      const sy = Math.min(p.height - 1, Math.max(0, (y + offY + 0.5) * (p.height / h) - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(p.width - 1, x0 + 1);
      const y1 = Math.min(p.height - 1, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;
      for (let c = 0; c < 3; c++) {
        const a = src[(y0 * p.width + x0) * 4 + c];
        const b = src[(y0 * p.width + x1) * 4 + c];
        const d = src[(y1 * p.width + x0) * 4 + c];
        const e = src[(y1 * p.width + x1) * 4 + c];
        out[o + c] = Math.round((a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy);
      }
    }
  }
  return out;
}

/** Octets en base64 (le pont de Capacitor ne transporte que du texte). */
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Un « worker » qui confie chaque photo au téléphone : mêmes messages que `embed.worker.ts`. */
export function nativeWorker(api: NativeModels, kind: NativeKind): WorkerLike {
  const worker: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message) {
      const req = message as EmbedRequest;
      if (req.type !== 'embed') return;
      const reply = (data: EmbedMessage) => worker.onmessage?.({ data } as MessageEvent);
      let data: string;
      try {
        data = toBase64(squareRgb(req.pixels));
      } catch (err) {
        reply({ type: 'failed', id: req.id, error: String(err) });
        return;
      }
      api.embed(kind, data, NATIVE_SIDE).then(
        ({ vector, ms }) => reply({ type: 'vector', id: req.id, vector: Float32Array.from(vector), ms }),
        (err: unknown) => reply({ type: 'failed', id: req.id, error: String((err as Error)?.message ?? err) }),
      );
    },
    terminate() {
      void api.release(kind).catch(() => undefined);
    },
  };
  return worker;
}

export interface NativeModel {
  pool: WorkerPool<EmbedRequest, EmbedMessage>;
  id: string;
  device: 'native';
  threads: number;
  /** Façon de calculer choisie par le téléphone : `cpu`, `xnnpack`, `nnapi` (puce d'IA ou graphique). */
  engine?: string;
}

/**
 * Prépare un modèle sur le téléphone (téléchargé la première fois). « Arrêter » coupe le téléchargement. `onTune` : la
 * première fois, avancée des essais de vitesse du téléphone (0.13.3).
 */
export async function loadNative(
  api: NativeModels,
  kind: NativeKind,
  onBytes: (loaded: number, total: number, cached: boolean) => void,
  signal: AbortSignal,
  onTune?: (done: number, total: number) => void,
): Promise<NativeModel> {
  const stopped = () => new DOMException('Analyse arrêtée', 'AbortError');
  if (signal.aborted) throw stopped();
  // « Arrêter » répond tout de suite : le téléphone, lui, finit l'étape en cours (création d'une session, un essai)
  // avant de s'arrêter, ce qui peut prendre plusieurs secondes (avant la 0.13.2, l'écran attendait).
  let onAbort = () => undefined as void;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => {
      void api.release(kind).catch(() => undefined);
      reject(stopped());
    };
  });
  signal.addEventListener('abort', onAbort, { once: true });
  const loading = api.load(kind, onBytes, onTune);
  // Chargement fini après « Arrêter » : le modèle est libéré par `release` ; rien à attendre ici.
  loading.catch(() => undefined);
  try {
    const { threads, dtype, engine, report } = await Promise.race([loading, aborted]);
    if (signal.aborted) throw stopped();
    if (report) {
      try {
        localStorage.setItem(`${TUNING_KEY}-${kind}`, report);
      } catch {
        // Pas de stockage : tant pis, ce n'est que pour information.
      }
    }
    return { pool: new WorkerPool<EmbedRequest, EmbedMessage>([nativeWorker(api, kind)]), id: nativeId(kind, dtype), device: 'native', threads, engine };
  } catch (err) {
    if (signal.aborted) throw stopped();
    throw err;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
