import { useMemo, useState } from 'react';
import { T, duration, num } from '../i18n';
import { countPeople, whoIsOn } from './album';
import { setDisplayRoots } from '../core/display';
import type { FaceScanResult } from './faceScan';
import { PeopleAlbum } from './PeopleAlbum';
import { PeopleAsk } from './PeopleAsk';
import { usePeople } from './usePeople';

interface Props {
  result: FaceScanResult;
  /** Absent quand les dossiers ne se relisent pas (champ d'envoi du site). */
  onRescan?: () => void;
  onFolders: () => void;
  roots: string[];
}

/** Photos par personne : regarder ses photos (par personne, par année), et dire qui est qui. */
export function People({ result, onRescan, onFolders, roots }: Props) {
  const { photos, faces, files } = result;
  const { answers, result: found, answer } = usePeople(faces);
  setDisplayRoots(roots);

  const named = useMemo(() => answers.people.filter((p) => !p.ignored), [answers.people]);
  const on = useMemo(() => (found ? whoIsOn(photos, faces, found.who) : photos.map(() => new Map<string, number>())), [photos, faces, found]);
  const counts = useMemo(() => countPeople(on, photos.map((_, i) => i)), [on, photos]);

  // Les visages nommés à l'instant quittent la liste tout de suite, sans attendre le calcul.
  const groups = useMemo(
    () => (found?.groups ?? []).map((g) => ({ ...g, faces: g.faces.filter((i) => !answers.tags.get(faces[i].id)?.person) })).filter((g) => g.faces.length),
    [found, answers.tags, faces],
  );
  const often = groups.filter((g) => g.photos > 1).length;

  // Au premier passage, personne n'a de nom : on commence par là. L'onglet ne change pas tout seul au premier nom donné.
  const [chosen, setTab] = useState<'album' | 'ask'>();
  const [first, setFirst] = useState<'album' | 'ask'>();
  if (!first && found) setFirst(named.length || !often ? 'album' : 'ask');
  const tab = chosen ?? first ?? 'album';
  const skipped = result.unreadable + result.unsupported + result.videos;

  return (
    <section className="results people">
      <div className="space-head">
        <h2 className="fn-switch">
          <button className={tab === 'album' ? 'toggle on' : 'toggle'} aria-current={tab === 'album' ? 'page' : undefined} onClick={() => setTab('album')}>
            {T.people.album}
          </button>
          <button className={tab === 'ask' ? 'toggle on' : 'toggle'} aria-current={tab === 'ask' ? 'page' : undefined} onClick={() => setTab('ask')}>
            {T.people.ask} <span className="n">{num(often)}</span>
          </button>
        </h2>
        <span className="spacer" />
        {onRescan && (
          <button className="secondary" onClick={onRescan}>
            {T.results.rescan}
          </button>
        )}
        <button className="secondary" onClick={onFolders}>
          {T.results.folders}
        </button>
      </div>
      <p className="muted small scan-info">
        <strong data-testid="faces-found">{T.people.found(num(faces.length), num(photos.length))}</strong> {T.results.elapsed(duration(result.seconds), result.analyzed)}
        {result.device === 'wasm' && <> {T.people.slowDevice}</>}
        {skipped > 0 && <> {T.results.skipped(result.unreadable, result.unsupported, result.videos)}</>}
      </p>
      {!found ? (
        <p className="empty" role="status">
          {T.people.grouping}
        </p>
      ) : tab === 'ask' ? (
        <PeopleAsk photos={photos} files={files} faces={faces} groups={groups} people={answers.people} counts={counts} tags={answers.tags} answer={answer} />
      ) : (
        <PeopleAlbum photos={photos} files={files} faces={faces} found={found} on={on} people={named} counts={counts} answer={answer} onAsk={often ? () => setTab('ask') : undefined} />
      )}
    </section>
  );
}
