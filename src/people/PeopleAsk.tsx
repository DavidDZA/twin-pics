import { useMemo, useRef, useState, type FormEvent } from 'react';
import type { Group } from '../cleanup/groups';
import type { FoundFile } from '../platform/listing';
import { Viewer } from '../ui/Viewer';
import type { PeoplePhoto } from './faceScan';
import { T, num } from '../i18n';
import { byName, forget, ignore, name, refuse } from './answers';
import { yearOf, type FaceGroup, type FaceInfo, type FaceTag, type Person } from './recognize';
import { Avatar } from '../ui/Blobs';
import type { PeopleState } from './usePeople';

interface Props {
  photos: PeoplePhoto[];
  files: Map<string, FoundFile>;
  faces: FaceInfo[];
  groups: FaceGroup[];
  people: Person[];
  /** Nombre de photos de chaque personne. */
  counts: Map<string, number>;
  tags: Map<string, FaceTag>;
  answer: PeopleState['answer'];
}

const PAGE = 15;
/** Visages montrés avant « Voir les n visages ». */
const FEW = 8;

/**
 * « Qui est-ce ? » : les visages inconnus, les plus fréquents d'abord. Un nom, ou « Ignorer ». Un clic sur un visage montre sa
 * photo en grand, le visage entouré (demandé le 21/12/2026 : « pour être sûr de qui c'est »).
 */
export function PeopleAsk({ photos, files, faces, groups, people, counts, tags, answer }: Props) {
  const often = groups.filter((g) => g.photos > 1);
  const once = groups.filter((g) => g.photos === 1);
  const ignored = people.filter((p) => p.ignored);
  const list = useRef<HTMLDivElement>(null);
  /** Après une réponse, le curseur passe au visage suivant : on peut tout nommer au clavier. */
  const next = () => requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>('input')?.focus());

  const firstFace = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of tags.values()) if (t.person && !m.has(t.person)) m.set(t.person, t.id);
    return m;
  }, [tags]);

  return (
    <div>
      <datalist id="people-names">
        {people
          .filter((p) => !p.ignored)
          .map((p) => (
            <option key={p.id} value={p.name} />
          ))}
      </datalist>
      {often.length > 0 && <p className="muted">{T.people.askHelp}</p>}
      {!often.length && <p className="empty">{faces.length ? T.people.allDone : T.people.noFace}</p>}
      <div ref={list}>
        <Cards groups={often} faces={faces} people={people} answer={answer} onDone={next} photos={photos} files={files} />
      </div>
      {once.length > 0 && (
        <details className="settings">
          <summary>{T.people.once(num(once.length))}</summary>
          <p className="muted small">{T.people.onceHelp}</p>
          <Cards groups={once} faces={faces} people={people} answer={answer} photos={photos} files={files} />
        </details>
      )}
      {ignored.length > 0 && (
        <details className="settings">
          <summary>{T.people.ignored(num(ignored.length))}</summary>
          <p className="muted small">{T.people.ignoredHelp}</p>
          <ul className="ignored-faces">
            {ignored.map((p) => (
              <li key={p.id}>
                <Avatar face={firstFace.get(p.id) ?? ''} />
                <span className="muted small">{T.group.photos(counts.get(p.id) ?? 0)}</span>
                <button className="secondary" onClick={() => answer((a) => forget(a, p.id))}>
                  {T.people.restore}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

type CardsProps = Pick<Props, 'groups' | 'faces' | 'people' | 'answer' | 'photos' | 'files'> & { onDone?: () => void };

function Cards({ groups, onDone, ...rest }: CardsProps) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <div className="groups">
        {groups.slice(0, shown).map((g) => (
          <AskCard key={rest.faces[g.faces[0]].id} group={g} onDone={onDone} {...rest} />
        ))}
      </div>
      {groups.length > shown && (
        <p>
          <button className="secondary" onClick={() => setShown(shown + PAGE)}>
            {T.results.more}
          </button>
        </p>
      )}
    </>
  );
}

function AskCard({ group, faces, people, answer, onDone, photos, files }: Omit<CardsProps, 'groups'> & { group: FaceGroup }) {
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  /** Visages retirés à la main : ce n'est pas la même personne que les autres. */
  const [out, setOut] = useState<Set<string>>(new Set());
  /** Le visage dont la photo est ouverte en grand. */
  const [open, setOpen] = useState<number | null>(null);
  const ids = group.faces.map((i) => faces[i].id);
  const kept = ids.filter((id) => !out.has(id));
  const others = ids.filter((id) => out.has(id));
  const ask = group.ask && people.find((p) => p.id === group.ask!.person && !p.ignored);
  const years = group.faces.map((i) => yearOf(faces[i].time)).filter((y): y is number => y !== undefined);
  const from = years.length ? years.reduce((a, b) => Math.min(a, b)) : undefined;
  const to = years.length ? years.reduce((a, b) => Math.max(a, b)) : undefined;

  const give = (who: string) => {
    if (!who.trim() || !kept.length) return;
    answer((a) => name(a, kept, who, others), T.people.named(byName(people, who)?.name ?? who.trim()));
    onDone?.();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    give(text);
  };
  const toggle = (id: string) =>
    setOut((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  // En grand : la photo de chaque visage (un visage par photo dans un groupe), dans l'ordre des visages.
  const viewer = useMemo(() => {
    if (open === null) return null;
    const byStamp = new Map(photos.map((p, i) => [p.stamp, i]));
    const faceOf = new Map<string, string>();
    const members: number[] = [];
    for (const id of ids) {
      const face = faces.find((f) => f.id === id);
      const at = face && byStamp.get(face.photo);
      if (at === undefined) continue;
      members.push(at);
      faceOf.set(photos[at].info.key, id);
    }
    const group: Group = { id: 'ask', members, best: -1, kind: 'near', reason: 'original', wasted: 0, time: 0 };
    return { group, faceOf, start: Math.max(0, members.indexOf(byStamp.get(faces.find((f) => f.id === ids[open])?.photo ?? '') ?? -1)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <article className="group ask" data-testid="ask">
      <header>
        <strong>{T.group.photos(group.photos)}</strong>
        {from !== undefined && <span className="muted">{from === to ? from : `${from} – ${to}`}</span>}
      </header>
      <ul className="faces">
        {ids.slice(0, all ? undefined : FEW).map((id, n) => (
          <li key={id}>
            <button className={out.has(id) ? 'face out' : 'face'} aria-label={T.people.enlarge} title={T.people.enlarge} onClick={() => setOpen(n)}>
              <Avatar face={id} />
              {out.has(id) && <span className="face-out">{T.people.removed}</span>}
            </button>
            {all && (
              <button className="link small face-toggle" aria-pressed={out.has(id)} onClick={() => toggle(id)}>
                {out.has(id) ? T.people.restore : T.people.takeOut}
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="small">
        {ids.length > 1 && (
          <button className="link" onClick={() => setAll(!all)}>
            {all ? T.people.fewer : T.people.seeAll(ids.length)}
          </button>
        )}
        <span className="muted"> {all ? T.people.removeHelp : T.people.enlargeHelp}</span>
      </p>
      {viewer && (
        <Viewer
          group={viewer.group}
          start={viewer.start}
          photos={photos.map((p) => p.info)}
          files={files}
          onClose={() => setOpen(null)}
          spot={(key) => faces.find((f) => f.id === viewer.faceOf.get(key))?.box}
          extra={(key) => {
            const id = viewer.faceOf.get(key);
            if (!id) return null;
            return (
              <div className="viewer-bar who-bar">
                <span>{T.people.circled}</span>
                <button className={out.has(id) ? 'toggle on wrong' : 'secondary'} aria-pressed={out.has(id)} onClick={() => toggle(id)}>
                  {out.has(id) ? T.people.putBack : T.people.notSame}
                </button>
              </div>
            );
          }}
        />
      )}
      {ask && (
        <div className="ask-row suggestion">
          <strong>{T.people.isIt(ask.name)}</strong>
          <button className="primary" onClick={() => give(ask.name)}>
            {T.people.yes}
          </button>
          <button className="secondary" onClick={() => answer((a) => refuse(a, ids, ask.id))}>
            {T.people.no}
          </button>
        </div>
      )}
      <form className="ask-row" onSubmit={submit}>
        <input
          type="text"
          list="people-names"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={T.people.namePlaceholder}
          aria-label={T.people.namePlaceholder}
          autoComplete="off"
        />
        <button className={ask ? 'secondary' : 'primary'} type="submit" disabled={!text.trim() || !kept.length}>
          {T.people.save}
        </button>
        <span className="spacer" />
        <button
          className="secondary"
          type="button"
          disabled={!kept.length}
          onClick={() => {
            answer((a) => ignore(a, kept), T.people.ignoredDone);
            onDone?.();
          }}
        >
          {T.people.ignore}
        </button>
      </form>
    </article>
  );
}
