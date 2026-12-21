/**
 * L'écran affiché, et l'analyse qui mène de l'un à l'autre : départ → analyse → résultats (doublons et photos inutiles,
 * ou photos par personne).
 */
import { useRef, useState } from 'react';
import { T, num } from '../i18n';
import { backgroundReporter, type BackgroundApi } from '../analysis/background';
import { abortError } from '../analysis/progress';
import { scan, type ScanResult } from '../analysis/scan';
import { countScan } from '../core/statsStore';
import { FaceModelError, scanFaces, type FaceScanResult } from '../people/faceScan';
import { folderSource, phone } from '../platform';
import type { Source } from '../platform/listing';
import { progressLine, type Shown } from './scanText';
import type { FoldersState } from './useFolders';
import type { GalleryState } from './useGallery';

export type Screen =
  | { name: 'start'; error?: string }
  | { name: 'scan'; progress: Shown }
  | { name: 'results'; result: ScanResult; source: Source }
  | { name: 'people'; result: FaceScanResult; source: Source };

export interface Options {
  similar: boolean;
  junkModel: boolean;
}

/** Android : la notification de l'analyse, qui continue écran éteint ou dans une autre appli. */
function phoneNotice(api: BackgroundApi, first: Shown) {
  api.start({ channel: T.android.notifChannel, title: T.android.notifTitle, text: progressLine(first) });
  return {
    progress: backgroundReporter(api, progressLine),
    stop: (photos?: number) => api.stop(photos === undefined ? undefined : { title: T.android.notifDone, text: T.android.notifDoneText(num(photos)) }),
  };
}

function errorText(err: unknown): string | undefined {
  if ((err as Error).name === 'AbortError') return undefined;
  if (err instanceof FaceModelError) return T.people.modelError;
  return T.scan.failed(String((err as Error).message ?? err));
}

export function useAnalysis(folders: FoldersState, gallery: GalleryState, options: Options) {
  const [screen, setScreen] = useState<Screen>({ name: 'start' });
  const abort = useRef<AbortController | null>(null);
  const home = (error?: string) => setScreen({ name: 'start', error });

  /** `people` : photos par personne, sinon doublons et photos inutiles. */
  const analyze = async (people = false) => {
    const open = await folders.open();
    if (folderSource && !open.length) return home(T.start.noAccess);
    const controller = new AbortController();
    const { signal } = controller;
    abort.current = controller;
    const listing = (done: number): Shown => ({ phase: 'listing', done, total: 0 });
    const onProgress = (progress: Shown) => {
      setScreen({ name: 'scan', progress });
      if (progress.phase !== 'listing') notice?.progress(progress);
    };
    const notice = phone && phoneNotice(phone.background, listing(0));
    let photos: number | undefined;
    onProgress(listing(0));
    try {
      const source = folderSource ? await folderSource.read(open, (n) => onProgress(listing(n)), signal) : await gallery.read();
      if (signal.aborted) throw abortError();
      source.sorted = folders.sortedOf(open);
      if (people) {
        setScreen({ name: 'people', result: await scanFaces(source.listing, { signal, onProgress }), source });
        return;
      }
      const result = await scan(source.listing, { ...options, signal, onProgress });
      photos = result.photos.length;
      countScan(photos, source.counted);
      setScreen({ name: 'results', result, source });
    } catch (err) {
      home(errorText(err));
    } finally {
      notice?.stop(photos);
    }
  };

  return { screen, home, analyze, stop: () => abort.current?.abort() };
}
