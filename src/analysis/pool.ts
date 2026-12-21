/** Outils de l'analyse en parallèle : limiter le nombre de tâches simultanées, faire travailler des workers. */

import { phone } from '../platform/phone';

/** Fichiers lus en même temps : un disque dur ralentit beaucoup s'il doit sauter d'un fichier à l'autre. */
export const READS_AT_ONCE = 2;

/**
 * Nombre de workers d'analyse : les cœurs du processeur, moins un pour l'interface (6 au plus ; 3 au plus sur un
 * téléphone, où une photo de 50 Mpx décodée occupe 200 Mo, 2 s'il a 4 Go de mémoire ou moins).
 */
export function poolSize(): number {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  return Math.max(1, Math.min(phone ? (memory > 4 ? 3 : 2) : 6, cores - 1));
}

/** Au plus `max` tâches en même temps ; les autres attendent leur tour, dans l'ordre. */
export class Limiter {
  private running = 0;
  private waiting: (() => void)[] = [];

  constructor(private readonly max: number) {}

  async acquire(): Promise<void> {
    if (this.running < this.max) {
      this.running++;
      return;
    }
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  /** Prend une place s'il y en a une, sans attendre. */
  tryAcquire(): boolean {
    if (this.running >= this.max) return false;
    this.running++;
    return true;
  }

  /** Plus de place libre. */
  get full(): boolean {
    return this.running >= this.max;
  }

  release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.running--;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await fn();
    } finally {
      this.release();
    }
  }

  /** Tâches en cours (pour les tests). */
  get active(): number {
    return this.running;
  }
}

/** Le minimum d'un worker : de quoi lui envoyer un message et recevoir sa réponse. */
export interface WorkerLike {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

interface Job<Req, Res> {
  req: Req;
  transfer: Transferable[];
  resolve: (r: Res) => void;
  reject: (e: unknown) => void;
}

/**
 * Des workers qui traitent une demande à la fois chacun : `call` attend qu'un worker soit libre, lui envoie la
 * demande et rend sa réponse (le message suivant de ce worker).
 */
export class WorkerPool<Req, Res> {
  private idle: WorkerLike[];
  private current = new Map<WorkerLike, Job<Req, Res>>();
  private queue: Job<Req, Res>[] = [];
  private closed: unknown = null;

  constructor(private readonly workers: WorkerLike[]) {
    this.idle = [...workers];
    for (const w of workers) {
      w.onmessage = (e) => {
        const job = this.current.get(w);
        this.current.delete(w);
        this.idle.push(w);
        job?.resolve(e.data as Res);
        this.next();
      };
      w.onerror = (e) => {
        const job = this.current.get(w);
        this.current.delete(w);
        this.idle.push(w);
        job?.reject(new Error(e.message || 'worker'));
        this.next();
      };
    }
  }

  call(req: Req, transfer: Transferable[] = []): Promise<Res> {
    if (this.closed) return Promise.reject(this.closed);
    return new Promise<Res>((resolve, reject) => {
      this.queue.push({ req, transfer, resolve, reject });
      this.next();
    });
  }

  private next(): void {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!;
      const job = this.queue.shift()!;
      this.current.set(w, job);
      w.postMessage(job.req, job.transfer);
    }
  }

  /** Arrête les workers ; les demandes en cours ou en attente échouent avec `reason`. */
  terminate(reason: unknown = new Error('terminé')): void {
    if (this.closed) return;
    this.closed = reason;
    for (const w of this.workers) w.terminate();
    for (const job of [...this.current.values(), ...this.queue]) job.reject(reason);
    this.current.clear();
    this.queue = [];
  }
}

/**
 * Progression de la reconnaissance (modèles), **en photos** : une photo peut passer dans les deux modèles, et n'est
 * finie que quand plus aucun ne l'attend. Le total est connu d'avance : les photos confiées aux modèles pendant
 * l'analyse, plus toutes celles à relire pour eux, annoncées (`start`) avant de commencer à les relire. Jusqu'à la
 * 0.12.3, le total ne comptait que les passages déjà lancés : il grandissait au fil de la relecture (1/10, 10/25,
 * 20/40… 100/100).
 */
export class PhotoProgress {
  private left = new Map<string, number>();
  private finished = 0;

  /** Une photo part dans un modèle, ou va être relue pour eux. */
  start(key: string): void {
    const n = this.left.get(key);
    if (n === 0) this.finished--; // Finie pour un modèle, attendue par l'autre : de nouveau à faire.
    this.left.set(key, (n ?? 0) + 1);
  }

  /** Un modèle a fini cette photo (ou sa relecture est faite, réussie ou non). */
  end(key: string): void {
    const n = Math.max(0, (this.left.get(key) ?? 1) - 1);
    this.left.set(key, n);
    if (n === 0) this.finished++;
  }

  get done(): number {
    return this.finished;
  }

  get total(): number {
    return this.left.size;
  }
}

/**
 * Workers par modèle. Carte graphique : un seul. Processeur : deux sur PC (deux fois plus rapide à deux). Téléphone :
 * chaque worker garde tout le modèle en mémoire (100 à 250 Mo) et la WebView d'Android ne calcule que sur **un cœur
 * par worker** (pas d'isolation cross-origin, donc pas de calcul en parallèle dans ONNX Runtime) : un seul, deux à partir
 * de 8 Go de mémoire et 8 cœurs (0.12.4). Page isolée (`isolated`, si la WebView accepte les en-têtes de MainActivity) :
 * ONNX Runtime calcule déjà sur plusieurs cœurs dans chaque worker, un seul suffit.
 */
export function modelWorkers(device: 'webgpu' | 'wasm' | 'native', phone: boolean, memory: number | undefined, cores: number | undefined, isolated = false): number {
  if (device !== 'wasm') return 1;
  if (!phone) return 2;
  if (isolated) return 1;
  return (memory ?? 0) >= 8 && (cores ?? 0) >= 8 ? 2 : 1;
}
