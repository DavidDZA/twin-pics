/**
 * Modèle des photos « similaires » : DINOv2-small, en deux versions selon l'ordinateur.
 * - **carte graphique** (WebGPU, demi-précision `fp16`, 44 Mo ; `fp32`, 88 Mo, si elle ne calcule pas en
 *   demi-précision) : environ 30 ms par photo ;
 * - **processeur** (WebAssembly, quantifié `q8`, 24 Mo) : environ 280 ms par photo et par worker.
 *
 * Mesuré le 21/11/2026 (tools/vitesse) : les deux versions donnent presque les mêmes ressemblances (écart de 0,035
 * au plus). Un vecteur garde le nom de sa version (`embedId`) : changer de version le fait recalculer, pour ne
 * jamais comparer deux vecteurs de versions différentes.
 */
import { readSetting } from '../core/settings';

export const EMBED_MODEL = 'onnx-community/dinov2-small';

export const embedId = (dtype: string) => `${EMBED_MODEL}@${dtype}`;

/** Le plus gros téléchargement possible (version carte graphique), annoncé avant l'analyse (Mo). */
export const EMBED_SIZE_MB = 45;

/** Le modèle qui reconnaît documents, tickets, captures et mèmes (partie « image » seulement : 43 Mo sur la carte
 * graphique, 86 Mo sur le processeur). */
export const CLIP_MODEL = 'Xenova/mobileclip_s1';
/** Le plus gros téléchargement possible (version processeur, `fp32`), annoncé avant l'analyse (Mo). */
export const CLIP_CPU_MB = 86;
export const clipId = (dtype: string) => `${CLIP_MODEL}@${dtype}`;

/**
 * Le fichier du modèle est-il déjà sur l'appareil (Cache Storage, rempli par Transformers.js) ? Sinon il va être
 * téléchargé : la progression ne dit « Téléchargement » que dans ce cas.
 */
export async function modelCached(repo: string, file: string): Promise<boolean> {
  try {
    const cache = await caches.open('transformers-cache');
    return (await cache.keys()).some((r) => r.url.includes(`/${repo}/`) && r.url.endsWith(`/${file}`));
  } catch {
    return false;
  }
}

/**
 * Précision du modèle sur la carte graphique, d'après ce qu'elle sait faire (`features` de l'adaptateur WebGPU) :
 * demi-précision (`fp16`, deux fois moins lourde) si elle la calcule, sinon pleine précision (`fp32`, 0.12.4 : avant,
 * le processeur prenait le relais, bien plus lent, surtout dans la WebView d'Android où il n'a qu'un cœur par worker).
 * `null` : pas de carte graphique utilisable.
 */
export function gpuDtype(features: { has(name: string): boolean } | null | undefined): 'fp16' | 'fp32' | null {
  if (!features) return null;
  return features.has('shader-f16') ? 'fp16' : 'fp32';
}

interface GpuNavigator {
  gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> };
}

/** La carte graphique (WebGPU) et la précision à lui demander, ou `null`. */
export async function gpuPrecision(): Promise<'fp16' | 'fp32' | null> {
  try {
    const adapter = await (navigator as unknown as GpuNavigator).gpu?.requestAdapter();
    return gpuDtype(adapter?.features);
  } catch {
    return null;
  }
}

/** Le processeur est-il imposé (réglage `device`) ? */
export const forcedDevice = (): 'auto' | 'wasm' => (readSetting('device') === 'wasm' ? 'wasm' : 'auto');
