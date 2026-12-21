/**
 * Charger les modèles d'une analyse, DINOv2 (photos similaires) et MobileCLIP (photos inutiles), en parallèle et avec une
 * seule progression. Sur Android, le moteur natif du téléphone d'abord (`nativeModel.ts`) ; sinon, dans des workers de la
 * page (`embed.worker.ts`, `clip.worker.ts`).
 */
import { phone } from '../platform/phone';
import type { NativeKind } from '../platform/bridge';
import type { EmbedMessage, EmbedRequest, ModelDevice } from './messages';
import { clipId, embedId, forcedDevice } from './model';
import { loadNative } from './nativeModel';
import { modelWorkers, WorkerPool } from './pool';
import { abortError, type Progress } from './progress';

export interface Model {
  pool: WorkerPool<EmbedRequest, EmbedMessage>;
  id: string;
  device: ModelDevice;
  /** Moteur natif : fils de calcul (partagés par les deux modèles). */
  threads?: number;
  /** Moteur natif : `cpu`, `xnnpack` ou `nnapi` (puce d'IA ou graphique). */
  engine?: string;
}

type OnBytes = (loaded: number, total: number, cached: boolean) => void;

/** Chaque modèle dans la page. `make` crée le worker, écrit en toutes lettres pour que Vite l'empaquette. */
const WEB: Record<NativeKind, { make: () => Worker; idOf: (dtype: string) => string }> = {
  dino: { make: () => new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' }), idOf: embedId },
  clip: { make: () => new Worker(new URL('./clip.worker.ts', import.meta.url), { type: 'module' }), idOf: clipId },
};

/** Un worker et son modèle. « Arrêter » coupe aussi un chargement en cours (téléchargement, préparation). */
function startWorker(make: () => Worker, device: 'auto' | 'wasm', onBytes: OnBytes, signal: AbortSignal) {
  return new Promise<{ worker: Worker; device: ModelDevice; dtype: string }>((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const worker = make();
    const stop = (err: Error) => {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
      reject(err);
    };
    const onAbort = () => stop(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = (e: MessageEvent<EmbedMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onBytes(m.loaded, m.total, m.cached);
      else if (m.type === 'ready') {
        signal.removeEventListener('abort', onAbort);
        resolve({ worker, device: m.device, dtype: m.dtype });
      } else if (m.type === 'error') stop(new Error(m.error));
    };
    worker.onerror = (e) => stop(new Error(e.message || 'worker'));
    worker.postMessage({ type: 'load', device } satisfies EmbedRequest);
  });
}

/** Le modèle dans la page : un worker (et un second sur le processeur, deux fois plus rapide à deux). */
async function loadWeb(kind: NativeKind, onBytes: OnBytes, signal: AbortSignal): Promise<Model> {
  const { make, idOf } = WEB[kind];
  const first = await startWorker(make, forcedDevice(), onBytes, signal);
  const workers = [first.worker];
  const memory = (navigator as { deviceMemory?: number }).deviceMemory;
  for (let i = 1; i < modelWorkers(first.device, !!phone, memory, navigator.hardwareConcurrency, self.crossOriginIsolated); i++) {
    try {
      workers.push((await startWorker(make, 'wasm', onBytes, signal)).worker);
    } catch {
      // Un seul worker : plus lent, mais ça marche (arrêté : le premier est coupé avec les autres).
      break;
    }
  }
  return { pool: new WorkerPool(workers), id: idOf(first.dtype), device: first.device };
}

/** Sur Android, le moteur natif ; la page s'il est refusé ou en panne, ou si le processeur de la page est imposé. */
async function load(kind: NativeKind, onBytes: OnBytes, onTune: (done: number, total: number) => void, signal: AbortSignal): Promise<Model> {
  const native = forcedDevice() === 'auto' ? phone?.models : undefined;
  if (!native) return loadWeb(kind, onBytes, signal);
  try {
    return await loadNative(native, kind, onBytes, signal, onTune);
  } catch (err) {
    if (signal.aborted) throw err;
    return loadWeb(kind, onBytes, signal);
  }
}

/** Un modèle demandé : son chargement, et ce qu'on en sait une fois chargé. */
export interface Slot {
  promise: Promise<Model | null>;
  model: Model | null;
  error?: string;
  bytes: { loaded: number; total: number; cached: boolean };
  /** Essais de vitesse du téléphone (moteur natif, la première fois). */
  tune?: { done: number; total: number };
  /** Temps passé dans le modèle et nombre de photos : la vitesse affichée dans les résultats. */
  ms: number;
  count: number;
}

export class ModelLoader {
  private readonly slots: Slot[] = [];
  /** L'analyse est finie et attend les modèles : la progression montre leur chargement. */
  private waiting = false;

  constructor(
    private readonly signal: AbortSignal,
    private readonly onProgress: (p: Progress) => void,
  ) {}

  load(kind: NativeKind): Slot {
    const s: Slot = { promise: Promise.resolve(null), model: null, bytes: { loaded: 0, total: 0, cached: false }, ms: 0, count: 0 };
    s.promise = load(
      kind,
      (loaded, total, cached) => {
        s.bytes = { loaded, total, cached };
        this.show();
      },
      (done, total) => {
        s.tune = { done, total };
        this.show();
      },
      this.signal,
    ).then(
      (m) => {
        s.model = m;
        // L'autre modèle attend encore : la progression dit où il en est (pas l'étape de celui qui a fini).
        this.show();
        return m;
      },
      (err) => {
        s.error = String(err?.message ?? err);
        this.show();
        return null;
      },
    );
    this.slots.push(s);
    return s;
  }

  get any(): boolean {
    return this.slots.length > 0;
  }

  private get pending(): Slot[] {
    return this.slots.filter((s) => !s.model && !s.error);
  }

  /** Attend que tous soient prêts (ou en échec), en montrant leur chargement. */
  async ready(): Promise<void> {
    if (!this.pending.length) return;
    this.waiting = true;
    this.show();
    await Promise.all(this.slots.map((s) => s.promise));
    this.waiting = false;
  }

  terminate(reason?: unknown): void {
    for (const s of this.slots) void s.promise.then((m) => m?.pool.terminate(reason));
  }

  private show(): void {
    const { pending } = this;
    if (!this.waiting || !pending.length) return;
    const sum = (list: Slot[], of: (s: Slot) => number) => list.reduce((n, s) => n + of(s), 0);
    // Octets seulement pendant un vrai téléchargement : fini (« 199 Mo / 199 Mo »), on passe à l'étape suivante.
    const downloading = pending.some(({ bytes: b }) => !b.cached && b.total > 0 && b.loaded < b.total);
    const tuning = pending.filter((s) => s.tune);
    if (downloading) this.onProgress({ phase: 'model', done: sum(this.slots, (s) => s.bytes.loaded), total: sum(this.slots, (s) => s.bytes.total) });
    else if (tuning.length) this.onProgress({ phase: 'tuning', done: sum(tuning, (s) => s.tune!.done), total: sum(tuning, (s) => s.tune!.total) });
    // Rien à télécharger : on ne montre pas d'octets, le modèle est seulement relu et préparé.
    else this.onProgress({ phase: 'loading', done: 0, total: 0 });
  }
}
