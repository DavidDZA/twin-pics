/**
 * L'appli : un écran à la fois (départ, analyse, résultats, photos par personne ; `useAnalysis`), « Stats et badges » en
 * haut, langue et liens en bas. La même interface sur le site, dans l'appli PC et l'appli Android (`platform/`).
 */
import { useEffect, useRef, useState } from 'react';
import { T } from './i18n';
import { useBack } from './core/back';
import { db } from './core/db';
import { readSetting, saveSetting } from './core/settings';
import { folderSource, phone } from './platform';
import { StartScreen } from './start/StartScreen';
import { ScanScreen } from './start/ScanScreen';
import { useAnalysis } from './start/useAnalysis';
import { useFolders } from './start/useFolders';
import { useGallery } from './start/useGallery';
import { Results } from './cleanup/Results';
import { People } from './people/People';
import { Footer } from './ui/Footer';
import { StatsDialog } from './ui/StatsDialog';
import { Toasts } from './ui/Toasts';

/** Une option de la page de départ : cochée au premier lancement (PC et téléphone), puis le choix de l'utilisateur est retenu. */
function useOption(name: 'similar' | 'junkModel'): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => readSetting(name) !== 'false');
  return [on, (v) => (setOn(v), saveSetting(name, String(v)))];
}

export default function App() {
  const [similar, setSimilar] = useOption('similar');
  const [junkModel, setJunkModel] = useOption('junkModel');
  const [stats, setStats] = useState(false);
  const folders = useFolders();
  const gallery = useGallery();
  const { screen, home, analyze, stop } = useAnalysis(folders, gallery, { similar, junkModel });
  useBack(() => home(), screen.name === 'results' || screen.name === 'people');

  // Android : l'interface s'est ouverte et lit sa base ; cette version est adoptée (sinon, retour à la précédente).
  useEffect(() => {
    if (phone?.updates) void db.open().then(() => phone!.updates!.confirm(), () => undefined);
  }, []);

  // Android : retour à l'écran de départ (après un tri, une suppression) : la galerie est relue, pour que les nombres de
  // photos des dossiers soient à jour (au premier affichage, `useGallery` la lit déjà).
  const lastScreen = useRef(screen.name);
  useEffect(() => {
    const before = lastScreen.current;
    lastScreen.current = screen.name;
    if (phone && screen.name === 'start' && before !== 'start' && gallery.access && gallery.access !== 'none') void gallery.refresh().catch(() => undefined);
  }, [screen.name, gallery]);

  return (
    <div className="app">
      <header className="top">
        <h1>
          <img className="logo" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} />
          Twin Pics
        </h1>
        {screen.name !== 'scan' && (
          <button className="secondary" onClick={() => setStats(true)}>
            {T.stats.title}
          </button>
        )}
      </header>
      <main>
        {screen.name === 'start' && (
          <StartScreen
            gallery={phone ? gallery : undefined}
            folders={folders}
            similar={similar}
            onSimilar={setSimilar}
            junkModel={junkModel}
            onJunkModel={setJunkModel}
            onAnalyze={() => void analyze()}
            onPeople={folderSource && (() => void analyze(true))}
            error={screen.error}
            onError={home}
          />
        )}
        {screen.name === 'scan' && <ScanScreen progress={screen.progress} onStop={stop} />}
        {screen.name === 'results' && (
          <Results
            result={screen.result}
            onRescan={folders.readable ? () => void analyze() : undefined}
            onFolders={() => home()}
            names={screen.source.names}
            roots={screen.source.roots}
            sorted={screen.source.sorted}
          />
        )}
        {screen.name === 'people' && (
          <People result={screen.result} onRescan={folders.readable ? () => void analyze(true) : undefined} onFolders={() => home()} roots={screen.source.roots} />
        )}
      </main>
      <Footer />
      {stats && <StatsDialog onClose={() => setStats(false)} />}
      <Toasts />
    </div>
  );
}
