import { T } from '../i18n';

/** Déjà écartées ? : ce que l'appli retient des photos supprimées, et de quoi l'oublier. Rien si elle ne retient rien. */
export function BackSettings({ count, onForget }: { count: number; onForget: () => void }) {
  if (!count) return null;
  return (
    <details className="settings" data-testid="memory">
      <summary>{T.back.memory(count)}</summary>
      <p className="muted small">{T.back.memoryHelp}</p>
      <button className="secondary" onClick={onForget}>
        {T.back.forget}
      </button>
    </details>
  );
}
