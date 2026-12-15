import { useRef } from 'react';
import { T, duration } from '../i18n';
import { android } from '../platform';
import { LABELS, progressCount, type Shown } from './scanText';
import { TwinCards } from './TwinCards';

/** Progression de l'analyse, avec une estimation du temps restant pour les étapes longues. */
export function ScanScreen({ progress, onStop }: { progress: Shown; onStop: () => void }) {
  const started = useRef<{ phase: string; at: number; done: number }>({ phase: '', at: 0, done: 0 });
  if (started.current.phase !== progress.phase) started.current = { phase: progress.phase, at: performance.now(), done: progress.done };

  const { done, total, phase } = progress;
  const ratio = total ? Math.min(1, done / total) : 0;
  let remaining: string | null = null;
  if ((phase === 'analyze' || phase === 'similar' || phase === 'faces') && done - started.current.done >= 5) {
    const elapsed = (performance.now() - started.current.at) / 1000;
    const rate = (done - started.current.done) / elapsed;
    if (rate > 0 && elapsed > 2) remaining = T.scan.remaining(duration((total - done) / rate));
  }
  const count = progressCount(progress);

  return (
    <section className="scan" aria-live="polite">
      <TwinCards busy />
      <h2>{LABELS[phase]}…</h2>
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)}>
        <div className={total ? 'fill' : 'fill busy'} style={total ? { width: `${ratio * 100}%` } : undefined} />
      </div>
      <p className="count">
        {count}
        {remaining && <span className="muted"> · {remaining}</span>}
      </p>
      {/* Android, la première fois : le téléphone essaie ses façons de calculer (0.13.3). */}
      {phase === 'tuning' && <p className="muted small tuning-note">{T.scan.tuningHelp}</p>}
      <button className="secondary" onClick={onStop}>
        {T.scan.stop}
      </button>
      {/* Android : l'analyse continue écran éteint (service au premier plan, 0.13.2). */}
      {android && <p className="muted small background-note">{T.android.background}</p>}
    </section>
  );
}
