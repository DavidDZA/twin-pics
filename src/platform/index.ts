/**
 * Sur quoi tourne l'interface : le **site** (`web.ts`), l'**appli PC** (`pc.ts`) ou l'**appli Android** (`phone.ts`). Le
 * reste de l'appli ne connaît que ce module : `folders` (dossiers choisis : site, PC) ou `phone` (la galerie), et
 * `remover` (absent sur le site, qui ne supprime pas).
 */
import type { FolderSource } from './folders';
import { pc, pcFolders, pcRemover } from './pc';
import { phone, phoneRemover } from './phone';
import type { Remover } from './removal';
import { webFolders } from './web';

export { phone };

export const isSite = !pc && !phone;

/** Les dossiers à analyser ; absent sur Android, qui a la galerie. */
export const folderSource: FolderSource | undefined = phone ? undefined : pc ? pcFolders(pc) : webFolders;

export const remover: Remover | undefined = pc ? pcRemover(pc) : phone && phoneRemover(phone);

/** Page des versions de l'appli PC (exe), proposée sur le site. */
export const RELEASES_URL = 'https://github.com/DavidDZA/twin-pics/releases/latest';

/** L'appli Android sur le Play Store (test interne : visible seulement par les comptes inscrits). */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=io.github.daviddza.twinpics';

export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? '';
