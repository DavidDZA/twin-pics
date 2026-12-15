import { useMemo, useRef, useState, type FormEvent } from 'react';
import { T, num } from '../i18n';
import { byName, forget, ignore, name, refuse } from '../lib/answers';
import { yearOf, type FaceGroup, type FaceInfo, type FaceTag, type Person } from '../lib/people';
import { Avatar } from './Blobs';
import type { PeopleState } from './usePeople';

interface Props {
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

/** « Qui est-ce ? » : les visages inconnus, les plus fréquents d'abord. Un nom, ou « Ignorer ». */
export function PeopleAsk({ faces, groups, people, counts, tags, answer }: Props) {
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
        <Cards groups={often} faces={faces} people={people} answer={answer} onDone={next} />
      </div>
      {once.length > 0 && (
        <details className="settings">
          <summary>{T.people.once(num(once.length))}</summary>
          <p className="muted small">{T.people.onceHelp}</p>
          <Cards groups={once} faces={faces} people={people} answer={answer} />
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

function Cards({ groups, faces, people, answer, onDone }: Pick<Props, 'groups' | 'faces' | 'people' | 'answer'> & { onDone?: () => void }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <div className="groups">
        {groups.slice(0, shown).map((g) => (
          <AskCard key={faces[g.faces[0]].id} group={g} faces={faces} people={people} answer={answer} onDone={onDone} />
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

function AskCard({ group, faces, people, answer, onDone }: { group: FaceGroup; faces: FaceInfo[]; people: Person[]; answer: PeopleState['answer']; onDone?: () => void }) {
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  /** Visages retirés à la main : ce n'est pas la même personne que les autres. */
  const [out, setOut] = useState<Set<string>>(new Set());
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

  return (
    <article className="group ask" data-testid="ask">
      <header>
        <strong>{T.group.photos(group.photos)}</strong>
        {from !== undefined && <span className="muted">{from === to ? from : `${from} – ${to}`}</span>}
      </header>
      <ul className="faces">
        {ids.slice(0, all ? undefined : FEW).map((id) => (
          <li key={id}>
            {all ? (
              <button className={out.has(id) ? 'face out' : 'face'} aria-pressed={!out.has(id)} aria-label={T.people.face} onClick={() => toggle(id)}>
                <Avatar face={id} />
                {out.has(id) && <span className="face-out">{T.people.removed}</span>}
              </button>
            ) : (
              <Avatar face={id} />
            )}
          </li>
        ))}
      </ul>
      {ids.length > 1 && (
        <p className="small">
          <button className="link" onClick={() => setAll(!all)}>
            {all ? T.people.fewer : T.people.seeAll(ids.length)}
          </button>
          {all && <span className="muted"> {T.people.removeHelp}</span>}
        </p>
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
