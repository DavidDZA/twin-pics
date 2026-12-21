/** Les dossiers à analyser (site, appli PC) : la liste, retenue d'une fois à l'autre. Vide sur Android. */
import { useEffect, useState } from 'react';
import { T } from '../i18n';
import { notify } from '../core/notify';
import { folderSource } from '../platform';
import { addFolder, folderName, type Folder } from '../platform/folders';

export interface FoldersState {
  list: Folder[];
  set(list: Folder[]): void;
  /** Ajoute des dossiers, sans jamais voir deux fois la même photo (`addFolder`). */
  add(added: Folder[]): Promise<void>;
  /** Ceux qui s'ouvrent : les dossiers débranchés, supprimés ou refusés sont laissés de côté, et signalés. */
  open(): Promise<Folder[]>;
  /** Les fichiers d'un champ d'envoi ne se relisent pas. */
  readable: boolean;
}

export function useFolders(): FoldersState {
  const [list, setList] = useState<Folder[]>([]);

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

  return { list, set, add, open, readable: !list.some((f) => f.kind === 'files') };
}
