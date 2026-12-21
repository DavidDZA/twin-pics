/**
 * Le **site** (Chrome, Edge) : File System Access API (le dossier peut être repris au lancement suivant), sinon champ
 * d'envoi de dossier (`webkitdirectory`, dans `StartScreen`). En lecture seule : il ne supprime pas, il ne pourrait ni
 * mettre les photos dans la Corbeille, ni les déplacer sans risque.
 */
import { getMeta, setMeta } from '../core/db';
import { fileType, isSkippedDir } from './filetypes';
import { folderName, uniqueNames, type Folder, type FolderSource } from './folders';
import { mergeListings, type FoundFile, type Listing } from './listing';

/** Accès aux dossiers de la dernière fois (meta) ; `folder` : le seul, jusqu'à la 0.7. */
const FOLDERS_META = 'folders';

const canPickDirectory = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/** Une photo d'un navigateur (objet `File`). */
function fromFile(path: string, file: File, rank: number): FoundFile {
  return {
    path,
    size: file.size,
    lastModified: file.lastModified,
    rank,
    read: () => file.arrayBuffer(),
    open: () => {
      const url = URL.createObjectURL(file);
      return { url, release: () => URL.revokeObjectURL(url) };
    },
  };
}

/** Une photo à analyser ? Les HEIC et les vidéos sont seulement comptées. */
function isPhoto(listing: Listing, name: string): boolean {
  const type = fileType(name);
  if (type === 'unsupported') listing.unsupported++;
  else if (type === 'video') listing.videos++;
  return type === 'image';
}

/** Parcourt un dossier choisi avec la File System Access API (sous-dossiers compris) ; `name` commence les chemins. */
async function listDirectory(root: FileSystemDirectoryHandle, name: string, rank: number, onFound: (n: number) => void, signal: AbortSignal): Promise<Listing> {
  const listing: Listing = { images: [], unsupported: 0, videos: 0 };
  const walk = async (dir: FileSystemDirectoryHandle, path: string) => {
    for await (const entry of dir.values()) {
      if (signal.aborted) return;
      if (entry.kind === 'directory') {
        if (!isSkippedDir(entry.name)) await walk(entry as FileSystemDirectoryHandle, `${path}/${entry.name}`);
        continue;
      }
      if (!isPhoto(listing, entry.name)) continue;
      listing.images.push(fromFile(`${path}/${entry.name}`, await (entry as FileSystemFileHandle).getFile(), rank));
      if (listing.images.length % 100 === 0) onFound(listing.images.length);
    }
  };
  await walk(root, name);
  onFound(listing.images.length);
  return listing;
}

/** Les fichiers d'un champ `webkitdirectory` : chemin relatif fourni par le navigateur, commencé par `name`. */
export function listFileList(files: FileList | File[], name: string, rank: number): Listing {
  const listing: Listing = { images: [], unsupported: 0, videos: 0 };
  for (const file of Array.from(files)) {
    const rel = file.webkitRelativePath;
    const path = rel ? name + rel.slice(rel.indexOf('/')) : `${name}/${file.name}`;
    if (path.split('/').slice(0, -1).some(isSkippedDir)) continue;
    if (isPhoto(listing, file.name)) listing.images.push(fromFile(path, file, rank));
  }
  return listing;
}

export const webFolders: FolderSource = {
  pick: canPickDirectory
    ? async () => {
        try {
          return [{ kind: 'handle', handle: await window.showDirectoryPicker({ id: 'photos', mode: 'read' }) }];
        } catch (err) {
          if ((err as Error).name === 'AbortError') return [];
          throw err;
        }
      }
    : undefined,

  async saved() {
    if (!canPickDirectory) return [];
    const one = await getMeta<FileSystemDirectoryHandle>('folder');
    const handles = (await getMeta<FileSystemDirectoryHandle[]>(FOLDERS_META)) ?? (one ? [one] : []);
    return handles.map((handle): Folder => ({ kind: 'handle', handle }));
  },

  save(list) {
    void setMeta(FOLDERS_META, list.flatMap((f) => (f.kind === 'handle' ? [f.handle] : []))).catch(() => undefined);
  },

  async open(list) {
    const open: Folder[] = [];
    for (const f of list) {
      if (f.kind === 'handle' && (await f.handle.requestPermission({ mode: 'read' }).catch(() => 'denied')) !== 'granted') continue;
      open.push(f);
    }
    return { open, list };
  },

  async read(folders, onFound, signal) {
    const names = uniqueNames(folders.map(folderName));
    const lists: Listing[] = [];
    for (const [i, f] of folders.entries()) {
      const before = lists.reduce((s, l) => s + l.images.length, 0);
      if (f.kind === 'handle') lists.push(await listDirectory(f.handle, names[i], i, (n) => onFound(before + n), signal));
      else if (f.kind === 'files') lists.push(listFileList(f.files, names[i], i));
    }
    return { listing: mergeListings(lists), names, roots: [], counted: names };
  },
};
