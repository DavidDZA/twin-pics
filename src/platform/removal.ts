/** Supprimer des photos : ce que chaque appli sait faire, et le choix de l'utilisateur (Corbeille ou dossier). */
import { readSetting, saveSetting } from '../core/settings';
import type { Move, RemoveMode, RemoveOutcome, RemoveRequest } from './bridge';

export type { Move, RemoveMode, RemoveOutcome };

/** Ce qui supprime des photos (appli PC, appli Android) ; absent sur le site. */
export interface Remover {
  /** Photos par envoi : sur Android, une confirmation par lot (au plus 2 000 photos par demande). */
  batch: number;
  remove(req: RemoveRequest): Promise<RemoveOutcome[]>;
  restore(moves: Move[]): Promise<RemoveOutcome[]>;
  /** Appli PC : au choix, un dossier « À supprimer ». Absent : toujours la corbeille du téléphone. */
  folder?: {
    pick(current?: string): Promise<string | null>;
    show(path: string): void;
  };
}

export interface RemoveSettings {
  mode: RemoveMode;
  /** Dossier « À supprimer » choisi ; vide : ceux par défaut, un dans chaque dossier analysé. */
  folder: string;
}

export function readRemoveSettings(): RemoveSettings {
  return { mode: readSetting('removeMode') === 'folder' ? 'folder' : 'trash', folder: readSetting('removeFolder') ?? '' };
}

export function saveRemoveSettings(s: RemoveSettings): void {
  saveSetting('removeMode', s.mode);
  saveSetting('removeFolder', s.folder);
}

/** Les dossiers « À supprimer » utilisés : celui choisi, sinon `<dossier analysé>/<nom par défaut>` pour chacun. */
export function removeFolders(s: RemoveSettings, roots: string[], defaultName: string): string[] {
  return s.folder ? [s.folder] : roots.map((r) => `${r.replace(/\/$/, '')}/${defaultName}`);
}
