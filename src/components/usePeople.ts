import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { changes, type Answers } from '../lib/answers';
import { db } from '../lib/db';
import { notify } from '../lib/notify';
import type { FaceInfo, Recognized } from '../lib/people';
import type { PeopleRequest } from '../lib/people.worker';
import { T } from '../i18n';

export interface PeopleState {
  answers: Answers;
  /** Absent : premier calcul en cours. */
  result: Recognized | null;
  /** Enregistre une réponse ; `text` : message affiché, avec « Annuler ». */
  answer: (change: (a: Answers) => Answers, text?: string) => void;
}

async function save(before: Answers, after: Answers): Promise<void> {
  const c = changes(before, after);
  await db.transaction('rw', db.people, db.faceTags, async () => {
    await db.people.bulkDelete(c.dropPeople);
    await db.people.bulkPut(c.putPeople);
    await db.faceTags.bulkDelete(c.dropTags);
    await db.faceTags.bulkPut(c.putTags);
  });
}

/** Les personnes et les réponses de l'utilisateur ; chaque réponse relance la reconnaissance dans son worker. */
export function usePeople(faces: FaceInfo[]): PeopleState {
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [result, setResult] = useState<Recognized | null>(null);
  const latest = useRef<Answers | null>(null);
  const worker = useRef<Worker | null>(null);
  const run = useRef(0);
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let gone = false;
    void Promise.all([db.people.toArray(), db.faceTags.toArray()]).then(([people, tags]) => {
      if (gone) return;
      latest.current = { people, tags: new Map(tags.map((t) => [t.id, t])) };
      setAnswers(latest.current);
    });
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    const w = new Worker(new URL('../lib/people.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<{ id: number; result: Recognized }>) => {
      if (e.data.id === run.current) setResult(e.data.result);
    };
    w.postMessage({ type: 'faces', faces } satisfies PeopleRequest);
    return () => {
      worker.current = null;
      w.terminate();
    };
  }, [faces]);

  useEffect(() => {
    if (answers) worker.current?.postMessage({ type: 'run', id: ++run.current, ...answers } satisfies PeopleRequest);
  }, [answers, faces]);

  /** Rend `true` une fois la réponse vraiment écrite. */
  const set = useCallback((next: Answers): Promise<boolean> => {
    const before = latest.current!;
    latest.current = next;
    setAnswers(next);
    // L'une après l'autre : « Annuler » ne doit pas doubler l'écriture qu'il annule.
    const written = writing.current
      .then(() => save(before, next))
      .then(
        () => true,
        () => (notify({ text: T.people.notSaved }), false),
      );
    writing.current = written;
    return written;
  }, []);

  const answer = useCallback(
    (change: (a: Answers) => Answers, text?: string) => {
      const before = latest.current;
      if (!before) return;
      const after = change(before);
      if (after === before) return;
      const written = set(after);
      // « Annuler » ne vaut que pour la dernière réponse (le message précédent disparaît) : il effacerait aussi les suivantes.
      if (!text) return;
      void written.then((ok) => {
        if (ok) notify({ kind: 'people', text, action: { label: T.remove.undo, run: () => void (latest.current === after ? set(before) : notify({ text: T.people.tooLate })) } });
      });
    },
    [set],
  );

  return useMemo(() => ({ answers: answers ?? { people: [], tags: new Map() }, result: answers && result, answer }), [answers, result, answer]);
}
