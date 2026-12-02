import { useEffect, useState } from 'react';

/** Écran de téléphone (portrait étroit ou paysage peu haut) : les photos d'abord, le reste replié. Même règle que `phone.css`. */
export const COMPACT_QUERY = '(max-width: 600px), (max-height: 500px) and (orientation: landscape)';

export function useCompact(): boolean {
  const query = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(COMPACT_QUERY) : null);
  const [compact, setCompact] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const on = () => setCompact(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return compact;
}
