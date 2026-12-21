import { useEffect, useMemo, useRef, useState } from 'react';
import { T, monthName, num } from '../i18n';
import { byYear, countPeople, together, type YearFolder } from './album';
import { useBack } from '../core/back';
import type { PeoplePhoto } from './faceScan';
import type { FoundFile } from '../platform/listing';
import type { Group } from '../cleanup/groups';
import type { FaceInfo, Person, Recognized } from './recognize';
import { Avatar, PhotoThumb } from '../ui/Blobs';
import { PersonDialog } from './PersonDialog';
import type { PeopleState } from './usePeople';
import { Viewer } from '../ui/Viewer';
import { WhoBar } from './WhoBar';

interface Props {
  photos: PeoplePhoto[];
  files: Map<string, FoundFile>;
  faces: FaceInfo[];
  found: Recognized;
  /** Qui est sur chaque photo. */
  on: Map<string, number>[];
  people: Person[];
  /** Nombre de photos de chaque personne. */
  counts: Map<string, number>;
  answer: PeopleState['answer'];
  /** Il reste des visages à nommer. */
  onAsk?: () => void;
}

const PAGE = 120;

/** Les photos, filtrées par personne (une ou plusieurs, ensemble), rangées en dossiers par année. */
export function PeopleAlbum({ photos, files, faces, found, on, people, counts, answer, onAsk }: Props) {
  const [picked, setPicked] = useState<string[]>([]);
  const [year, setYear] = useState<number | 'none'>();
  const [open, setOpen] = useState<{ list: number[]; at: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const chosen = picked.filter((id) => people.some((p) => p.id === id));
  const filter = chosen.join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => together(on, chosen), [on, filter]);
  const here = useMemo(() => countPeople(on, list), [on, list]);
  const folders = useMemo(() => byYear(photos, list), [photos, list]);
  const infos = useMemo(() => photos.map((p) => p.info), [photos]);
  const folder = year === undefined ? undefined : folders.find((f) => (f.year ?? 'none') === year);
  useBack(() => setYear(undefined), !!folder);

  /** Le visage montré pour chaque personne : confirmé et net, sinon le mieux reconnu. */
  const avatars = useMemo(() => {
    const best = new Map<string, { i: number; s: number }>();
    found.who.forEach((w, i) => {
      if (!w) return;
      const s = (faces[i].good ? 2 : 0) + (w.sure ? 1 : w.score);
      if (s > (best.get(w.person)?.s ?? -1)) best.set(w.person, { i, s });
    });
    return new Map([...best].map(([p, b]) => [p, faces[b.i].id]));
  }, [found, faces]);

  const sorted = [...people].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  const toggle = (p: string) => setPicked(chosen.includes(p) ? chosen.filter((x) => x !== p) : [...chosen, p]);
  const one = chosen.length === 1 ? people.find((p) => p.id === chosen[0]) : undefined;
  const names = chosen.map((c) => people.find((p) => p.id === c)!.name);
  const title = (f: YearFolder) => (f.year === undefined ? T.people.noDate : String(f.year));
  const age = (y?: number) => (one?.birthYear !== undefined && y !== undefined && y >= one.birthYear ? T.people.age(y - one.birthYear) : '');

  return (
    <>
      {onAsk && (
        <div className="ask-row note-row">
          <span>{people.length ? T.people.moreToName : T.people.nobodyYet}</span>
          <button className={people.length ? 'secondary' : 'primary'} onClick={onAsk}>
            {T.people.nameFaces}
          </button>
        </div>
      )}
      {people.length > 0 && (
        <>
          <p className="muted small">{T.people.filterHelp}</p>
          <div className="people-filter" role="group" aria-label={T.people.filter}>
            {sorted.map((p) => {
              const active = chosen.includes(p.id);
              const n = here.get(p.id) ?? 0;
              return (
                <button key={p.id} className={active ? 'person on' : 'person'} aria-pressed={active} disabled={!active && !n} onClick={() => toggle(p.id)}>
                  <Avatar face={avatars.get(p.id) ?? ''} />
                  <span>{p.name}</span>
                  <span className="n">{num(n)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="album-bar">
        <nav aria-label={T.people.folders}>
          {folder ? (
            <>
              <button className="link" onClick={() => setYear(undefined)}>
                {T.people.allYears}
              </button>{' '}
              › <strong>{title(folder)}</strong>
            </>
          ) : (
            <strong>{T.people.allYears}</strong>
          )}
        </nav>
        <span className="muted" data-testid="album-count">
          {[names.length ? T.people.with(names) : '', T.group.photos((folder?.photos ?? list).length), folder ? age(folder.year) : ''].filter(Boolean).join(' · ')}
        </span>
        <span className="spacer" />
        {one && (
          <button className="secondary" onClick={() => setEditing(one.id)}>
            {T.people.edit(one.name)}
          </button>
        )}
        {chosen.length > 0 && (
          <button className="secondary" onClick={() => setPicked([])}>
            {T.people.clear}
          </button>
        )}
      </div>

      {folder ? (
        <YearPhotos key={`${year} ${filter}`} folder={folder} photos={photos} onOpen={(i) => setOpen({ list: folder.photos, at: folder.photos.indexOf(i) })} />
      ) : (
        <ul className="years">
          {folders.map((f) => (
            <li key={f.year ?? 'none'}>
              <button className="year" data-testid="year" onClick={() => setYear(f.year ?? 'none')}>
                <span className={f.photos.length < 4 ? 'covers one' : 'covers'}>
                  {spread(f.photos, f.photos.length < 4 ? 1 : 4).map((i) => (
                    <PhotoThumb key={photos[i].info.key} photo={photos[i].info.key} />
                  ))}
                </span>
                <strong>{title(f)}</strong>
                <span className="muted small">{[T.group.photos(f.photos.length), age(f.year)].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <Viewer
          group={viewerGroup(open.list)}
          start={open.at}
          photos={infos}
          files={files}
          onClose={() => setOpen(null)}
          extra={(key) => <WhoBar key={key} photo={photos.find((p) => p.info.key === key)!} faces={faces} found={found} people={people} answer={answer} />}
        />
      )}
      {one && editing === one.id && <PersonDialog person={one} people={people} answer={answer} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Quelques photos réparties sur l'année, pour la couverture du dossier. */
function spread(list: number[], n: number): number[] {
  return Array.from({ length: n }, (_, k) => list[Math.floor(((k + 0.5) * list.length) / n)]);
}

/** Les photos d'une année, pour la visionneuse (qui montre un groupe ; ici, sans suggestion). */
const viewerGroup = (members: number[]): Group => ({ id: 'album', members, best: -1, kind: 'near', reason: 'original', wasted: 0, time: 0 });

/** Une année : ses photos, mois par mois. Les suivantes s'affichent en descendant. */
function YearPhotos({ folder, photos, onOpen }: { folder: YearFolder; photos: PeoplePhoto[]; onOpen: (i: number) => void }) {
  const [shown, setShown] = useState(PAGE);
  const end = useRef<HTMLDivElement>(null);
  const left = folder.photos.length > shown;
  useEffect(() => {
    if (!left) return;
    const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setShown((n) => n + PAGE), { rootMargin: '600px' });
    o.observe(end.current!);
    return () => o.disconnect();
  }, [left, shown]);

  let before = 0;
  return (
    <>
      {folder.months.map((m) => {
        const room = shown - before;
        before += m.photos.length;
        if (room <= 0) return null;
        return (
          <section key={m.month ?? 'none'} className="month">
            {m.month !== undefined && (
              <h3>
                {monthName(m.month)} <span className="muted small">{num(m.photos.length)}</span>
              </h3>
            )}
            <div className="photo-grid">
              {m.photos.slice(0, room).map((i) => (
                <button key={photos[i].info.key} data-testid="album-photo" onClick={() => onOpen(i)} aria-label={photos[i].info.name}>
                  <PhotoThumb photo={photos[i].info.key} />
                </button>
              ))}
            </div>
          </section>
        );
      })}
      <div ref={end} />
    </>
  );
}
