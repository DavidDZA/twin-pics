/** Réglages retenus du ménage : curseurs des doublons et des photos inutiles, dernière fonction ouverte. */
import { useState } from 'react';
import type { Params } from '../analysis/pairs';
import { readJson, readSetting, saveJson, saveSetting } from '../core/settings';
import { DEFAULTS } from './groups';
import { JUNK_DEFAULTS, JUNK_REASONS, type JunkParams } from './junk';

/** Les trois fonctions, séparées : doublons, photos inutiles, photos déjà écartées. */
export const FNS = ['dup', 'junk', 'back'] as const;
export type Fn = (typeof FNS)[number];

/** Les réglages par défaut, avec les nombres valables de ceux enregistrés. */
function numbers<T extends object>(raw: unknown, defaults: T): T {
  if (!raw || typeof raw !== 'object') return { ...defaults };
  const valid = Object.entries(raw).filter(([k, v]) => typeof v === 'number' && typeof defaults[k as keyof T] === 'number');
  return { ...defaults, ...Object.fromEntries(valid) };
}

function readJunkParams(): JunkParams {
  const raw = readJson('junkParams') as Partial<JunkParams> | null;
  const off = Array.isArray(raw?.off) ? raw.off.filter((r) => JUNK_REASONS.includes(r)) : [];
  return { ...numbers(raw, JUNK_DEFAULTS), off };
}

export function useParams() {
  const [params, setParams] = useState<Params>(() => numbers(readJson('params'), DEFAULTS));
  const [junkParams, setJunkParams] = useState<JunkParams>(readJunkParams);
  const [fn, setFn] = useState<Fn>(() => FNS.find((f) => f === readSetting('lastFunction')) ?? 'dup');
  return {
    params,
    junkParams,
    fn,
    setParams: (p: Params) => (setParams(p), saveJson('params', p)),
    setJunkParams: (p: JunkParams) => (setJunkParams(p), saveJson('junkParams', p)),
    setFn: (f: Fn) => (setFn(f), saveSetting('lastFunction', f)),
  };
}
