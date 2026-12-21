/**
 * Les résultats, une seule page. En haut : **Doublons | Photos inutiles** (deux fonctions séparées, un clic pour passer
 * de l'une à l'autre ; la dernière ouverte est retenue), « Relancer », « Dossiers… », « Effacer tous mes choix… ».
 * En dessous, la fonction choisie (`Space`), avec ses réglages, son tri, sa suppression (`RemoveDialog`) et ses propres
 * choix (`marks`, `junkMarks`).
 *
 * Les photos supprimées pendant la session disparaissent des groupes (`gone`) ; le tri est retenu en base photo par
 * photo, jusqu'à la suppression ; « Pas des doublons » / « Pas inutiles » mettent un groupe de côté (`ignored.ts`).
 */
import { useMemo, useState } from 'react';
import { T, num } from '../i18n';
import type { ScanResult } from '../analysis/scan';
import { setDisplayRoots } from '../core/display';
import type { Pending } from './choices';
import { DEFAULTS } from './groups';
import { JunkSettings } from './JunkSettings';
import { useParams, type Fn } from './params';
import { RemoveDialog } from './RemoveDialog';
import { RemoveReport } from './RemoveReport';
import { ResetDialog } from './ResetDialog';
import { ScanInfo } from './ScanInfo';
import { SettingsPanel } from './SettingsPanel';
import { Space, totals } from './Space';
import { useChoices } from './useChoices';
import { useGroups } from './useGroups';
import { useRemoval } from './useRemoval';

const FNS: Fn[] = ['dup', 'junk'];

interface Props {
  result: ScanResult;
  /** Absent quand les dossiers ne se relisent pas (champ d'envoi du site). */
  onRescan?: () => void;
  onFolders: () => void;
  /** Noms des dossiers analysés. */
  names: string[];
  /** Leurs chemins, dans l'appli PC (pour supprimer) ; aucun sur le site. */
  roots: string[];
}

export function Results({ result, onRescan, onFolders, names, roots }: Props) {
  const { photos } = result;
  setDisplayRoots(roots);
  const { params, setParams, junkParams, setJunkParams, fn, setFn } = useParams();
  const choices = useChoices(photos);
  const removal = useRemoval(photos, roots, (keys) => FNS.forEach((f) => choices.drop(f, keys)));
  const { groups, pending } = useGroups(result, params, junkParams, choices, removal.gone);
  /** La fenêtre « Avant de supprimer » ; `exact` : toutes les copies exactes d'un coup. */
  const [removing, setRemoving] = useState<{ fn: Fn; exact: Pending | null } | null>(null);
  /** Fonctions dont on s'apprête à effacer les choix. */
  const [resetting, setResetting] = useState<Fn[]>([]);
  const hasModel = useMemo(() => photos.some((p) => p.clip), [photos]);

  const hasChoices = (f: Fn) => {
    const c = choices.choicesOf(f);
    return c.keys.length + c.aside.length > 0;
  };
  const reset = () => {
    resetting.forEach(choices.reset);
    setResetting([]);
  };
  const remove = async () => {
    if (!removing) return;
    // Refusé dans la fenêtre d'Android, rien n'a bougé : on reste devant le récapitulatif.
    if (!(await removal.remove(removing.fn, removing.exact ?? pending[removing.fn]))) return;
    setRemoving(null);
    window.scrollTo(0, 0);
  };

  const toReset = resetting.map(choices.choicesOf);

  return (
    <section className="results">
      <div className="space-head">
        <h2 className="fn-switch">
          {FNS.map((f) => (
            <button key={f} className={f === fn ? `toggle on fn-${f}` : 'toggle'} aria-current={f === fn ? 'page' : undefined} onClick={() => (setFn(f), window.scrollTo(0, 0))}>
              {f === 'dup' ? T.home.dup : T.home.junk} <span className="n">{num(totals(f, groups[f].shown).extra)}</span>
            </button>
          ))}
        </h2>
        <span className="spacer" />
        {onRescan && (
          <button className="secondary" onClick={onRescan}>
            {T.results.rescan}
          </button>
        )}
        <button className="secondary" onClick={onFolders}>
          {T.results.folders}
        </button>
        {(hasChoices('dup') || hasChoices('junk')) && (
          <button className="secondary" onClick={() => setResetting(FNS)}>
            {T.reset.button}
          </button>
        )}
      </div>
      <ScanInfo result={result} names={names} count={photos.length - removal.gone.size} />
      <Space
        key={fn}
        fn={fn}
        groups={groups[fn].shown}
        ignored={groups[fn].ignored}
        photos={photos}
        files={result.files}
        marks={choices.marks[fn]}
        pending={pending[fn]}
        settings={
          fn === 'junk' ? (
            <JunkSettings params={junkParams} onChange={setJunkParams} hasModel={hasModel} />
          ) : (
            <SettingsPanel params={params} onChange={setParams} onReset={() => setParams({ ...DEFAULTS })} />
          )
        }
        report={removal.report?.fn === fn ? <RemoveReport report={removal.report} onUndo={removal.undo} onClose={removal.closeReport} /> : null}
        onSave={(group, choice) => choices.save(fn, group, choice, groups[fn].shown)}
        onIgnore={choices.ignore}
        onRestore={(group) => choices.restoreGroup(fn, group)}
        onReset={hasChoices(fn) ? () => setResetting([fn]) : undefined}
        onRemove={(exact) => setRemoving({ fn, exact: exact ?? null })}
      />

      {removing && (
        <RemoveDialog
          pending={removing.exact ?? pending[removing.fn]}
          exact={!!removing.exact}
          photos={photos}
          names={names}
          roots={roots}
          settings={removal.settings}
          onSettings={removal.setSettings}
          working={removal.working}
          onCancel={() => setRemoving(null)}
          onConfirm={remove}
        />
      )}
      {resetting.length > 0 && (
        <ResetDialog
          title={resetting.length > 1 ? T.reset.title : resetting[0] === 'dup' ? T.reset.titleDup : T.reset.titleJunk}
          sorted={toReset.reduce((s, c) => s + c.keys.length, 0)}
          ignored={toReset.reduce((s, c) => s + c.aside.length, 0)}
          onCancel={() => setResetting([])}
          onConfirm={reset}
        />
      )}
    </section>
  );
}
