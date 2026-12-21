/**
 * Essai des visages hors de l'appli, sur un dossier de photos (rien n'est envoyé, tout reste dans `test-results/`, hors du
 * dépôt). Même calcul que l'appli (`faceGeometry.ts`, `people.ts`), avec sharp et onnxruntime-node :
 *   node tools/visages/calibrer.mjs ["photos test"] [auraface.onnx]
 *
 * - `test-results/visages.json` : les visages trouvés (gardés : une relance ne refait que les mesures) ;
 * - `test-results/visages.png` : une ligne par groupe d'inconnus, à vérifier à l'œil ;
 * - ressemblance entre visages d'une même photo : forcément deux personnes, elle doit rester loin de `AUTO_MIN` ;
 * - 12 visages nommés par grand groupe : combien des autres sont retrouvés, combien contredits.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import exifr from 'exifr';
import * as ort from 'onnxruntime-node';
import sharp from 'sharp';
import { alignFace, decodeYunet, DETECT_SIZE, FACE_SIZE } from '../../src/people/faceGeometry';
import { ASK_MIN_PX, ASK_MIN_SCORE, FACE_MIN_PX, FACE_MIN_SCORE, FACE_MODEL_URL } from '../../src/people/faces';
import { AUTO_MIN, dot, recognize, type FaceInfo, type FaceTag } from '../../src/people/recognize';

interface Row {
  file: string;
  time?: number;
  px: number;
  score: number;
  img: string;
  emb: number[];
}

const ROOT = join(import.meta.dirname, '..', '..');
const OUT = join(ROOT, 'test-results');
const [dir = join(ROOT, 'photos test'), modelPath = join(OUT, 'auraface.onnx')] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(jpe?g|png|webp)$/i.test(n) ? [p] : [];
  });

function tensor(rgb: ArrayLike<number>, n: number, f: (v: number) => number, bgr: boolean): ort.Tensor {
  const out = new Float32Array(3 * n * n);
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) out[c * n * n + i] = f(rgb[i * 3 + (bgr ? 2 - c : c)]);
  return new ort.Tensor('float32', out, [1, 3, n, n]);
}

async function find(): Promise<Row[]> {
  if (!existsSync(modelPath)) {
    console.log('Téléchargement d’AuraFace (261 Mo)…');
    writeFileSync(modelPath, Buffer.from(await (await fetch(FACE_MODEL_URL)).arrayBuffer()));
  }
  const open = (p: string) => ort.InferenceSession.create(p, { executionProviders: process.platform === 'win32' ? ['dml', 'cpu'] : ['cpu'], logSeverityLevel: 3 });
  const yunet = await open(join(ROOT, 'src', 'people', 'yunet.onnx'));
  const auraface = await open(modelPath);
  const rows: Row[] = [];
  const files = walk(dir);
  for (const [k, file] of files.entries()) {
    if (k % 100 === 0) console.log(`${k} / ${files.length} photos, ${rows.length} visages`);
    try {
      const big = await sharp(file).rotate().resize(2560, 2560, { fit: 'inside', withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
      const { width: W, height: H } = big.info;
      const s = Math.min(1, DETECT_SIZE / Math.max(W, H));
      const [w, h] = [Math.round(W * s), Math.round(H * s)];
      const small = await sharp(big.data, { raw: { width: W, height: H, channels: 3 } })
        .resize(w, h, { fit: 'fill' })
        .extend({ right: DETECT_SIZE - w, bottom: DETECT_SIZE - h, background: '#000' })
        .raw()
        .toBuffer();
      const o = await yunet.run({ input: tensor(small, DETECT_SIZE, (v) => v, true) });
      const get = (n: string) => o[n].data as Float32Array;
      const levels = [8, 16, 32].map((stride) => ({ stride, cls: get(`cls_${stride}`), obj: get(`obj_${stride}`), bbox: get(`bbox_${stride}`), kps: get(`kps_${stride}`) }));
      const date = (await exifr.parse(file, ['DateTimeOriginal']).catch(() => null))?.DateTimeOriginal;
      for (const b of decodeYunet(levels, w, h, FACE_MIN_SCORE)) {
        const px = b.w * W;
        if (px < FACE_MIN_PX) continue;
        const face = alignFace(big.data, W, H, 3, b.points.map((p, i) => p * (i % 2 ? H : W)));
        const v = (await auraface.run({ [auraface.inputNames[0]]: tensor(face, FACE_SIZE, (x) => (x - 127.5) / 127.5, false) }))[auraface.outputNames[0]].data as Float32Array;
        const n = Math.hypot(...v);
        rows.push({ file, time: date instanceof Date ? date.getTime() : undefined, px, score: b.score, img: Buffer.from(face).toString('base64'), emb: Array.from(v, (x) => x / n) });
      }
    } catch (err) {
      console.log(`${file} : ${String(err).slice(0, 120)}`);
    }
  }
  return rows;
}

const kept = join(OUT, 'visages.json');
const saved: { dir: string; rows: Row[] } | null = existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : null;
const rows = saved?.dir === dir ? saved.rows : await find();
if (saved?.dir !== dir) writeFileSync(kept, JSON.stringify({ dir, rows }));

const faces: FaceInfo[] = rows.map((r, i) => ({ id: String(i), photo: r.file, emb: Float32Array.from(r.emb), time: r.time, good: r.px >= ASK_MIN_PX && r.score >= ASK_MIN_SCORE }));
const { groups } = recognize(faces, [], new Map());
console.log(`${faces.length} visages ; groupes : ${groups.slice(0, 20).map((g) => g.photos).join(', ')}… ; ${groups.filter((g) => g.photos === 1).length} vus une seule fois`);

const same: number[] = [];
for (let i = 0; i < faces.length; i++) for (let j = 0; j < i; j++) if (faces[i].photo === faces[j].photo && faces[i].good && faces[j].good) same.push(dot(faces[i].emb, faces[j].emb));
same.sort((a, b) => b - a);
console.log(`Même photo (deux personnes) : ${same.length} paires, ${same.filter((s) => s >= AUTO_MIN).length} au-dessus de ${AUTO_MIN} (fresques, statues ?) ; médiane ${same[same.length >> 1]?.toFixed(2)}`);

const top = groups.filter((g) => g.photos >= 20);
const tags = new Map<string, FaceTag>();
top.forEach((g, p) => g.faces.slice(0, 12).forEach((i) => tags.set(faces[i].id, { id: faces[i].id, person: String(p), at: 0 })));
const { who } = recognize(faces, top.map((_, p) => ({ id: String(p), name: String(p), at: 0 })), tags);
let found = 0;
let wrong = 0;
top.forEach((g, p) =>
  g.faces.forEach((i) => {
    if (who[i] && !who[i]!.sure) who[i]!.person === String(p) ? found++ : wrong++;
  }),
);
console.log(`${top.length} personnes fréquentes, 12 visages nommés chacune : ${found} retrouvés sur ${top.reduce((s, g) => s + g.faces.length - 12, 0)}, ${wrong} contredits`);

const CELL = 56;
const COLS = 26;
const lines = groups.filter((g) => g.photos > 1).slice(0, 40);
const tiles = await Promise.all(
  lines.flatMap((g, y) =>
    Array.from({ length: Math.min(COLS, g.faces.length) }, (_, x) => g.faces[Math.floor((x * g.faces.length) / Math.min(COLS, g.faces.length))]).map(async (i, x) => ({
      input: await sharp(Buffer.from(rows[i].img, 'base64'), { raw: { width: FACE_SIZE, height: FACE_SIZE, channels: 3 } }).resize(CELL, CELL).png().toBuffer(),
      left: x * CELL,
      top: y * CELL,
    })),
  ),
);
if (tiles.length) await sharp({ create: { width: COLS * CELL, height: lines.length * CELL, channels: 3, background: '#fff' } }).composite(tiles).png().toFile(join(OUT, 'visages.png'));
