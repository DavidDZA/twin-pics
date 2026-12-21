import { useRef } from 'react';
import { T } from '../i18n';
import { EMBED_SIZE_MB, CLIP_CPU_MB } from '../analysis/model';
import { FACE_MODEL_MB } from '../people/faces';
import type { Folder } from '../platform/folders';
import { RELEASES_URL, folderSource, isSite, phone } from '../platform';
import { GalleryPicker } from './GalleryPicker';
import type { FoldersState } from './useFolders';
import type { GalleryState } from './useGallery';
import { FolderList } from './FolderList';
import { TwinCards } from '../ui/TwinCards';
import { UpdateNotice } from './UpdateNotice';

interface Props {
  /** Appli Android : la galerie du téléphone, à la place des dossiers. */
  gallery?: GalleryState;
  /** Site, appli PC : les dossiers à analyser, dans l'ordre. */
  folders: FoldersState;
  similar: boolean;
  onSimilar: (v: boolean) => void;
  junkModel: boolean;
  onJunkModel: (v: boolean) => void;
  onAnalyze: () => void;
  /** Photos par personne (PC et site ; pas encore sur Android). */
  onPeople?: () => void;
  error?: string;
  /** Remplace l'erreur affichée (rien : l'efface). */
  onError: (text?: string) => void;
}

export function StartScreen({ gallery, folders, similar, onSimilar, junkModel, onJunkModel, onAnalyze, onPeople, error, onError }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const add = async (added: Folder[]) => {
    if (!added.length) return;
    await folders.add(added);
    onError();
  };
  const pick = async () => {
    if (!folderSource?.pick) return input.current?.click();
    try {
      await add(await folderSource.pick());
    } catch {
      onError(T.start.noAccess);
    }
  };
  const some = folders.list.length > 0;

  return (
    <section className="start">
      <TwinCards />
      <p className="lead">{T.app.tagline}</p>
      <p className="muted">{phone ? T.android.privacy : T.app.privacy}</p>

      {phone?.updates && <UpdateNotice updates={phone.updates} />}
      {gallery && <GalleryPicker gallery={gallery} onAnalyze={onAnalyze} />}
      {some && <FolderList folders={folders.list} onFolders={folders.set} />}

      {!gallery && (
        <div className="start-actions">
          {some && (
            <button className="primary" onClick={onAnalyze}>
              {T.start.analyze}
            </button>
          )}
          <button className={some ? 'secondary' : 'primary'} onClick={() => void pick()}>
            {some ? T.start.add : T.start.pick}
          </button>
          {/* Champ d'envoi de dossier : pour les navigateurs sans File System Access API (et les tests du site). */}
          <input
            ref={input}
            type="file"
            data-testid="folder-input"
            hidden
            multiple
            {...{ webkitdirectory: '' }}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) void add([{ kind: 'files', name: files[0].webkitRelativePath.split('/')[0] || files[0].name, files }]);
            }}
          />
          <p className="muted small">{T.start.subfolders}</p>
        </div>
      )}

      <label className="option">
        <input type="checkbox" checked={similar} onChange={(e) => onSimilar(e.target.checked)} />
        <span>
          <strong>{T.start.similar}</strong>
          <span className="muted small">{T.start.similarHelp(EMBED_SIZE_MB)}</span>
        </span>
      </label>
      <label className="option">
        <input type="checkbox" checked={junkModel} onChange={(e) => onJunkModel(e.target.checked)} />
        <span>
          <strong>{T.start.junkModel}</strong>
          <span className="muted small">{T.start.junkModelHelp(CLIP_CPU_MB)}</span>
        </span>
      </label>
      {gallery && <p className="muted small">{T.android.slow}</p>}

      {onPeople && (
        <section className="start-people" aria-labelledby="start-people">
          <h2 id="start-people">{T.people.start}</h2>
          <p className="muted small">{T.people.startHelp(FACE_MODEL_MB)}</p>
          {some ? (
            <button className="primary" onClick={onPeople}>
              {T.people.open}
            </button>
          ) : (
            <p className="small">{T.people.pickFirst}</p>
          )}
        </section>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {isSite && (
        <p className="muted small note">
          {T.app.webNote}{' '}
          <a href={RELEASES_URL} target="_blank" rel="noreferrer">
            {T.app.getPc}
          </a>
        </p>
      )}
    </section>
  );
}
