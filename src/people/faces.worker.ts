/**
 * Les visages d'une photo, dans un worker (plusieurs en parallèle, `faceScan.ts`) : décodage, YuNet (sur le processeur :
 * quelques dizaines de ms, pas la peine d'occuper la carte graphique), puis chaque visage redressé en 112 px, tiré de la
 * photo d'origine (pas de la version réduite : un visage au loin n'y ferait que quelques pixels).
 */
import exifr from 'exifr';
import * as ort from 'onnxruntime-web/webgpu';
import yunetUrl from './yunet.onnx?url';
import { alignFace, decodeYunet, DETECT_SIZE, type FaceBox } from './faceGeometry';
import { FACE_MIN_PX, FACE_MIN_SCORE, type FindRequest, type FindResult, type FoundFace } from './faces';
import { analysisSize } from '../analysis/imagehash';

ort.env.wasm.numThreads = 1;

let session: Promise<ort.InferenceSession> | null = null;
const yunet = () =>
  (session ??= fetch(yunetUrl)
    .then((r) => r.arrayBuffer())
    .then((b) => ort.InferenceSession.create(b, { executionProviders: ['wasm'] })));

/** Comme dans `analyze.worker.ts` : la miniature est commune aux deux fonctions. */
const THUMB_MAX = 200;
const AVATAR = 128;

async function shotDate(buffer: ArrayBuffer): Promise<number | undefined> {
  try {
    const tags = await exifr.parse(buffer, { pick: ['DateTimeOriginal', 'CreateDate'] });
    const date: unknown = tags?.DateTimeOriginal ?? tags?.CreateDate;
    return date instanceof Date && !isNaN(date.getTime()) ? date.getTime() : undefined;
  } catch {
    return undefined;
  }
}

function canvas(width: number, height: number) {
  const c = new OffscreenCanvas(width, height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
}

async function detect(full: ImageBitmap): Promise<FaceBox[]> {
  const scale = Math.min(1, DETECT_SIZE / Math.max(full.width, full.height));
  const w = Math.max(1, Math.round(full.width * scale));
  const h = Math.max(1, Math.round(full.height * scale));
  const { ctx } = canvas(DETECT_SIZE, DETECT_SIZE);
  ctx.fillRect(0, 0, DETECT_SIZE, DETECT_SIZE);
  ctx.drawImage(full, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, DETECT_SIZE, DETECT_SIZE);
  const n = DETECT_SIZE * DETECT_SIZE;
  // YuNet attend du BVR, de 0 à 255.
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    input[i] = data[i * 4 + 2];
    input[n + i] = data[i * 4 + 1];
    input[2 * n + i] = data[i * 4];
  }
  const out = await (await yunet()).run({ input: new ort.Tensor('float32', input, [1, 3, DETECT_SIZE, DETECT_SIZE]) });
  const level = (stride: number) => ({
    stride,
    cls: out[`cls_${stride}`].data as Float32Array,
    obj: out[`obj_${stride}`].data as Float32Array,
    bbox: out[`bbox_${stride}`].data as Float32Array,
    kps: out[`kps_${stride}`].data as Float32Array,
  });
  return decodeYunet([8, 16, 32].map(level), w, h, FACE_MIN_SCORE);
}

async function cut(full: ImageBitmap, box: FaceBox): Promise<FoundFace> {
  const { width: W, height: H } = full;
  const px = box.w * W;
  // Un carré autour du visage, réduit à 320 px au plus : assez pour en tirer 112 px nets.
  const side = Math.max(px, box.h * H) * 2;
  const left = (box.x + box.w / 2) * W - side / 2;
  const top = (box.y + box.h / 2) * H - side / 2;
  const size = Math.max(32, Math.min(320, Math.round(side)));
  const { c, ctx } = canvas(size, size);
  ctx.drawImage(full, left, top, side, side, 0, 0, size, size);
  const points = box.points.map((p, i) => ((i % 2 ? p * H - top : p * W - left) * size) / side);
  const aligned = alignFace(ctx.getImageData(0, 0, size, size).data, size, size, 4, points);
  const avatar = canvas(AVATAR, AVATAR);
  const margin = size * 0.12;
  avatar.ctx.drawImage(c, margin, margin, size - 2 * margin, size - 2 * margin, 0, 0, AVATAR, AVATAR);
  return { box, px, aligned, avatar: await avatar.c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }) };
}

async function find(req: FindRequest): Promise<FindResult> {
  const time = await shotDate(req.buffer);
  let full: ImageBitmap;
  try {
    full = await createImageBitmap(new Blob([req.buffer]), { imageOrientation: 'from-image' });
  } catch {
    return { id: req.id, ok: false, error: 'decode', faces: [], time };
  }
  try {
    const boxes = (await detect(full)).filter((b) => b.w * full.width >= FACE_MIN_PX);
    const faces: FoundFace[] = [];
    for (const b of boxes) faces.push(await cut(full, b));
    let thumb: Blob | undefined;
    if (req.thumb) {
      const t = analysisSize(full.width, full.height, THUMB_MAX);
      const { c, ctx } = canvas(t.width, t.height);
      ctx.drawImage(full, 0, 0, t.width, t.height);
      thumb = await c.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
    }
    return { id: req.id, ok: true, faces, time, width: full.width, height: full.height, thumb };
  } finally {
    full.close();
  }
}

self.onmessage = async (e: MessageEvent<FindRequest>) => {
  try {
    const r = await find(e.data);
    self.postMessage(r, { transfer: r.faces.map((f) => f.aligned.buffer) });
  } catch (err) {
    // Panne du détecteur (pas de la photo) : rien en base, la photo sera reprise la prochaine fois.
    self.postMessage({ id: e.data.id, ok: false, error: `find: ${String(err)}`, faces: [] } satisfies FindResult);
  }
};
