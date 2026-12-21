import { useState } from 'react';
import { readSetting, saveSetting } from '../core/settings';

/**
 * Façon de trier : **grille** (tout le groupe à l'écran, sur PC), **duels** (doublons, deux photos à la fois, sur
 * téléphone) ou **swipe** (photos inutiles, une carte à la fois : je garde / je jette). Par défaut selon l'écran ; le
 * choix de l'utilisateur est retenu pour chaque fonction.
 */
export type SortView = 'grid' | 'duel' | 'swipe';

/** Doublons : grille ou duels ; photos inutiles et déjà écartées : grille ou swipe (je garde / je jette). */
export type SortFamily = 'dup' | 'junk' | 'back';

export const VIEWS: Record<SortFamily, SortView[]> = { dup: ['grid', 'duel'], junk: ['grid', 'swipe'], back: ['grid', 'swipe'] };

const SETTING = { dup: 'dupView', junk: 'junkView', back: 'backView' } as const;

export function defaultView(family: SortFamily = 'dup'): SortView {
  try {
    const small = window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
    return small ? VIEWS[family][1] : 'grid';
  } catch {
    return 'grid';
  }
}

function readView(family: SortFamily): SortView {
  const v = readSetting(SETTING[family]) as SortView | null;
  return v && VIEWS[family].includes(v) ? v : defaultView(family);
}

export function useView(family: SortFamily): [SortView, (v: SortView) => void] {
  const [view, setState] = useState<SortView>(() => readView(family));
  const set = (v: SortView) => {
    setState(v);
    saveSetting(SETTING[family], v);
  };
  return [view, set];
}
