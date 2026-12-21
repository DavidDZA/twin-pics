/** Appli Android : une nouvelle version de l'interface est prête (téléchargée du site), sur la page de départ. */
import { useEffect, useState } from 'react';
import { T } from '../i18n';
import { PLAY_STORE_URL } from '../platform';
import type { UpdatesApi, UpdateStatus } from '../platform/bridge';

export function UpdateNotice({ updates }: { updates: UpdatesApi }) {
  const [status, setStatus] = useState<UpdateStatus>();

  useEffect(() => {
    void updates.status().then(setStatus, () => undefined);
    return updates.onChange(setStatus);
  }, [updates]);

  if (!status?.ready && !status?.store) return null;
  return (
    <div className="note-box update-note" role="status">
      <p>{status.ready ? T.android.updateReady : T.android.updateStore}</p>
      {status.ready ? (
        <button className="secondary" onClick={() => updates.apply()}>
          {T.android.update}
        </button>
      ) : (
        <a href={PLAY_STORE_URL} target="_blank" rel="noreferrer">
          {T.android.openStore}
        </a>
      )}
    </div>
  );
}
