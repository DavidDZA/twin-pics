import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { T } from '../i18n';
import { byName, edit, forget } from '../lib/answers';
import { useBack } from '../lib/back';
import type { Person } from '../lib/people';
import type { PeopleState } from './usePeople';

interface Props {
  person: Person;
  people: Person[];
  answer: PeopleState['answer'];
  onClose: () => void;
}

/** Nom et année de naissance d'une personne ; ou l'oublier. */
export function PersonDialog({ person, people, answer, onClose }: Props) {
  const [text, setText] = useState(person.name);
  const [born, setBorn] = useState(person.birthYear ? String(person.birthYear) : '');
  useBack(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const same = byName(people, text);
  const merge = same && same.id !== person.id ? same : undefined;
  const year = born.trim() ? Number(born) : undefined;
  const ok = !!text.trim() && (year === undefined || (Number.isInteger(year) && year >= 1850 && year <= new Date().getFullYear()));

  return createPortal(
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="person-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          answer((a) => edit(a, person.id, text, year), merge ? T.people.merged(merge.name) : undefined);
          onClose();
        }}
      >
        <h2 id="person-title">{T.people.edit(person.name)}</h2>
        <label className="field">
          {T.people.name}
          <input type="text" value={text} onChange={(e) => setText(e.target.value)} autoFocus autoComplete="off" />
        </label>
        {merge && <p className="warning">{T.people.mergeNote(merge.name)}</p>}
        <label className="field">
          {T.people.birthYear}
          <input type="text" inputMode="numeric" value={born} onChange={(e) => setBorn(e.target.value)} autoComplete="off" />
        </label>
        <p className="muted small">{T.people.birthHelp}</p>
        <div className="modal-actions">
          <button
            className="secondary"
            type="button"
            onClick={() => {
              answer((a) => forget(a, person.id), T.people.forgotten(person.name));
              onClose();
            }}
          >
            {T.people.forget}
          </button>
          <span className="spacer" />
          <button className="secondary" type="button" onClick={onClose}>
            {T.remove.cancel}
          </button>
          <button className="primary" type="submit" disabled={!ok}>
            {T.people.save}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
