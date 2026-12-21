/** Textes de la progression de l'analyse : l'écran d'analyse et la notification d'Android (0.13.2). */
import { T, bytes, num } from '../i18n';
import type { Progress } from '../analysis/progress';

export type Shown = Progress | { phase: 'listing'; done: number; total: 0 };

export const LABELS: Record<Shown['phase'], string> = {
  listing: T.scan.listing,
  analyze: T.scan.analyze,
  faces: T.scan.faces,
  model: T.scan.model,
  loading: T.scan.loading,
  tuning: T.scan.tuning,
  similar: T.scan.similar,
  pairs: T.scan.pairs,
};

/** « 120 / 500 », octets pour un téléchargement ; rien pour les étapes sans compte. */
export function progressCount({ phase, done, total }: Shown): string {
  if (phase === 'model') return total ? `${bytes(done)} / ${bytes(total)}` : '';
  if (phase === 'listing') return num(done);
  if (phase === 'pairs' || phase === 'loading') return '';
  return `${num(done)} / ${num(total)}`;
}

/** Une ligne : « Reconnaissance des photos : 120 / 500 ». */
export function progressLine(p: Shown): string {
  const count = progressCount(p);
  return count ? `${LABELS[p.phase]} : ${count}` : `${LABELS[p.phase]}…`;
}
