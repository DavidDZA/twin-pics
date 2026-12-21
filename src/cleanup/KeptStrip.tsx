/** Déjà écartées ? : les photos gardées de la sortie, à côté de celles qui reviennent (celles prises juste avant ou après). */
import { useMemo, useState } from 'react';
import { T } from '../i18n';
import type { PhotoInfo } from '../analysis/pairs';
import type { FoundFile } from '../platform/listing';
import { useThumbs } from '../ui/useThumbs';
import { Viewer } from '../ui/Viewer';
import type { Group } from './groups';
import { nearestKept } from './returning';

interface Props {
  group: Group;
  photos: PhotoInfo[];
  files: Map<string, FoundFile>;
  /** Une seule photo (swipe) ; sinon, toutes celles du groupe. */
  photo?: number;
  /** Prévient quand la visionneuse est ouverte (le clavier lui appartient). */
  onViewing?: (open: boolean) => void;
}

export function KeptStrip({ group, photos, files, photo, onViewing }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const kept = group.back!.kept;
  const shown = useMemo(() => (photo === undefined ? nearestKept(photos, kept, group.members, 2, 24) : nearestKept(photos, kept, [photo], 7, 8)), [photos, kept, group, photo]);
  const thumbs = useThumbs(shown.map((i) => photos[i].key));
  const view = (n: number | null) => {
    setOpen(n);
    onViewing?.(n !== null);
  };
  if (!shown.length) return null;
  return (
    <div className="kept-strip" data-testid="kept-strip">
      <span className="small">{T.back.kept(shown.length, kept.length)}</span>
      <ul>
        {shown.map((i, n) => (
          <li key={photos[i].key}>
            <button onClick={() => view(n)} aria-label={photos[i].name} title={photos[i].name}>
              {thumbs.get(photos[i].key) ? <img src={thumbs.get(photos[i].key)} alt="" loading="lazy" /> : <span className="placeholder" />}
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Viewer group={{ ...group, members: shown }} start={open} photos={photos} files={files} onClose={() => view(null)} />}
    </div>
  );
}
