/**
 * Analyse en arrière-plan sur Android (0.13.2) : pendant l'analyse, un service au premier plan (`AnalysisService.java`)
 * garde l'appli en vie écran éteint ou dans une autre appli, avec une notification qui montre où elle en est. Ici, ce
 * que la page lui envoie : le début, la progression (pas plus d'une fois toutes les 2 s, sauf changement d'étape), la
 * fin (avec un message « Analyse terminée » si l'analyse a abouti).
 */

export interface BackgroundTexts {
  /** Nom de la catégorie de notifications (réglages d'Android). */
  channel: string;
  title: string;
  text: string;
}

export interface BackgroundApi {
  start(texts: BackgroundTexts): void;
  progress(text: string, done: number, total: number): void;
  /** `done` : l'analyse a abouti (notification « Analyse terminée » si l'appli n'est pas à l'écran) ; sinon arrêtée. */
  stop(done?: { title: string; text: string }): void;
}

interface Step {
  phase: string;
  done: number;
  total: number;
}

/** Envoie la progression à la notification, sans l'inonder (le pont de Capacitor et Android ont leur coût). */
export function backgroundReporter<P extends Step>(api: BackgroundApi, describe: (p: P) => string, opts: { every?: number; now?: () => number } = {}) {
  const every = opts.every ?? 2000;
  const now = opts.now ?? (() => Date.now());
  let last = -Infinity;
  let phase = '';
  return (p: P) => {
    const t = now();
    if (p.phase === phase && t - last < every) return;
    phase = p.phase;
    last = t;
    api.progress(describe(p), p.done, p.total);
  };
}
