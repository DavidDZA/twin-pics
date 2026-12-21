/**
 * Les réponses de l'utilisateur sur les visages (« c'est Lou », « ignorer », « ce n'est pas Lou »…) : ce qu'elles changent
 * dans les personnes et les visages nommés. Code pur : chaque réponse rend un nouvel état, l'ancien sert à « Annuler ».
 */
import type { FaceTag, Person } from './recognize';

export interface Answers {
  people: Person[];
  tags: Map<string, FaceTag>;
}

const plain = (s: string) => s.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** La personne qui porte ce nom (majuscules et accents ignorés : « léo » retrouve « Leo »). */
export const byName = (people: Person[], name: string) => people.find((p) => !p.ignored && plain(p.name) === plain(name));

const newId = () => crypto.randomUUID();

function tagged(a: Answers, ids: string[], person: string): Map<string, FaceTag> {
  const tags = new Map(a.tags);
  for (const id of ids) tags.set(id, { id, person, not: tags.get(id)?.not?.filter((p) => p !== person), at: Date.now() });
  return tags;
}

/** « Ce n'est pas… » */
export function refuse(a: Answers, ids: string[], person: string): Answers {
  const tags = new Map(a.tags);
  for (const id of ids) {
    const t = tags.get(id);
    tags.set(id, { id, person: t?.person === person ? undefined : t?.person, not: [...new Set([...(t?.not ?? []), person])], at: Date.now() });
  }
  return { people: a.people, tags };
}

/** Nomme des visages ; un nom déjà connu complète la même personne (autre époque, lunettes…). `others` : pas elle. */
export function name(a: Answers, ids: string[], text: string, others: string[] = []): Answers {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean || !ids.length) return a;
  const known = byName(a.people, clean);
  const person = known ?? { id: newId(), name: clean, at: Date.now() };
  const next = { people: known ? a.people : [...a.people, person], tags: tagged(a, ids, person.id) };
  return others.length ? refuse(next, others, person.id) : next;
}

/** « Ignorer » : une personne sans nom, jamais montrée ; ses autres visages seront ignorés aussi. */
export function ignore(a: Answers, ids: string[]): Answers {
  if (!ids.length) return a;
  const person: Person = { id: newId(), name: '', ignored: true, at: Date.now() };
  return { people: [...a.people, person], tags: tagged(a, ids, person.id) };
}

/** Oublie une personne (ou un visage ignoré) : ses visages redeviennent inconnus. */
export function forget(a: Answers, person: string): Answers {
  const tags = new Map<string, FaceTag>();
  for (const [id, t] of a.tags) {
    const not = t.not?.filter((p) => p !== person);
    const keep = t.person !== person;
    if (keep || not?.length) tags.set(id, { ...t, person: keep ? t.person : undefined, not });
  }
  return { people: a.people.filter((p) => p.id !== person), tags };
}

/** Nom et année de naissance ; un nom déjà pris réunit les deux personnes. */
export function edit(a: Answers, person: string, text: string, birthYear: number | undefined): Answers {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return a;
  const same = byName(a.people, clean);
  if (same && same.id !== person) {
    const tags = new Map([...a.tags].map(([id, t]) => [id, { ...t, person: t.person === person ? same.id : t.person, not: t.not?.map((p) => (p === person ? same.id : p)) }]));
    return { people: a.people.filter((p) => p.id !== person).map((p) => (p.id === same.id ? { ...p, birthYear: birthYear ?? p.birthYear } : p)), tags };
  }
  return { people: a.people.map((p) => (p.id === person ? { ...p, name: clean, birthYear } : p)), tags: a.tags };
}

/** Ce qui a changé entre deux états, pour n'écrire que cela en base. */
export function changes(before: Answers, after: Answers) {
  const old = new Map(before.people.map((p) => [p.id, p]));
  const now = new Set(after.people.map((p) => p.id));
  return {
    putPeople: after.people.filter((p) => old.get(p.id) !== p),
    dropPeople: before.people.filter((p) => !now.has(p.id)).map((p) => p.id),
    putTags: [...after.tags.values()].filter((t) => before.tags.get(t.id) !== t),
    dropTags: [...before.tags.keys()].filter((id) => !after.tags.has(id)),
  };
}
