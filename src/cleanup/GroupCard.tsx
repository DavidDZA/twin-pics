import { memo } from 'react';
import { T, bytes } from '../i18n';
import { decidedAlone, type Group } from './groups';
import { groupWhen } from './groupText';
import { KeptStrip } from './KeptStrip';
import type { PhotoInfo } from '../analysis/pairs';
import type { FoundFile } from '../platform/listing';
import { folderOf } from '../platform/filetypes';
import { shortPath } from '../core/display';
import type { Mark } from './choices';
import { likenessText, reasonsText } from '../ui/photoText';
import { useThumbs } from '../ui/useThumbs';

interface Props {
  group: Group;
  photos: PhotoInfo[];
  files: Map<string, FoundFile>;
  /** Le tri de chaque photo du groupe (clé → garder / supprimer), s'il est fait. */
  marks?: (Mark | undefined)[];
  onOpen: (index: number) => void;
  onSort: () => void;
  /** « Pas des doublons », « Pas inutiles » : le groupe n'est plus proposé. */
  onIgnore: () => void;
  /** Groupe mis de côté : seulement « Remettre ». */
  onRestore?: () => void;
}

export const GroupCard = memo(function GroupCard({ group, photos, files, marks, onOpen, onSort, onIgnore, onRestore }: Props) {
  const thumbs = useThumbs(group.members.map((i) => photos[i].key));
  const sorted = !!marks && marks.every(Boolean);

  return (
    <article className={`group kind-${group.kind}${sorted ? ' sorted' : ''}`} data-testid="group" data-kind={group.kind}>
      <header>
        <span className={`chip ${group.kind}`}>{T.results.kinds[group.kind]}</span>
        {group.junk && <span className="chip junk-reason">{reasonsText([group.junk.main])}</span>}
        {group.back && <strong>{group.back.folder === null ? T.back.before : shortPath(group.back.folder)}</strong>}
        <span>{T.group.photos(group.members.length)}</span>
        <span className="muted">{groupWhen(group, photos)}</span>
        <span className="muted">{T.group.wasted(bytes(group.wasted))}</span>
        {sorted && <span className="chip sorted">{T.sort.sorted}</span>}
      </header>
      {group.back?.folder === null && <p className="muted small">{T.back.beforeHelp}</p>}
      {group.back && <KeptStrip group={group} photos={photos} files={files} />}
      <ul className="photos">
        {group.members.map((i, n) => {
          const p = photos[i];
          const like = likenessText(photos, group, i);
          const mark = sorted || decidedAlone(group) ? marks?.[n] : undefined;
          return (
            <li key={p.key} className={[i === group.best ? 'best' : '', mark ?? ''].join(' ').trim() || undefined}>
              <button className="thumb" onClick={() => onOpen(n)} aria-label={p.name}>
                {thumbs.get(p.key) ? <img src={thumbs.get(p.key)} alt="" loading="lazy" /> : <span className="placeholder" />}
                {i === group.best && (
                  <span className="badge">
                    {T.group.suggestion} · {T.group.reasons[group.reason]}
                  </span>
                )}
              </button>
              <div className="meta">
                {mark && <span className={`mark ${mark}`}>{mark === 'keep' ? `✓ ${T.sort.kept}` : `✕ ${T.sort.removed}`}</span>}
                <span className="name" title={p.path}>
                  {p.name}
                </span>
                <span className="folder muted" title={folderOf(p.path)}>
                  {folderOf(shortPath(p.path))}
                </span>
                <span className="muted">
                  {p.width && p.height ? `${p.width} × ${p.height} · ` : ''}
                  {bytes(p.size)}
                </span>
                {like && <span className="like">{like}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      <footer>
        {onRestore ? (
          <button className="secondary" onClick={onRestore}>
            {T.ignored.restore}
          </button>
        ) : (
          <>
            <button className={sorted ? 'secondary' : 'primary'} onClick={onSort}>
              {sorted ? T.sort.edit : T.sort.sortThis}
            </button>
            <span className="spacer" />
            {!group.back && (
              <button className="secondary" onClick={onIgnore} title={group.junk ? T.ignored.helpJunk : T.ignored.help}>
                {group.junk ? T.group.wrongJunk : T.group.wrong}
              </button>
            )}
          </>
        )}
      </footer>
    </article>
  );
});
