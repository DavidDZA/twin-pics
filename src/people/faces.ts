/**
 * Reconnaissance des visages : les modèles, et les messages échangés avec les workers (`faces.worker.ts` : où sont les
 * visages ; `faceid.worker.ts` : à qui ils ressemblent). Ce qu'on en fait : `people.ts`.
 *
 * Modèles choisis le 15/12/2026, essayés sur les photos de l'utilisateur (ARCHITECTURE § 8). Leur licence permet une appli
 * publiée, contrairement à ceux d'InsightFace, les plus connus, réservés à la recherche :
 * - **YuNet** (OpenCV, MIT, 0,2 Mo, livré avec l'appli) ;
 * - **AuraFace** (fal, Apache 2.0, 261 Mo, téléchargé une fois).
 */
import type { FaceBox } from './faceGeometry';
import { nameOf } from '../platform/filetypes';

export const FACE_MODEL = 'fal/AuraFace-v1';
export const FACE_MODEL_URL = `https://huggingface.co/${FACE_MODEL}/resolve/main/glintr100.onnx`;
export const FACE_MODEL_BYTES = 260_694_151;
export const FACE_MODEL_MB = 261;

/**
 * Version de l'analyse des visages : la changer fait tout réanalyser. Attention : le nom d'un visage en base est
 * `<photo>#<rang>` ; si la détection change, les réponses de l'utilisateur ne retrouvent plus leurs visages.
 */
export const FACE_VERSION = 1;

/** Sûreté minimale d'un visage gardé, et taille minimale (px, dans la photo d'origine). */
export const FACE_MIN_SCORE = 0.6;
export const FACE_MIN_PX = 28;
/** Plus petit ou moins sûr : reconnu si possible, mais jamais demandé à l'utilisateur. */
export const ASK_MIN_SCORE = 0.7;
export const ASK_MIN_PX = 40;

/**
 * Une photo, pour les visages : nom, taille et date de modification, sans ses dossiers. Une photo rangée ailleurs garde ainsi
 * ses noms et n'est pas réanalysée ; la même photo dans deux dossiers n'en fait qu'une. Le nom compte : une archive
 * décompressée donne parfois la même date à toutes ses photos, et sur des milliers certaines ont la même taille.
 */
export const photoStamp = (path: string, size: number, lastModified: number) => `${size}-${lastModified}-${nameOf(path)}`;
export const faceId = (photo: string, index: number) => `${photo}#${index}`;

export interface FaceRow extends FaceBox {
  /** Largeur du visage dans la photo d'origine (px). */
  px: number;
  emb: Float32Array;
}

/** Les visages d'une photo (table `faces`). */
export interface PhotoFacesRow {
  photo: string;
  v: number;
  faces: FaceRow[];
  time?: number;
  width?: number;
  height?: number;
  /** Photo illisible. */
  error?: string;
}

export interface FindRequest {
  id: number;
  buffer: ArrayBuffer;
  /** Refaire la miniature de la photo (absente de la base). */
  thumb: boolean;
}

export interface FoundFace {
  box: FaceBox;
  px: number;
  /** Visage redressé, 112 × 112, RVB. */
  aligned: Uint8ClampedArray;
  avatar: Blob;
}

export interface FindResult {
  id: number;
  ok: boolean;
  error?: string;
  faces: FoundFace[];
  time?: number;
  width?: number;
  height?: number;
  thumb?: Blob;
}

export type FaceIdRequest = { type: 'load'; device: 'auto' | 'wasm' } | { type: 'embed'; faces: Uint8ClampedArray[] };
export type FaceIdMessage =
  | { type: 'progress'; loaded: number; total: number; cached: boolean }
  | { type: 'ready'; device: 'webgpu' | 'wasm' }
  | { type: 'vectors'; vectors: Float32Array[] }
  | { type: 'failed'; error: string }
  | { type: 'error'; error: string };
