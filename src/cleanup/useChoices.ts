/**
 * Les choix de l'utilisateur, retenus en base : le tri photo par photo (`marks` pour les doublons, `junkMarks` pour les
 * photos inutiles, `backMarks` pour les déjà écartées, jamais mélangés) et les groupes mis de côté (`labels`, `ignored.ts`).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { T } from '../i18n';
import type { PhotoInfo } from '../analysis/pairs';
import { db, type LabelRow, type MarkRow } from '../core/db';
import { notify } from '../core/notify';
import { sortedStats } from '../core/stats';
import { addStats } from '../core/statsStore';
import { isSorted, type Choice, type Mark } from './choices';
import type { Group } from './groups';
import { coveringLabels, wrongLabels } from './ignored';
import type { Fn } from './params';

const table = (fn: Fn) => ({ dup: db.marks, junk: db.junkMarks, back: db.backMarks })[fn];
const justMarks = (rows: Map<string, MarkRow>) => new Map<string, Mark>([...rows].map(([k, r]) => [k, r.mark]));

export function useChoices(photos: PhotoInfo[]) {
  const [labels, setLabels] = useState<Map<string, LabelRow>>(new Map());
  const [rows, setRows] = useState<Record<Fn, Map<string, MarkRow>>>({ dup: new Map(), junk: new Map(), back: new Map() });
  const marks = useMemo<Record<Fn, Map<string, Mark>>>(() => ({ dup: justMarks(rows.dup), junk: justMarks(rows.junk), back: justMarks(rows.back) }), [rows]);

  useEffect(() => {
    const load = (list: MarkRow[]) => new Map(list.map((r) => [r.key, r]));
    db.labels.toArray().then((all) => setLabels(new Map(all.map((r) => [r.groupId, r]))));
    Promise.all([db.marks.toArray(), db.junkMarks.toArray(), db.backMarks.toArray()]).then(([dup, junk, back]) => setRows({ dup: load(dup), junk: load(junk), back: load(back) }));
  }, []);

  /** Groupes mis de côté par un bouton (aucun pour les déjà écartées : seules les photos gardées le sont). */
  const labelsOf = (fn: Fn) => (fn === 'back' ? [] : wrongLabels(labels.values(), fn === 'junk'));

  /** Oublie le tri de ces photos. */
  const drop = (fn: Fn, keys: string[]) => {
    setRows((m) => {
      const n = new Map(m[fn]);
      for (const k of keys) n.delete(k);
      return { ...m, [fn]: n };
    });
    void table(fn).bulkDelete(keys);
  };

  /** Remet des groupes mis de côté. */
  const restore = async (list: LabelRow[]) => {
    setLabels((m) => {
      const n = new Map(m);
      for (const r of list) n.delete(r.groupId);
      return n;
    });
    await db.labels.bulkDelete(list.map((r) => r.groupId));
  };

  const ignore = (group: Group) => {
    const row: LabelRow = { groupId: group.id, verdict: 'wrong', kind: group.kind, keys: group.members.map((i) => photos[i].key), at: Date.now() };
    setLabels((m) => new Map(m).set(group.id, row));
    void db.labels.put(row);
    addStats({ ignored: 1 });
    notify({ text: T.ignored.done, action: { label: T.remove.undo, run: () => void restore([row]) } });
  };

  const restoreGroup = (fn: Fn, group: Group) => {
    const all = labelsOf(fn);
    const keys = new Set(group.members.map((i) => photos[i].key));
    // Mis de côté par le tri : ses photos gardées redeviennent à trier.
    drop(fn, [...keys].filter((k) => marks[fn].get(k) === 'keep'));
    void restore(fn === 'junk' ? all.filter((l) => l.keys.some((k) => keys.has(k))) : coveringLabels(group, photos, all));
  };

  /** Les choix à effacer d'une fonction : photos triées et groupes mis de côté de ces dossiers. */
  const choicesOf = (fn: Fn) => {
    const here = new Set(photos.map((p) => p.key));
    const aside = labelsOf(fn).filter((l) => l.keys.some((k) => here.has(k)));
    return { keys: [...here].filter((k) => marks[fn].has(k)), aside };
  };

  const reset = (fn: Fn) => {
    const { keys, aside } = choicesOf(fn);
    drop(fn, keys);
    void restore(aside);
  };

  /** Enregistre le tri d'un groupe ; `shown` : tous les groupes proposés (stats : tout est trié ?). */
  const save = useCallback(
    (fn: Fn, group: Group, choice: Choice, shown: Group[]) => {
      const at = Date.now();
      const saved: MarkRow[] = Object.entries(choice).map(([key, mark]) => ({ key, mark, groupId: group.id, at }));
      const before = marks[fn];
      const fresh = saved.filter((r) => !before.has(r.key));
      if (fresh.length) {
        const times = new Map(group.members.map((i) => [photos[i].key, photos[i].time]));
        const { plus, record } = sortedStats(fresh.map((r) => ({ mark: r.mark, time: times.get(r.key) })));
        if (fn === 'dup' && !isSorted(group, photos, before)) {
          const kept = saved.filter((r) => r.mark === 'keep').length;
          Object.assign(plus, { groups: 1, keptAll: kept === saved.length ? 1 : 0, noneKept: kept ? 0 : 1 });
          record.biggestGroup = saved.length;
        }
        // Dernière photo de la liste : tout est trié.
        const after = new Map([...before, ...saved.map((r) => [r.key, r.mark] as const)]);
        if (shown.every((g) => isSorted(g, photos, after)) && !shown.every((g) => isSorted(g, photos, before))) plus.perfect = 1;
        addStats(plus, record);
      }
      setRows((m) => {
        const n = new Map(m[fn]);
        for (const r of saved) n.set(r.key, r);
        return { ...m, [fn]: n };
      });
      void table(fn).bulkPut(saved);
    },
    [marks, photos],
  );

  return { labels, rows, marks, drop, ignore, restoreGroup, choicesOf, reset, save };
}

export type Choices = ReturnType<typeof useChoices>;
