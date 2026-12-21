/** Les dossiers à analyser (site, appli PC) : la liste, retenue d'une fois à l'autre. Vide sur Android. */
import { useEffect, useState } from 'react';
import { T } from '../i18n';
import { notify } from '../core/notify';
import { readJson, readSetting, saveJson, saveSetting } from '../core/settings';
import { folderSource } from '../platform';
import { addFolder, folderKey, folderName, type Folder } from '../platform/folders';
import type { SortedFolders } from '../platform/listing';

export interface FoldersState {
  list: Folder[];
  set(list: Folder[]): void;
  /** Ajoute des dossiers, sans jamais voir deux fois la même photo (`addFolder`). */
  add(added: Folder[]): Promise<void>;
  /** Ceux qui s'ouvrent : les dossiers débranchés, supprimés ou refusés sont laissés de côté, et signalés. */
  open(): Promise<Folder[]>;
  /** Les fichiers d'un champ d'envoi ne se relisent pas. */
  readable: boolean;
  /** Dossiers « Déjà trié » (photos déjà écartées, `cleanup/returning.ts`). */
  isSorted(f: Folder): boolean;
  setSorted(f: Folder, on: boolean): void;
  /** Début du nom des sous-dossiers pas encore triés. */
  except: string;
  setExcept(text: string): void;
  /** Parmi les dossiers ouverts ; rien s'ils sont tous triés, ou aucun. */
  sortedOf(open: Folder[]): SortedFolders | undefined;
}

/** « ! » : les dossiers pas encore triés de l'utilisateur (21/12/2026). */
const EXCEPT = '!';

export function useFolders(): FoldersState {
  const [list, setList] = useState<Folder[]>([]);
  const [sorted, setSortedKeys] = useState<string[]>(() => {
    const saved = readJson('sortedFolders');
    return Array.isArray(saved) ? saved.filter((k) => typeof k === 'string') : [];
  });
  const [except, setExceptText] = useState(() => readSetting('sortedExcept') ?? EXCEPT);

  useEffect(() => {
    // Un dossier choisi avant la fin de la lecture l'emporte.
    folderSource?.saved().then(
      (saved) => setList((now) => (now.length ? now : saved)),
      () => undefined,
    );
  }, []);

  const set = (next: Folder[]) => {
    setList(next);
    folderSource?.save(next);
  };

  const add = async (added: Folder[]) => {
    let next = list;
    for (const f of added) {
      const r = await addFolder(next, f);
      next = r.list;
      if (r.covered !== undefined) notify({ text: T.start.covered(folderName(f), r.covered) });
      else if (r.replaced.length) notify({ text: T.start.replaced(folderName(f), r.replaced.join(', ')) });
    }
    set(next);
  };

  const open = async () => {
    if (!folderSource) return [];
    const r = await folderSource.open(list);
    for (const f of list) if (!r.open.includes(f)) notify({ text: T.start.skipped(folderName(f)) });
    setList(r.list);
    return r.open;
  };

  const isSorted = (f: Folder) => sorted.includes(folderKey(f));
  const setSorted = (f: Folder, on: boolean) => {
    const next = [...sorted.filter((k) => k !== folderKey(f)), ...(on ? [folderKey(f)] : [])];
    setSortedKeys(next);
    saveJson('sortedFolders', next);
  };
  const setExcept = (text: string) => {
    setExceptText(text);
    saveSetting('sortedExcept', text);
  };
  const sortedOf = (opened: Folder[]) => {
    const ranks = opened.flatMap((f, i) => (isSorted(f) ? [i] : []));
    return ranks.length && ranks.length < opened.length ? { ranks, except: except.trim() } : undefined;
  };

  return { list, set, add, open, readable: !list.some((f) => f.kind === 'files'), isSorted, setSorted, except, setExcept, sortedOf };
}
