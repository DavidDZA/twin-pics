/** Compte rendu d'une suppression, en haut des résultats, avec « Annuler ». */
import { T, bytes } from '../i18n';
import { remover } from '../platform';
import type { Report } from './useRemoval';

export function RemoveReport({ report, onUndo, onClose }: { report: Report; onUndo: () => void; onClose: () => void }) {
  return (
    <div className="report" role="status" data-testid="remove-report">
      {report.done > 0 && (
        <p>
          <strong>{T.remove.done(report.done, bytes(report.bytes))}</strong> {!remover?.folder ? T.android.doneTrash : report.mode === 'trash' ? T.remove.doneTrash : report.folders.length > 1 ? T.remove.doneFolders(T.remove.folderName) : T.remove.doneFolder(report.folders[0])}
        </p>
      )}
      {report.failedTrash > 0 && <p className="warning">{T.remove.failedTrash(report.failedTrash)}</p>}
      {report.failedMissing > 0 && <p className="muted">{T.remove.failedMissing(report.failedMissing)}</p>}
      {report.failedOther > 0 && <p className="warning">{T.remove.failedOther(report.failedOther)}</p>}
      {report.undone !== undefined && <p>{T.remove.undone(report.undone)}</p>}
      <div className="actions-row">
        {report.mode === 'folder' && report.done > 0 && (
          <button className="secondary" onClick={() => report.folders.forEach((f) => remover?.folder?.show(f))}>
            {report.folders.length > 1 ? T.remove.openFolders : T.remove.openFolder}
          </button>
        )}
        {report.moves.length > 0 && (
          <button className="secondary" onClick={onUndo}>
            {T.remove.undo}
          </button>
        )}
        <button className="secondary" onClick={onClose}>
          {T.remove.close}
        </button>
      </div>
    </div>
  );
}
