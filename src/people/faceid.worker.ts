/**
 * AuraFace, dans un worker : un vecteur de 512 nombres par visage ; deux visages de la même personne ont des vecteurs
 * proches. Carte graphique (WebGPU) si possible, sinon processeur. Téléchargé une fois (261 Mo), gardé par le navigateur.
 */
import * as ort from 'onnxruntime-web/webgpu';
import { FACE_SIZE } from './faceGeometry';
import { FACE_MODEL_BYTES, FACE_MODEL_URL, type FaceIdMessage, type FaceIdRequest } from './faces';
import { gpuPrecision } from '../analysis/model';

const CACHE = 'twin-pics-faces';
let session: ort.InferenceSession | null = null;

const post = (m: FaceIdMessage, transfer: Transferable[] = []) => self.postMessage(m, { transfer });

async function download(): Promise<ArrayBuffer> {
  const cache = await caches.open(CACHE).catch(() => null);
  const kept = await cache?.match(FACE_MODEL_URL).catch(() => undefined);
  if (kept) {
    const b = await kept.arrayBuffer();
    if (b.byteLength === FACE_MODEL_BYTES) return b;
  }
  const r = await fetch(FACE_MODEL_URL);
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const all = new Uint8Array(FACE_MODEL_BYTES);
  let loaded = 0;
  const reader = r.body.getReader();
  post({ type: 'progress', loaded, total: FACE_MODEL_BYTES, cached: false });
  let shown = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.length > FACE_MODEL_BYTES) throw new Error('taille inattendue');
    all.set(value, loaded);
    loaded += value.length;
    if (loaded - shown > 1_000_000) {
      shown = loaded;
      post({ type: 'progress', loaded, total: FACE_MODEL_BYTES, cached: false });
    }
  }
  if (loaded !== FACE_MODEL_BYTES) throw new Error('téléchargement incomplet');
  post({ type: 'progress', loaded, total: FACE_MODEL_BYTES, cached: false });
  // Disque plein : il sera retéléchargé, l'analyse marche quand même.
  await cache?.put(FACE_MODEL_URL, new Response(all)).catch(() => undefined);
  return all.buffer;
}

async function embed(faces: Uint8ClampedArray[]): Promise<Float32Array[]> {
  const n = FACE_SIZE * FACE_SIZE;
  const out: Float32Array[] = [];
  for (const rgb of faces) {
    const input = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (rgb[i * 3 + c] - 127.5) / 127.5;
    const res = await session!.run({ [session!.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, FACE_SIZE, FACE_SIZE]) });
    const v = new Float32Array(res[session!.outputNames[0]].data as Float32Array);
    let s = 0;
    for (const x of v) s += x * x;
    s = Math.sqrt(s) || 1;
    out.push(v.map((x) => x / s));
  }
  return out;
}

async function load(wanted: 'auto' | 'wasm'): Promise<void> {
  const model = await download();
  const gpu = wanted === 'auto' && (await gpuPrecision());
  for (const device of gpu ? (['webgpu', 'wasm'] as const) : (['wasm'] as const)) {
    try {
      session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: [device] });
      // Passage à vide : prépare les calculs, et vérifie que la carte graphique sait les faire.
      const [v] = await embed([new Uint8ClampedArray(FACE_SIZE * FACE_SIZE * 3).fill(128)]);
      if (!v.every(Number.isFinite)) throw new Error('résultat invalide');
      return post({ type: 'ready', device });
    } catch (err) {
      if (device === 'wasm') throw err;
    }
  }
}

self.onmessage = async (e: MessageEvent<FaceIdRequest>) => {
  const req = e.data;
  if (req.type === 'load') {
    try {
      await load(req.device);
    } catch (err) {
      post({ type: 'error', error: String((err as Error).message ?? err) });
    }
    return;
  }
  try {
    const vectors = await embed(req.faces);
    post({ type: 'vectors', vectors }, vectors.map((v) => v.buffer));
  } catch (err) {
    post({ type: 'failed', error: String(err) });
  }
};
