/**
 * Le swipe des photos inutiles, **une photo à la fois** (demandé le 23/11/2026 : plus de carte pour tout un groupe, pas
 * de résumé à la fin). Les photos suivent l'ordre des groupes (celles qui se ressemblent à la suite) ; après la
 * dernière, on revient à la liste.
 */
import { useState } from 'react';
import { T } from '../i18n';
import type { Group } from './groups';
import type { PhotoInfo } from '../analysis/pairs';
import type { FoundFile } from '../platform/listing';
import type { Mark } from './choices';
import { KeptStrip } from './KeptStrip';
import { SwipeCard } from './SwipeCard';
import { likenessText } from '../ui/photoText';
import { useThumbs } from '../ui/useThumbs';
import { Viewer } from '../ui/Viewer';

/** Une photo de la file : son groupe (et son rang), son indice. */
export interface SwipeItem {
  group: Group;
  rank: number;
  photo: number;
}

export function swipeQueue(groups: Group[]): SwipeItem[] {
  return groups.flatMap((group, rank) => group.members.map((photo) => ({ group, rank, photo })));
}

interface Props {
  queue: SwipeItem[];
  pos: number;
  onPos: (pos: number) => void;
  photos: PhotoInfo[];
  files: Map<string, FoundFile>;
  marks: ReadonlyMap<string, Mark>;
  /** La photo suivante à montrer (déjà triées sautées) ; `null` : fini. */
  nextOf: (pos: number) => number | null;
  onSave: (item: SwipeItem, mark: Mark) => void;
  onEnd: () => void;
}

export function SwipeSorter({ queue, pos, onPos, photos, files, marks, nextOf, onSave, onEnd }: Props) {
  const [viewing, setViewing] = useState(false);
  /** Une photo gardée est ouverte en grand. */
  const [viewingKept, setViewingKept] = useState(false);
  const item = queue[pos];
  const photo = photos[item.photo];
  const after = nextOf(pos);
  const following = after === null ? undefined : photos[queue[after].photo];
  const thumbs = useThumbs([photo.key, ...(following ? [following.key] : [])]);
  const go = () => (after === null ? onEnd() : onPos(after));

  return (
    <div className="sorter-body swipe-body">
      {item.group.back && <KeptStrip key={item.group.id} group={item.group} photos={photos} files={files} photo={item.photo} onViewing={setViewingKept} />}
      <SwipeCard
        key={photo.key}
        photo={photo}
        note={likenessText(photos, item.group, item.photo)}
        mark={marks.get(photo.key)}
        file={files.get(photo.key)}
        thumb={thumbs.get(photo.key)}
        nextFile={following && files.get(following.key)}
        nextThumb={following && thumbs.get(following.key)}
        paused={viewing || viewingKept}
        onDecide={(mark) => {
          onSave(item, mark);
          go();
        }}
        onZoom={() => setViewing(true)}
      />
      <div className="sorter-actions">
        <button className="secondary" onClick={() => onPos(pos - 1)} disabled={pos === 0}>
          ‹ {T.sort.prev}
        </button>
        <button className="secondary" onClick={go}>
          {T.sort.skip} ›
        </button>
      </div>
      {viewing && <Viewer group={item.group} start={item.group.members.indexOf(item.photo)} photos={photos} files={files} onClose={() => setViewing(false)} />}
    </div>
  );
}
