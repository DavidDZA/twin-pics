/**
 * Les aides du tri (« Touche celle que tu préfères », « Glisse à gauche pour jeter »…) : au téléphone, montrées jusqu'à
 * la première action de leur sorte pendant cette ouverture de l'appli, puis cachées pour laisser la place aux photos
 * (`.hint.later`, `phone.css`). Sur PC, toujours montrées.
 */
export type Help = 'duel' | 'grid' | 'swipe';

const seen = new Set<Help>();

export const helpClass = (help: Help) => `muted small hint${seen.has(help) ? ' later' : ''}`;

export function markSeen(help: Help): void {
  seen.add(help);
}

/** Pour les tests. */
export function resetHelp(): void {
  seen.clear();
}
