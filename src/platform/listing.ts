/** Les photos trouvées, quelle que soit la plateforme : ce que l'analyse reçoit (`web.ts`, `pc.ts`, `phone.ts`). */

/** Une photo trouvée. */
export interface FoundFile {
  /** Chemin, avec des « / » : commence par le nom du dossier choisi (site), complet (appli PC), dans la galerie (Android). */
  path: string;
  size: number;
  lastModified: number;
  /** Rang de son dossier dans la liste des dossiers analysés. */
  rank: number;
  /** Le contenu du fichier (lu une seule fois par l'analyse). */
  read(): Promise<ArrayBuffer>;
  /** Une adresse pour l'afficher en grand ; `release` la libère. */
  open(): { url: string; release(): void };
}

export interface Listing {
  images: FoundFile[];
  unsupported: number;
  videos: number;
}

/** Une photo servie par l'appli (PC, Android) à une adresse. */
export function servedFile(url: string, photo: { path: string; size: number; lastModified: number }, rank: number): FoundFile {
  return {
    path: photo.path,
    size: photo.size,
    lastModified: photo.lastModified,
    rank,
    read: async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`lecture impossible (${res.status})`);
      return res.arrayBuffer();
    },
    open: () => ({ url, release: () => undefined }),
  };
}

/** Plusieurs listes en une. */
export function mergeListings(lists: Listing[]): Listing {
  return {
    images: lists.flatMap((l) => l.images),
    unsupported: lists.reduce((s, l) => s + l.unsupported, 0),
    videos: lists.reduce((s, l) => s + l.videos, 0),
  };
}

/** Les dossiers que l'utilisateur a déjà triés : leurs rangs, et le début du nom de leurs sous-dossiers qui ne le sont pas. */
export interface SortedFolders {
  ranks: number[];
  except: string;
}

/** Ce qui est analysé : les photos, et les dossiers d'où elles viennent. */
export interface Source {
  listing: Listing;
  /** Noms affichés des dossiers (aucun sur Android : la galerie). */
  names: string[];
  /** Leurs chemins, dans l'appli PC (pour supprimer) ; aucun ailleurs. */
  roots: string[];
  /** Les dossiers, pour les stats. */
  counted: string[];
  /** Dossiers « Déjà trié » (site, appli PC), s'il y en a et que d'autres ne le sont pas. */
  sorted?: SortedFolders;
}
