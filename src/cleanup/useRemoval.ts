/** Supprimer des photos (appli PC, Android) et annuler : par lots, avec le compte rendu de ce qui s'est passé. */
import { useState } from 'react';
import { T } from '../i18n';
import type { PhotoInfo } from '../analysis/pairs';
import { addStats } from '../core/statsStore';
import { remover } from '../platform';
import { readRemoveSettings, removeFolders, saveRemoveSettings, type Move, type RemoveMode, type RemoveSettings } from '../platform/removal';
import type { Pending } from './choices';
import { toRemember } from './discarded';
import type { Discarded } from './useDiscarded';
import { usedRanks } from './groups';
import type { Fn } from './params';

/** Ce qu'a donné la dernière suppression. */
export interface Report {
  fn: Fn;
  mode: RemoveMode;
  /** Dossiers « À supprimer » qui ont reçu des photos. */
  folders: string[];
  done: number;
  bytes: number;
  /** Dont copies exactes (stats). */
  exact: number;
  /** De quoi annuler (clé de la photo, sa taille, où elle est, sa place d'origine). */
  moves: (Move & { key: string; size: number; exact: boolean })[];
  failedTrash: number;
  failedMissing: number;
  failedOther: number;
  undone?: number;
}

const REMOVED = { dup: 'removedDup', junk: 'removedJunk', back: 'removedBack' } as const;

/** Compte (ou décompte, après « Annuler ») des photos supprimées dans les stats. */
function count(fn: Fn, n: number, size: number, exact: number, sign: 1 | -1): void {
  addStats(
    { [REMOVED[fn]]: sign * n, removedExact: sign * exact, freed: sign * size, ...(sign === 1 ? { removals: 1 } : { undone: n }) },
    sign === 1 ? { biggestClean: n } : {},
  );
}

/** `memory` : les photos écartées à reconnaître si elles reviennent ; `onGone` : photos parties, leur tri est à oublier. */
export function useRemoval(photos: PhotoInfo[], roots: string[], memory: Discarded, onGone: (keys: string[]) => void) {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [working, setWorking] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [settings, setSettings] = useState<RemoveSettings>(readRemoveSettings);

  /** Rend `false` si l'utilisateur a refusé dans la fenêtre d'Android et que rien n'a bougé. */
  const remove = async (fn: Fn, plan: Pending): Promise<boolean> => {
    if (!remover) return false;
    const targets = plan.remove.map((i) => photos[i]);
    const exactKeys = new Set(plan.plans.filter((p) => p.group.kind === 'exact').flatMap((p) => p.remove.map((i) => photos[i].key)));
    const byPath = new Map(targets.map((p) => [p.path, p]));
    const { mode, folder } = remover.folder ? settings : { mode: 'trash' as const, folder: '' };
    const folders = remover.folder ? removeFolders(settings, usedRanks(targets).map((i) => roots[i]), T.remove.folderName) : [];
    const r: Report = { fn, mode, folders, done: 0, bytes: 0, exact: 0, moves: [], failedTrash: 0, failedMissing: 0, failedOther: 0 };
    const removed: string[] = [];
    const deleted = new Set<string>();
    let cancelled = false;
    let handled = 0;
    setWorking({ done: 0, total: targets.length });
    try {
      for (let i = 0; i < targets.length && !cancelled; i += remover.batch) {
        const batch = targets.slice(i, i + remover.batch);
        const outcomes = await remover.remove({ roots, paths: batch.map((p) => p.path), mode, folder, folderName: T.remove.folderName });
        for (const o of outcomes) {
          const p = byPath.get(o.path)!;
          if (o.ok) {
            r.done++;
            r.bytes += p.size;
            if (exactKeys.has(p.key)) r.exact++;
            removed.push(p.key);
            deleted.add(p.key);
            if (o.movedTo) r.moves.push({ key: p.key, size: p.size, exact: exactKeys.has(p.key), from: o.movedTo, to: o.path });
          } else if (o.error === 'cancelled') cancelled = true;
          else if (o.error === 'trash') r.failedTrash++;
          else if (o.error === 'missing') {
            r.failedMissing++;
            removed.push(p.key); // Plus là : il ne doit plus apparaître.
          } else r.failedOther++;
        }
        handled += batch.length;
        setWorking({ done: handled, total: targets.length });
      }
    } catch {
      // Le lot en cours et les suivants : pas supprimés, le compte rendu le dit.
      r.failedOther += targets.length - handled;
    }
    setGone((g) => new Set([...g, ...removed]));
    // Appli PC seulement : au téléphone, une photo supprimée ne revient pas d'elle-même.
    const discarded = remover.folder ? toRemember(plan).map((i) => photos[i]).filter((p) => deleted.has(p.key)) : [];
    if (discarded.length) memory.remember(discarded);
    onGone(removed);
    if (r.done) count(fn, r.done, r.bytes, r.exact, 1);
    setWorking(null);
    if (cancelled && !removed.length) return false;
    setReport(r);
    return true;
  };

  const undo = async () => {
    if (!remover || !report) return;
    const outcomes = await remover.restore(report.moves.map(({ from, to }) => ({ from, to })));
    const ok = new Set(outcomes.filter((o) => o.ok).map((o) => o.path));
    const back = report.moves.filter((m) => ok.has(m.to));
    // Refusé dans la fenêtre d'Android : « Annuler » reste proposé.
    if (!back.length && outcomes.some((o) => o.error === 'cancelled')) return;
    const keys = new Set(back.map((m) => m.key));
    setGone((g) => new Set([...g].filter((k) => !keys.has(k))));
    if (keys.size) memory.forget(photos.filter((p) => keys.has(p.key)));
    if (back.length) count(report.fn, back.length, back.reduce((s, m) => s + m.size, 0), back.filter((m) => m.exact).length, -1);
    // Android annule par lots : ceux qui restent peuvent encore l'être.
    setReport({ ...report, moves: remover.folder ? [] : report.moves.filter((m) => !ok.has(m.to)), undone: (report.undone ?? 0) + back.length });
  };

  return {
    gone,
    working,
    report,
    settings,
    setSettings: (s: RemoveSettings) => (setSettings(s), saveRemoveSettings(s)),
    remove,
    undo,
    closeReport: () => setReport(null),
  };
}
