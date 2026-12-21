/**
 * Les réglages retenus sur l'appareil (localStorage). Tous leurs noms sont ici : en changer un oublie le choix de
 * l'utilisateur (tests/compat.test.ts). Stockage indisponible : le réglage par défaut, rien n'est retenu.
 */
export const SETTINGS = {
  lang: 'app-lang',
  /** Recherches à modèle de la page de départ. */
  similar: 'opt-similar',
  junkModel: 'opt-junk-model',
  /** Curseurs des doublons et des photos inutiles. */
  params: 'detect-params',
  junkParams: 'junk-params',
  /** Dernière fonction ouverte : « dup », « junk » ou « back ». */
  lastFunction: 'last-function',
  /** Façon de trier (`useView`). */
  dupView: 'sort-view',
  junkView: 'junk-view',
  backView: 'back-view',
  /** Dossiers « Déjà trié », et le début du nom de leurs sous-dossiers qui ne le sont pas. */
  sortedFolders: 'sorted-folders',
  sortedExcept: 'sorted-except',
  /** Dossiers décochés de la galerie du téléphone. */
  albumsOff: 'albums-off',
  removeMode: 'remove-mode',
  removeFolder: 'remove-folder',
  /** « wasm » force le processeur (tests, dépannage d'une carte graphique capricieuse). */
  device: 'model-device',
  /** Façons de calculer essayées par le téléphone, pour le dépannage. */
  tuningDino: 'native-tuning-dino',
  tuningClip: 'native-tuning-clip',
} as const;

export type Setting = keyof typeof SETTINGS;

export function readSetting(name: Setting): string | null {
  try {
    return localStorage.getItem(SETTINGS[name]);
  } catch {
    return null;
  }
}

export function saveSetting(name: Setting, value: string): void {
  try {
    localStorage.setItem(SETTINGS[name], value);
  } catch {
    // Pas de stockage : réglage non retenu.
  }
}

/** Un réglage enregistré en JSON ; `null` s'il est absent ou abîmé. */
export function readJson(name: Setting): unknown {
  try {
    return JSON.parse(readSetting(name) ?? 'null');
  } catch {
    return null;
  }
}

export const saveJson = (name: Setting, value: unknown): void => saveSetting(name, JSON.stringify(value));
