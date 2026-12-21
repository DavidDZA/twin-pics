import { useEffect, useState } from 'react';
import { db } from '../core/db';

/** Une petite image gardée en base (vignette d'un visage, miniature d'une photo), lue quand elle s'affiche. */
function useBlob(read: () => Promise<{ blob: Blob } | undefined>, id: string): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let made: string | undefined;
    let gone = false;
    read().then(
      (row) => {
        if (gone || !row) return;
        made = URL.createObjectURL(row.blob);
        setUrl(made);
      },
      () => undefined,
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
      setUrl(undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return url;
}

export function Avatar({ face }: { face: string }) {
  const url = useBlob(() => db.avatars.get(face), face);
  return url ? <img className="avatar" src={url} alt="" draggable={false} /> : <span className="avatar placeholder" />;
}

export function PhotoThumb({ photo }: { photo: string }) {
  const url = useBlob(() => db.thumbs.get(photo), photo);
  return url ? <img src={url} alt="" draggable={false} /> : <span className="placeholder" />;
}
