import { useState } from 'react';
import { T } from '../i18n';
import { byName, ignore, name, refuse } from '../lib/answers';
import type { PeoplePhoto } from '../lib/faceScan';
import type { FaceInfo, Person, Recognized } from '../lib/people';
import { Avatar } from './Blobs';
import type { PeopleState } from './usePeople';

interface Props {
  photo: PeoplePhoto;
  faces: FaceInfo[];
  found: Recognized;
  /** Personnes nommées. */
  people: Person[];
  answer: PeopleState['answer'];
}

/** Sous la photo en plein écran : qui est dessus. Un clic sur un visage permet de corriger. */
export function WhoBar({ photo, faces, found, people, answer }: Props) {
  const [face, setFace] = useState<number | null>(null);
  const [text, setText] = useState('');
  const here = faces.flatMap((f, i) => (f.photo === photo.stamp && (f.good || found.who[i]) ? [i] : []));
  const personOf = (i: number) => people.find((p) => p.id === found.who[i]?.person);
  if (!here.length) return null;
  const id = face === null ? '' : faces[face].id;
  const current = face === null ? undefined : personOf(face);
  const done = () => {
    setFace(null);
    setText('');
  };

  return (
    <div className="viewer-bar who-bar" data-testid="who">
      {here.map((i) => (
        <button key={faces[i].id} className={face === i ? 'person on' : 'person'} aria-pressed={face === i} onClick={() => setFace(face === i ? null : i)}>
          <Avatar face={faces[i].id} />
          <span>{personOf(i)?.name ?? (found.who[i] ? T.people.ignoredOne : T.people.unknown)}</span>
        </button>
      ))}
      {face !== null && (
        <form
          className="ask-row"
          // Les flèches et + − 0 servent au texte, pas à la visionneuse (qui écoute la fenêtre, hors de React).
          ref={(el) => {
            const stop = (e: KeyboardEvent) => e.key !== 'Escape' && e.stopPropagation();
            el?.addEventListener('keydown', stop);
            return () => el?.removeEventListener('keydown', stop);
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            answer((a) => name(a, [id], text), T.people.named(byName(people, text)?.name ?? text.trim()));
            done();
          }}
        >
          <input
            type="text"
            list="people-names-viewer"
            value={text}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            placeholder={T.people.namePlaceholder}
            aria-label={T.people.namePlaceholder}
            autoComplete="off"
          />
          <datalist id="people-names-viewer">
            {people.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
          <button className="primary" type="submit" disabled={!text.trim()}>
            {T.people.save}
          </button>
          {current && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                answer((a) => refuse(a, [id], current.id), T.people.refused(current.name));
                done();
              }}
            >
              {T.people.notThem(current.name)}
            </button>
          )}
          {!found.who[face] && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                answer((a) => ignore(a, [id]), T.people.ignoredDone);
                done();
              }}
            >
              {T.people.ignore}
            </button>
          )}
        </form>
      )}
    </div>
  );
}
