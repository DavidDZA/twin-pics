/** Les groupes proposés et ceux mis de côté, pour chaque fonction, d'après les réglages et les choix. */
import { useMemo } from 'react';
import type { ScanResult } from '../analysis/scan';
import type { Params } from '../analysis/pairs';
import { pendingRemoval, type Pending } from './choices';
import { buildGroups, type Group } from './groups';
import { ignoredKeys, keptKeys, splitIgnored, wrongLabels } from './ignored';
import { buildJunkGroups, clipScores, junkReasons, type JunkParams, type JunkPrompts } from './junk';
import junkPrompts from './junkPrompts.json';
import type { Fn } from './params';
import { buildReturningGroups, type Reference } from './returning';
import type { Choices } from './useChoices';

const PROMPTS = junkPrompts as JunkPrompts;

export interface Groups {
  shown: Group[];
  ignored: Group[];
}

/** Ce qu'il faut pour les photos déjà écartées : les dossiers triés, et les photos supprimées ici qui sont revenues. */
export interface BackSource {
  reference: Reference | null;
  seen: ReadonlySet<number>;
}

/** `gone` : photos supprimées pendant la session. */
export function useGroups(result: ScanResult, params: Params, junkParams: JunkParams, { labels, rows, marks }: Choices, gone: ReadonlySet<string>, { reference, seen }: BackSource) {
  const { photos } = result;

  // Doublons.
  const pairs = useMemo(() => (gone.size ? result.pairs.filter((p) => !gone.has(photos[p.a].key) && !gone.has(photos[p.b].key)) : result.pairs), [result, photos, gone]);
  const built = useMemo(() => buildGroups(photos, pairs, params), [photos, pairs, params]);
  const dup = useMemo(() => splitIgnored(built, photos, wrongLabels(labels.values(), false), rows.dup), [built, photos, labels, rows.dup]);

  // Photos inutiles : probabilités du modèle (une fois), raisons et groupes (à chaque réglage).
  const scores = useMemo(() => photos.map((p) => (p.clip ? clipScores(p.clip, PROMPTS) : undefined)), [photos]);
  const reasons = useMemo(() => photos.map((p, i) => junkReasons({ ...p, scores: scores[i] }, junkParams)), [photos, scores, junkParams]);
  const junk = useMemo(() => {
    const aside = new Set([...ignoredKeys(wrongLabels(labels.values(), true)), ...keptKeys(rows.junk)]);
    const hidden = new Set<number>();
    const kept = new Set<number>();
    photos.forEach((p, i) => {
      if (gone.has(p.key) || aside.has(p.key)) hidden.add(i);
      if (gone.has(p.key) || !aside.has(p.key)) kept.add(i);
    });
    return {
      shown: buildJunkGroups(photos, reasons, junkParams, hidden),
      ignored: aside.size ? buildJunkGroups(photos, reasons, junkParams, kept) : [],
    };
  }, [photos, reasons, junkParams, labels, rows.junk, gone]);

  // Déjà écartées ? : les photos gardées ne sont plus proposées.
  const back = useMemo(() => {
    const left = new Set<number>();
    const hidden = new Set<number>();
    const kept = new Set<number>();
    const aside = new Set(keptKeys(rows.back));
    photos.forEach((p, i) => {
      if (gone.has(p.key)) left.add(i);
      if (gone.has(p.key) || aside.has(p.key)) hidden.add(i);
      if (gone.has(p.key) || !aside.has(p.key)) kept.add(i);
    });
    const build = (without: ReadonlySet<number>) => buildReturningGroups(photos, pairs, params, reference, seen, without, left);
    return { shown: build(hidden), ignored: aside.size ? build(kept) : [] };
  }, [photos, pairs, params, reference, seen, rows.back, gone]);

  const groups = useMemo<Record<Fn, Groups>>(() => ({ dup, junk, back }), [dup, junk, back]);
  /** Ce que chaque fonction s'apprête à supprimer. */
  const pending = useMemo<Record<Fn, Pending>>(
    () => ({ dup: pendingRemoval(dup.shown, photos, marks.dup), junk: pendingRemoval(junk.shown, photos, marks.junk), back: pendingRemoval(back.shown, photos, marks.back) }),
    [dup, junk, back, photos, marks],
  );
  return { groups, pending };
}
