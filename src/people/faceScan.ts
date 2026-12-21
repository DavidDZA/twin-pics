/**
 * L'analyse des visages, de bout en bout (photos par personne), à part de celle des doublons :
 *
 *   lecture (2 fichiers à la fois) → visages (`faces.worker.ts`, un par cœur) → à qui ils ressemblent (`faceid.worker.ts`)
 *
 * Chaque photo n'est analysée qu'une fois (table `faces`), même si elle change de dossier (`photoStamp`). Comme pour les
 * doublons, la recherche n'attend pas le modèle : les visages trouvés patientent (40 Ko chacun).
 */
import { db, photoKey } from '../core/db';
import { ASK_MIN_PX, ASK_MIN_SCORE, FACE_VERSION, faceId, photoStamp, type FaceIdMessage, type FaceIdRequest, type FindRequest, type FindResult, type PhotoFacesRow } from './faces';
import type { FoundFile, Listing } from '../platform/listing';
import { nameOf } from '../platform/filetypes';
import type { PhotoInfo } from '../analysis/pairs';
import { nameDay, nameTime } from '../analysis/nameDate';
import type { FaceInfo } from './recognize';
import { Limiter, poolSize, READS_AT_ONCE, WorkerPool } from '../analysis/pool';
import { forcedDevice } from '../analysis/model';
import { abortError, type Progress } from '../analysis/progress';

export interface PeoplePhoto {
  stamp: string;
  info: PhotoInfo;
  /** Pour ranger par année : date de prise de vue, sinon le jour lu dans le nom du fichier. */
  time?: number;
}

export interface FaceScanResult {
  photos: PeoplePhoto[];
  files: Map<string, FoundFile>;
  faces: FaceInfo[];
  unreadable: number;
  unsupported: number;
  videos: number;
  analyzed: number;
  device?: 'webgpu' | 'wasm';
  seconds: number;
}

/** Le modèle n'a pas pu être téléchargé ou préparé. */
export class FaceModelError extends Error {}

/** Photos dont les visages attendent le modèle. */
const WAITING = 400;
const SAVE_EVERY = 60;

interface FaceModel {
  pool: WorkerPool<FaceIdRequest, FaceIdMessage>;
  device: 'webgpu' | 'wasm';
}

function loadFaceModel(onBytes: (loaded: number, total: number) => void, signal: AbortSignal): Promise<FaceModel> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./faceid.worker.ts', import.meta.url), { type: 'module' });
    const stop = (err: Error) => {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
      reject(err);
    };
    const onAbort = () => stop(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = (e: MessageEvent<FaceIdMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onBytes(m.loaded, m.total);
      else if (m.type === 'ready') {
        signal.removeEventListener('abort', onAbort);
        resolve({ pool: new WorkerPool([worker]), device: m.device });
      } else if (m.type === 'error') stop(new Error(m.error));
    };
    worker.onerror = (e) => stop(new Error(e.message || 'worker'));
    worker.postMessage({ type: 'load', device: forcedDevice() } satisfies FaceIdRequest);
  });
}

export async function scanFaces(listing: Listing, opts: { signal: AbortSignal; onProgress: (p: Progress) => void }): Promise<FaceScanResult> {
  const start = performance.now();
  const { signal, onProgress } = opts;
  if (signal.aborted) throw abortError();

  // Une entrée par photo : deux copies exactes du même fichier n'en font qu'une (le dossier le plus haut l'emporte).
  const entries = new Map<string, FoundFile>();
  for (const f of [...listing.images].sort((a, b) => a.rank - b.rank)) {
    const stamp = photoStamp(f.path, f.size, f.lastModified);
    if (!entries.has(stamp)) entries.set(stamp, f);
  }
  const stamps = [...entries.keys()];
  const rows = new Map<string, PhotoFacesRow>();
  for (const r of await db.faces.bulkGet(stamps)) if (r && r.v === FACE_VERSION) rows.set(r.photo, r);
  const todo = stamps.filter((s) => !rows.has(s));

  let device: 'webgpu' | 'wasm' | undefined;
  if (todo.length) {
    const keyOf = (s: string) => {
      const f = entries.get(s)!;
      return photoKey(f.path, f.size, f.lastModified);
    };
    const thumbs = new Set((await db.thumbs.where('key').anyOf(todo.map(keyOf)).primaryKeys()) as string[]);
    const finders = new WorkerPool<FindRequest, FindResult>(
      Array.from({ length: Math.min(poolSize(), todo.length) }, () => new Worker(new URL('./faces.worker.ts', import.meta.url), { type: 'module' })),
    );
    const reads = new Limiter(READS_AT_ONCE);
    const inFlight = new Limiter(poolSize() + READS_AT_ONCE + 2);
    const waiting = new Limiter(WAITING);
    let model: FaceModel | null = null;
    let bytes = { loaded: 0, total: 0 };
    let searched = 0;
    let done = 0;
    let failed = 0;
    let lastError = '';
    const show = () => {
      if (signal.aborted) return;
      // La recherche est bloquée par le modèle : on dit ce qu'il fait.
      if (!model && (waiting.full || searched === todo.length)) {
        if (bytes.total && bytes.loaded < bytes.total) onProgress({ phase: 'model', done: bytes.loaded, total: bytes.total });
        else onProgress({ phase: 'loading', done: 0, total: 0 });
      } else onProgress({ phase: 'faces', done, total: todo.length });
    };
    const loading = loadFaceModel((loaded, total) => ((bytes = { loaded, total }), show()), signal).then((m) => {
      model = m;
      device = m.device;
      show();
      return m;
    });
    let modelFailed: unknown;
    const onAbort = () => {
      finders.terminate(abortError());
      void loading.then((m) => m.pool.terminate(abortError()), () => undefined);
    };
    loading.catch((err) => {
      // Sans modèle, rien à faire : inutile de chercher des visages dans toutes les photos.
      modelFailed = signal.aborted ? err : new FaceModelError(String(err?.message ?? err));
      finders.terminate(err);
    });
    signal.addEventListener('abort', onAbort, { once: true });

    const newRows: PhotoFacesRow[] = [];
    const newAvatars: { id: string; blob: Blob }[] = [];
    const newThumbs: { key: string; blob: Blob }[] = [];
    const flush = async () => {
      const r = newRows.splice(0);
      const a = newAvatars.splice(0);
      const t = newThumbs.splice(0);
      await db.transaction('rw', db.faces, db.avatars, db.thumbs, async () => {
        await db.avatars.bulkPut(a);
        await db.thumbs.bulkPut(t);
        await db.faces.bulkPut(r);
      });
    };
    const writes: Promise<void>[] = [];
    const save = (row: PhotoFacesRow) => {
      rows.set(row.photo, row);
      newRows.push(row);
      if (newRows.length >= SAVE_EVERY) writes.push(flush());
    };
    const jobs: Promise<void>[] = [];
    const finish = () => (done++, show());

    onProgress({ phase: 'faces', done: 0, total: todo.length });
    try {
      await Promise.all(
        todo.map((stamp) =>
          inFlight.run(async () => {
            if (signal.aborted) throw abortError();
            const buffer = await reads.run(() => entries.get(stamp)!.read()).catch(() => null);
            const key = keyOf(stamp);
            const r = buffer && (await finders.call({ id: 0, buffer, thumb: !thumbs.has(key) }, [buffer]));
            searched++;
            if (!r || (!r.ok && r.error !== 'decode')) {
              // Photo disparue, ou panne du détecteur : rien en base, elle sera reprise la prochaine fois.
              if (r) {
                failed++;
                lastError = r.error ?? '';
              }
              return finish();
            }
            if (r.thumb) newThumbs.push({ key, blob: r.thumb });
            const base = { photo: stamp, v: FACE_VERSION, time: r.time, width: r.width, height: r.height };
            if (!r.faces.length) {
              save({ ...base, faces: [], error: r.error });
              return finish();
            }
            await waiting.acquire();
            jobs.push(
              (async () => {
                try {
                  const m = await loading;
                  const msg = await m.pool.call(
                    { type: 'embed', faces: r.faces.map((f) => f.aligned) },
                    r.faces.map((f) => f.aligned.buffer as ArrayBuffer),
                  );
                  if (msg.type === 'vectors') {
                    r.faces.forEach((f, i) => newAvatars.push({ id: faceId(stamp, i), blob: f.avatar }));
                    save({ ...base, faces: r.faces.map((f, i) => ({ ...f.box, px: f.px, emb: msg.vectors[i] })) });
                  } else if (msg.type === 'failed') {
                    failed++;
                    lastError = msg.error;
                  }
                } finally {
                  waiting.release();
                  finish();
                }
              })(),
            );
            // Une erreur (arrêt, modèle en panne) est relue plus bas, par `loading` ou le signal.
            jobs[jobs.length - 1].catch(() => undefined);
            show();
          }),
        ),
      );
      show();
      await loading;
      await Promise.all(jobs);
      if (signal.aborted) throw abortError();
      if (failed && failed === todo.length) throw new Error(lastError);
    } catch (err) {
      throw signal.aborted ? abortError() : (modelFailed ?? err);
    } finally {
      signal.removeEventListener('abort', onAbort);
      finders.terminate();
      void loading.then((m) => m.pool.terminate(), () => undefined);
      writes.push(flush());
      await Promise.all(writes);
    }
  }

  return { ...toResult(entries, rows), unsupported: listing.unsupported, videos: listing.videos, analyzed: todo.length, device, seconds: (performance.now() - start) / 1000 };
}

/** Photos et visages, prêts pour l'affichage. */
export function toResult(entries: Map<string, FoundFile>, rows: Map<string, PhotoFacesRow>): Pick<FaceScanResult, 'photos' | 'files' | 'faces' | 'unreadable'> {
  const photos: PeoplePhoto[] = [];
  const files = new Map<string, FoundFile>();
  const faces: FaceInfo[] = [];
  let unreadable = 0;
  for (const [stamp, f] of entries) {
    const row = rows.get(stamp);
    if (!row || row.error) {
      unreadable++;
      continue;
    }
    const key = photoKey(f.path, f.size, f.lastModified);
    const shot = row.time ?? nameTime(f.path);
    const time = shot ?? nameDay(f.path);
    files.set(key, f);
    photos.push({ stamp, time, info: { key, path: f.path, name: nameOf(f.path), size: f.size, lastModified: f.lastModified, time: shot, width: row.width, height: row.height } });
    row.faces.forEach((x, i) => faces.push({ id: faceId(stamp, i), photo: stamp, emb: x.emb, time, box: { x: x.x, y: x.y, w: x.w, h: x.h }, good: x.px >= ASK_MIN_PX && x.score >= ASK_MIN_SCORE }));
  }
  return { photos, files, faces, unreadable };
}
