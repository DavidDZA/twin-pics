/**
 * Trois écrans : départ (liste des dossiers), analyse (progression), résultats (doublons et photos inutiles, deux
 * fonctions séparées). Photos par personne : sa propre analyse et son propre écran (0.14). Stats et badges : bouton en haut. Même interface sur le site, dans l'appli PC et l'appli Android (`platform/`) ; le site ne supprime pas.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { T, num } from './i18n';
import { canPickDirectory, listDirectory, listFileList, mergeListings, type Listing } from './lib/files';
import { addFolder, folderLabels, folderName, uniqueNames, type Folder } from './lib/folders';
import { scan, type Progress, type ScanResult } from './lib/scan';
import { db, getMeta, setMeta } from './lib/db';
import { notify } from './lib/notify';
import { android, desktop, listDesktop, readRemoveSettings } from './platform';
import { listGallery } from './platform/android';
import { useGallery } from './components/useGallery';
import { useBack } from './lib/back';
import { albumsOf } from './lib/albums';
import { StartScreen } from './components/StartScreen';
import { ScanScreen } from './components/ScanScreen';
import { Results } from './components/Results';
import { People } from './components/People';
import { FaceModelError, scanFaces, type FaceScanResult } from './lib/faceScan';
import { Footer } from './components/Footer';
import { StatsDialog } from './components/StatsDialog';
import { Toasts } from './components/Toasts';
import { countScan } from './lib/statsStore';
import { backgroundReporter } from './lib/background';
import { progressLine } from './components/scanText';

/** Dossiers vraiment analysés : leurs noms et, dans l'appli PC, leurs chemins (pour supprimer). */
interface Scanned {
  names: string[];
  roots: string[];
}

type Screen =
  | { name: 'start'; error?: string }
  | { name: 'scan'; progress: Progress | { phase: 'listing'; done: number; total: 0 } }
  | { name: 'results'; result: ScanResult; scanned: Scanned }
  | { name: 'people'; result: FaceScanResult; scanned: Scanned };

const SIMILAR_KEY = 'opt-similar';
const JUNK_KEY = 'opt-junk-model';
/** Site : accès aux dossiers de la dernière fois (meta) ; `folder` : le seul, jusqu'à la 0.7. */
const FOLDERS_META = 'folders';

/** Une option de la page de départ : cochée au premier lancement (PC et téléphone), puis le choix de l'utilisateur est retenu. */
function readOption(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'false';
  } catch {
    return true;
  }
}

function saveOption(key: string, v: boolean): void {
  try {
    localStorage.setItem(key, String(v));
  } catch {
    // Préférence non retenue.
  }
}

/** Les dossiers de la dernière fois. */
async function readFolders(): Promise<Folder[]> {
  if (android) return [];
  if (desktop) return (await desktop.lastFolders()).map((f) => ({ kind: 'desktop', ...f }));
  if (!canPickDirectory()) return [];
  const one = await getMeta<FileSystemDirectoryHandle>('folder');
  const handles = (await getMeta<FileSystemDirectoryHandle[]>(FOLDERS_META)) ?? (one ? [one] : []);
  return handles.map((handle) => ({ kind: 'handle', handle }));
}

function saveFolders(list: Folder[]): void {
  if (desktop) void desktop.saveFolders(list.flatMap((f) => (f.kind === 'desktop' ? [f.path] : [])));
  else void setMeta(FOLDERS_META, list.flatMap((f) => (f.kind === 'handle' ? [f.handle] : []))).catch(() => undefined);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'start' });
  useBack(() => setScreen({ name: 'start' }), screen.name === 'results' || screen.name === 'people');
  const [folders, setFoldersState] = useState<Folder[]>([]);
  const [similar, setSimilarState] = useState(() => readOption(SIMILAR_KEY));
  const [junkModel, setJunkModelState] = useState(() => readOption(JUNK_KEY));
  const [stats, setStats] = useState(false);
  const gallery = useGallery();
  const abort = useRef<AbortController | null>(null);

  const setSimilar = (v: boolean) => (setSimilarState(v), saveOption(SIMILAR_KEY, v));
  const setJunkModel = (v: boolean) => (setJunkModelState(v), saveOption(JUNK_KEY, v));
  const setFolders = (list: Folder[]) => (setFoldersState(list), saveFolders(list));

  // Android : retour à l'écran de départ (après un tri, une suppression) : la galerie est relue, pour que les nombres de
  // photos des dossiers soient à jour (au premier affichage, `useGallery` la lit déjà).
  const lastScreen = useRef(screen.name);
  useEffect(() => {
    const before = lastScreen.current;
    lastScreen.current = screen.name;
    if (android && screen.name === 'start' && before !== 'start' && gallery.access && gallery.access !== 'none') void gallery.refresh().catch(() => undefined);
  }, [screen.name, gallery]);

  // Android : l'interface s'est ouverte et lit sa base ; cette version est adoptée (sinon, retour à la précédente).
  useEffect(() => {
    if (android?.updates) void db.open().then(() => android!.updates!.confirm(), () => undefined);
  }, []);

  useEffect(() => {
    // Un dossier choisi avant la fin de la lecture l'emporte.
    readFolders().then(
      (saved) => setFoldersState((now) => (now.length ? now : saved)),
      () => undefined,
    );
  }, []);

  const add = async (added: Folder[]) => {
    let list = folders;
    for (const f of added) {
      const r = await addFolder(list, f);
      list = r.list;
      if (r.covered !== undefined) notify({ text: T.start.covered(folderName(f), r.covered) });
      else if (r.replaced.length) notify({ text: T.start.replaced(folderName(f), r.replaced.join(', ')) });
    }
    setFolders(list);
    setScreen({ name: 'start' });
  };

  const pickFolder = async () => {
    if (desktop) {
      const paths = await desktop.pickFolders();
      if (paths.length) await add(paths.map((path) => ({ kind: 'desktop', path })));
      return;
    }
    try {
      const handle = await window.showDirectoryPicker({ id: 'photos', mode: 'read' });
      await add([{ kind: 'handle', handle }]);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setScreen({ name: 'start', error: T.start.noAccess });
    }
  };

  /** Les dossiers qui s'ouvrent : ceux débranchés, supprimés ou refusés sont laissés de côté, et signalés. */
  const openFolders = async (): Promise<Folder[]> => {
    const found = desktop && (await desktop.openFolders(folders.flatMap((f) => (f.kind === 'desktop' ? [f.path] : []))));
    const ok: Folder[] = [];
    for (const f of folders) {
      let open = true;
      if (f.kind === 'desktop') open = !!found?.includes(f.path);
      else if (f.kind === 'handle') open = (await f.handle.requestPermission({ mode: 'read' }).catch(() => 'denied')) === 'granted';
      if (open) ok.push(f);
      else notify({ text: T.start.skipped(folderName(f)) });
    }
    if (found) setFoldersState(folders.map((f) => (f.kind === 'desktop' ? { ...f, missing: !found.includes(f.path) } : f)));
    return ok;
  };

  const run = useCallback(
    async (list: Folder[], people: boolean) => {
      const controller = new AbortController();
      abort.current = controller;
      const listed = (done: number) => setScreen({ name: 'scan', progress: { phase: 'listing', done, total: 0 } });
      listed(0);
      const roots = list.flatMap((f) => (f.kind === 'desktop' ? [f.path] : []));
      const names = desktop ? folderLabels(roots) : uniqueNames(list.map(folderName));
      try {
        let listing: Listing;
        if (desktop) {
          // Le dossier « À supprimer » choisi par l'utilisateur n'est pas analysé.
          const folder = readRemoveSettings().folder;
          listing = await listDesktop(desktop, roots, folder ? [folder] : [], listed);
        } else {
          const lists: Listing[] = [];
          for (const [i, f] of list.entries()) {
            const before = lists.reduce((s, l) => s + l.images.length, 0);
            if (f.kind === 'handle') lists.push(await listDirectory(f.handle, names[i], i, (n) => listed(before + n), controller.signal));
            else if (f.kind === 'files') lists.push(listFileList(f.files, names[i], i));
          }
          listing = mergeListings(lists);
        }
        if (controller.signal.aborted) throw new DOMException('', 'AbortError');
        const onProgress = (progress: Progress) => setScreen({ name: 'scan', progress });
        if (people) {
          const found = await scanFaces(listing, { signal: controller.signal, onProgress });
          setScreen({ name: 'people', result: found, scanned: { names, roots } });
          return;
        }
        const result = await scan(listing, { similar, junkModel, signal: controller.signal, onProgress });
        countScan(result.photos.length, desktop ? roots : names);
        setScreen({ name: 'results', result, scanned: { names, roots } });
      } catch (err) {
        if ((err as Error).name === 'AbortError') setScreen({ name: 'start' });
        else if (err instanceof FaceModelError) setScreen({ name: 'start', error: T.people.modelError });
        else setScreen({ name: 'start', error: T.scan.failed(String((err as Error).message ?? err)) });
      }
    },
    [similar, junkModel],
  );

  /** Android : les dossiers cochés de la galerie, relue à chaque analyse. */
  const analyzeGallery = async () => {
    const controller = new AbortController();
    abort.current = controller;
    const first = { phase: 'listing', done: 0, total: 0 } as const;
    setScreen({ name: 'scan', progress: first });
    // L'analyse continue écran éteint ou dans une autre appli (service au premier plan et sa notification, 0.13.2).
    const bg = android!.background;
    bg.start({ channel: T.android.notifChannel, title: T.android.notifTitle, text: progressLine(first) });
    const toNotification = backgroundReporter(bg, progressLine);
    let done: { title: string; text: string } | undefined;
    try {
      const photos = await gallery.refresh();
      const listing = listGallery(photos, gallery.off);
      if (controller.signal.aborted) throw new DOMException('', 'AbortError');
      const result = await scan(listing, {
        similar,
        junkModel,
        signal: controller.signal,
        onProgress: (progress) => {
          setScreen({ name: 'scan', progress });
          toNotification(progress);
        },
      });
      countScan(
        result.photos.length,
        albumsOf(photos).flatMap((a) => (gallery.off.has(a.path) ? [] : [a.path])),
      );
      setScreen({ name: 'results', result, scanned: { names: [], roots: [] } });
      done = { title: T.android.notifDone, text: T.android.notifDoneText(num(result.photos.length)) };
    } catch (err) {
      if ((err as Error).name === 'AbortError') setScreen({ name: 'start' });
      else setScreen({ name: 'start', error: T.scan.failed(String((err as Error).message ?? err)) });
    } finally {
      bg.stop(done);
    }
  };

  const analyze = async (people = false) => {
    if (android) return analyzeGallery();
    const list = await openFolders();
    if (list.length) await run(list, people);
    else setScreen({ name: 'start', error: T.start.noAccess });
  };

  return (
    <div className="app">
      <header className="top">
        <h1>
          <img className="logo" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} />
          Twin Pics
        </h1>
        {screen.name !== 'scan' && (
          <button className="secondary" onClick={() => setStats(true)}>
            {T.stats.title}
          </button>
        )}
      </header>
      <main>
        {screen.name === 'start' && (
          <StartScreen
            canPick={!!desktop || canPickDirectory()}
            gallery={android ? gallery : undefined}
            folders={folders}
            onFolders={setFolders}
            similar={similar}
            onSimilar={setSimilar}
            junkModel={junkModel}
            onJunkModel={setJunkModel}
            onPick={pickFolder}
            onFiles={(files) => void add([{ kind: 'files', name: files[0].webkitRelativePath.split('/')[0] || files[0].name, files }])}
            onAnalyze={() => void analyze()}
            onPeople={android ? undefined : () => void analyze(true)}
            error={screen.error}
          />
        )}
        {screen.name === 'scan' && <ScanScreen progress={screen.progress} onStop={() => abort.current?.abort()} />}
        {screen.name === 'results' && (
          <Results
            result={screen.result}
            onRescan={folders.some((f) => f.kind === 'files') ? undefined : () => void analyze()}
            onFolders={() => setScreen({ name: 'start' })}
            names={screen.scanned.names}
            roots={screen.scanned.roots}
          />
        )}
        {screen.name === 'people' && (
          <People
            result={screen.result}
            onRescan={folders.some((f) => f.kind === 'files') ? undefined : () => void analyze(true)}
            onFolders={() => setScreen({ name: 'start' })}
            roots={screen.scanned.roots}
          />
        )}
      </main>
      <Footer />
      {stats && <StatsDialog onClose={() => setStats(false)} />}
      <Toasts />
    </div>
  );
}
