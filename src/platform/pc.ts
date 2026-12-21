/** L'**appli PC** (Electron) : `window.twinPics`, donné par `electron/preload.ts`. */
import { photoUrl, type DesktopApi } from './bridge';
import { folderLabels, type Folder, type FolderSource } from './folders';
import { servedFile } from './listing';
import { readRemoveSettings, type Remover } from './removal';

export const pc: DesktopApi | undefined = typeof window === 'undefined' ? undefined : window.twinPics;

const pathsOf = (list: Folder[]) => list.flatMap((f) => (f.kind === 'desktop' ? [f.path] : []));

export const pcFolders = (api: DesktopApi): FolderSource => ({
  pick: async () => (await api.pickFolders()).map((path) => ({ kind: 'desktop', path })),
  saved: async () => (await api.lastFolders()).map((f) => ({ kind: 'desktop', ...f })),
  save: (list) => void api.saveFolders(pathsOf(list)),

  async open(list) {
    const found = new Set(await api.openFolders(pathsOf(list)));
    const here = (f: Folder) => f.kind === 'desktop' && found.has(f.path);
    return { open: list.filter(here), list: list.map((f) => (f.kind === 'desktop' ? { ...f, missing: !here(f) } : f)) };
  },

  async read(folders, onFound) {
    const roots = pathsOf(folders);
    // Le dossier « À supprimer » choisi par l'utilisateur n'est pas analysé.
    const { folder } = readRemoveSettings();
    const off = api.onListProgress(onFound);
    try {
      const { files, unsupported, videos } = await api.list(roots, folder ? [folder] : []);
      const images = files.map((f) => servedFile(photoUrl(f.path), f, f.root));
      return { listing: { images, unsupported, videos }, names: folderLabels(roots), roots, counted: roots };
    } finally {
      off();
    }
  },
});

export const pcRemover = (api: DesktopApi): Remover => ({
  batch: 20,
  remove: (r) => api.remove(r),
  restore: (m) => api.restore(m),
  folder: { pick: (current) => api.pickRemoveFolder(current), show: (path) => void api.showInFolder(path) },
});
