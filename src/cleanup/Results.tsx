/**
 * Les résultats, une seule page. En haut : **Doublons | Photos inutiles | Déjà écartées ?** (fonctions séparées, un clic pour
 * passer de l'une à l'autre ; la troisième seulement si un dossier est « Déjà trié », ou si une photo supprimée est revenue ;
 * la dernière ouverte est retenue), « Relancer », « Dossiers… », « Effacer tous mes choix… ».
 * En dessous, la fonction choisie (`Space`), avec ses réglages, son tri, sa suppression (`RemoveDialog`) et ses propres
 * choix (`marks`, `junkMarks`, `backMarks`).
 *
 * Les photos supprimées pendant la session disparaissent des groupes (`gone`) ; le tri est retenu en base photo par
 * photo, jusqu'à la suppression ; « Pas des doublons » / « Pas inutiles » mettent un groupe de côté (`ignored.ts`).
 */
import { useMemo, useState } from 'react';
import { T, num } from '../i18n';
import type { ScanResult } from '../analysis/scan';
import type { SortedFolders } from '../platform/listing';
import { setDisplayRoots } from '../core/display';
import { BackSettings } from './BackSettings';
import type { Pending } from './choices';
import { DEFAULTS } from './groups';
import { JunkSettings } from './JunkSettings';
import { FNS, useParams, type Fn } from './params';
import { RemoveDialog } from './RemoveDialog';
import { RemoveReport } from './RemoveReport';
import { ResetDialog } from './ResetDialog';
import type { Reference } from './returning';
import { ScanInfo } from './ScanInfo';
import { SettingsPanel } from './SettingsPanel';
import { Space, totals } from './Space';
import { useChoices } from './useChoices';
import { useDiscarded } from './useDiscarded';
import { useGroups } from './useGroups';
import { useRemoval } from './useRemoval';

/** Nom de chaque fonction, et de ce qui efface ses choix. */
const NAMES: Record<Fn, string> = { dup: T.home.dup, junk: T.home.junk, back: T.results.kinds.back };
const RESET: Record<Fn, string> = { dup: T.reset.titleDup, junk: T.reset.titleJunk, back: T.back.reset };

interface Props {
  result: ScanResult;
  /** Absent quand les dossiers ne se relisent pas (champ d'envoi du site). */
  onRescan?: () => void;
  onFolders: () => void;
  /** Noms des dossiers analysés. */
  names: string[];
  /** Leurs chemins, dans l'appli PC (pour supprimer) ; aucun sur le site. */
  roots: string[];
  /** Les dossiers « Déjà trié » ; absent s'il n'y en a pas. */
  sorted?: SortedFolders;
}

export function Results({ result, onRescan, onFolders, names, roots, sorted }: Props) {
  const { photos } = result;
  setDisplayRoots(roots);
  const { params, setParams, junkParams, setJunkParams, fn: lastFn, setFn } = useParams();
  const choices = useChoices(photos);
  const discarded = useDiscarded(photos);
  const removal = useRemoval(photos, roots, discarded, (keys) => FNS.forEach((f) => choices.drop(f, keys)));
  const reference = useMemo<Reference | null>(() => (sorted ? { ...sorted, bases: roots.length ? roots : names } : null), [sorted, roots, names]);
  const { groups, pending } = useGroups(result, params, junkParams, choices, removal.gone, { reference, seen: discarded.seen });
  const hasBack = !!reference || groups.back.shown.length + groups.back.ignored.length > 0 || removal.report?.fn === 'back';
  const fns = FNS.filter((f) => f !== 'back' || hasBack);
  const fn = fns.includes(lastFn) ? lastFn : 'dup';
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
          {fns.map((f) => (
            <button key={f} className={f === fn ? `toggle on fn-${f}` : 'toggle'} aria-current={f === fn ? 'page' : undefined} onClick={() => (setFn(f), window.scrollTo(0, 0))}>
              {NAMES[f]} <span className="n">{num(totals(f, groups[f].shown).extra)}</span>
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
        {fns.some(hasChoices) && (
          <button className="secondary" onClick={() => setResetting(fns)}>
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
          ) : fn === 'back' ? (
            <BackSettings count={discarded.count} onForget={discarded.clear} />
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
          back={removing.fn === 'back'}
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
          title={resetting.length > 1 ? T.reset.title : RESET[resetting[0]]}
          sorted={toReset.reduce((s, c) => s + c.keys.length, 0)}
          ignored={toReset.reduce((s, c) => s + c.aside.length, 0)}
          onCancel={() => setResetting([])}
          onConfirm={reset}
        />
      )}
    </section>
  );
}
