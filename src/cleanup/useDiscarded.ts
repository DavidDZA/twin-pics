/** La mémoire des photos écartées (`discarded.ts`), en base ; et celles qui sont revenues dans les dossiers analysés. */
import { useEffect, useMemo, useState } from 'react';
import type { PhotoInfo } from '../analysis/pairs';
import { db } from '../core/db';
import { discardedRow, matchDiscarded, type DiscardedRow } from './discarded';

export function useDiscarded(photos: PhotoInfo[]) {
  const [rows, setRows] = useState<DiscardedRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [all, marks] = await Promise.all([db.discarded.toArray(), db.backMarks.toArray()]);
      // Revenue puis gardée : ce n'est plus une photo écartée (oubliée ici, pas pendant le tri, où l'on peut changer d'avis).
      const kept = new Set(marks.filter((m) => m.mark === 'keep').map((m) => m.key));
      const back = new Set([...matchDiscarded(photos, all)].filter(([i]) => kept.has(photos[i].key)).map(([, r]) => r.id));
      if (back.size) await db.discarded.bulkDelete([...back]);
      if (!cancelled) setRows(all.filter((r) => !back.has(r.id)));
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [photos]);

  const seen = useMemo(() => new Set(matchDiscarded(photos, rows).keys()), [photos, rows]);

  return {
    count: rows.length,
    seen,
    remember(list: PhotoInfo[]) {
      const at = Date.now();
      const fresh = list.map((p) => discardedRow(p, at));
      setRows((now) => [...new Map([...now, ...fresh].map((r) => [r.id, r])).values()]);
      void db.discarded.bulkPut(fresh).catch(() => undefined);
    },
    /** « Annuler » : la photo est revenue à sa place. */
    forget(list: PhotoInfo[]) {
      const ids = new Set(list.map((p) => discardedRow(p, 0).id));
      setRows((now) => now.filter((r) => !ids.has(r.id)));
      void db.discarded.bulkDelete([...ids]).catch(() => undefined);
    },
    clear() {
      setRows([]);
      void db.discarded.clear().catch(() => undefined);
    },
  };
}

export type Discarded = ReturnType<typeof useDiscarded>;
