/** Où en est une analyse, et son arrêt : commun aux doublons (`scan.ts`) et aux visages (`people/faceScan.ts`). */

/**
 * `model` : téléchargement des modèles ; `loading` : leur préparation (déjà sur l'appareil) ; `tuning` : la première
 * fois sur Android, le téléphone essaie ses façons de calculer (0.13.3 ; avant, la barre restait à « 199 Mo / 199 Mo »
 * pendant ces essais) ; `similar` : passage des photos dans les modèles ;
 * `faces` : recherche des visages (`people/faceScan.ts`).
 */
export type Phase = 'analyze' | 'faces' | 'model' | 'loading' | 'tuning' | 'similar' | 'pairs';

export interface Progress {
  phase: Phase;
  done: number;
  total: number;
}

export function abortError(): DOMException {
  return new DOMException('Analyse arrêtée', 'AbortError');
}
