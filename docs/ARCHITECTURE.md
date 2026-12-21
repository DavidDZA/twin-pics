# Architecture — comment marche Twin Pics

> **À lire en premier par toute nouvelle session de travail.** État au 15/12/2026 (version 0.14 : **photos par personne**, § 8 ; version 0.13 : **moteur natif** des
> modèles sur Android, § 3.7 ; vitesse de la reconnaissance au téléphone, § 3.6 ; version 0.12 : première **appli Android**, § 2.3 ; **doublons et photos inutiles
> séparés**, § 1 ; appli PC, § 2.1 ; habillage, § 2.2 ; tri et suppression, § 4 ; photos inutiles, § 4.3 ; groupes mis
> de côté et effacement des choix, § 4.4 ; zoom, § 4.5 ; stats et badges, § 4.6). Ce qui reste à faire est dans
> [ROADMAP.md](ROADMAP.md). L'histoire du projet (pourquoi cette appli, sources des photos,
> choix) est dans `DavidDZA\IDEES-APPLIS.md`, idée 1.

## 1. L'appli

On choisit un ou plusieurs dossiers de photos, l'appli trouve les groupes de doublons, propose la photo à garder, fait trier
chaque groupe et supprime ce qui doit l'être après un récapitulatif. **Rien ne quitte l'ordinateur** : les photos sont
lues et analysées sur place ; seul le modèle des photos similaires est téléchargé (une fois).

Une seule interface (React), sous trois formes (`src/platform/`) :

- **Appli PC** (Windows, exe portable, Electron, § 2.1).
- **Site** (GitHub Pages, Chrome ou Edge) : pour essayer. Il trouve et trie ; la fenêtre « Avant de supprimer » y
  explique que la suppression se fait dans l'appli PC (lien vers les *Releases*).
- **Appli Android** (Capacitor, § 2.3) : la galerie du téléphone à la place des dossiers.

Pas de version Mac ni iPhone (décision du 23/11/2026).

Depuis la 0.14, une seconde fonction à part : les **photos par personne** (§ 8), avec sa propre analyse et son propre écran
(`People`), ouverte par « Voir par personne » sur la page de départ. Elle partage la liste des dossiers, la visionneuse et les
miniatures, rien d'autre.

Trois écrans (`App.tsx`), et le bouton « Stats et badges » en haut :

- **Départ** (`StartScreen`) : la **liste des dossiers** (§ 1.1), « Choisir un dossier de photos » puis « Ajouter un
  dossier », « Analyser » ; cases « Chercher aussi les photos similaires » et « Reconnaître aussi les documents… »
  (retenues : `opt-similar`, `opt-junk-model`, localStorage). Sur le site, une ligne renvoie vers l'appli PC.
- **Analyse** (`ScanScreen`) : étape en cours, barre de progression, temps restant estimé, « Arrêter » ; sur Android,
  l'analyse continue écran éteint ou dans une autre appli, avec une notification (0.13.2, § 2.3).
  « Téléchargement du modèle » ne s'affiche que s'il est vraiment téléchargé, sinon « Préparation du modèle ».
- **Résultats** (`Results`), **une seule page** (0.7). Une barre en haut : **« Doublons | Photos inutiles »** (nombre de
  photos ; un clic passe de l'une à l'autre, la dernière ouverte est retenue : `last-function`), « Relancer »,
  « Dossiers… » (retour à la liste), « Effacer tous mes choix… » (s'il y en a) ; puis une ligne : photos analysées, durée,
  noms des dossiers s'il y en a plusieurs, ce qui n'a pas été
  analysé, où ont tourné les modèles. En dessous, la fonction choisie (`Space`) : 3 cases, la barre de tri (« Trier… »,
  « Continuer le tri », « Revoir le tri » ; « Supprimer n photos… »), ses réglages (`SettingsPanel` ou `JunkSettings`,
  retenus : `detect-params`, `junk-params`), ses groupes (`GroupCard`, 30 puis « Voir plus » : état du tri photo par photo,
  « Trier ce groupe », « Pas des doublons » / « Pas inutiles ») et ses « Groupes mis de côté ». Les doublons ont en plus
  les onglets par niveau et « Supprimer toutes les copies exactes… ». Deux fonctions séparées depuis la 0.5 (« on se perd
  un peu ») ; la page intermédiaire à deux cartes et son « Retour » (0.5 et 0.6) ont été retirés à la demande de
  l'utilisateur.
  **Rien n'est partagé entre les deux** : choix (`marks`, `junkMarks`), groupes mis de côté, suppression. Une photo
  inutile qui a aussi un double apparaît dans les deux ; supprimée d'un côté, elle disparaît de l'autre.
- **Android** : même page de départ, avec la galerie (`GalleryPicker`, `useGallery`) à la place de la liste des
  dossiers, § 2.3.
- Par-dessus : l'**écran de tri** (`Sorter`, plein écran), la **visionneuse** (`Viewer`, § 4.5), les fenêtres **« Avant de
  supprimer »** (`RemoveDialog`), « Effacer mes choix » (`ResetDialog`, une fonction ou les deux), « Stats et badges » (`StatsDialog`), et les petits
  messages (`Toasts`, `notify.ts` : badge gagné, groupe mis de côté avec « Annuler »).

### 1.1 Plusieurs dossiers à la fois (0.8, 24/11/2026 ; `folders.ts`)

Demandé par l'utilisateur (deux disques, le PC et une clé).

- **Liste** retenue d'une fois à l'autre : `reglages.json` (`folders`) dans l'appli PC, meta `folders` sur le site (accès
  File System Access API ; pas les dossiers du champ d'envoi). L'ancien dossier unique (`lastFolder`, meta `folder`) est
  repris. Un clic de plus qu'avant pour un nouveau dossier (« Analyser »), autant que « Reprendre » pour l'ancien. Dans
  l'appli PC, la fenêtre de choix en accepte plusieurs d'un coup (Ctrl).
- **Jamais deux fois la même photo** : elle serait en double d'elle-même, et supprimée. Un dossier déjà compris dans un
  autre n'est pas ajouté ; un dossier qui en comprend d'autres prend leur place ; un message le dit (`addFolder`). Dans
  l'appli PC, second contrôle à la lecture, par le vrai emplacement (`independentRoots`, `realpath`) : lecteur réseau,
  « subst » ou jonction. Champ d'envoi du site : le navigateur cache les chemins, un dossier renvoyé (un fichier commun)
  remplace l'ancien.
- **L'ordre compte** : chaque photo a le rang de son dossier (`PhotoInfo.rank`) ; entre deux copies, celle du dossier le
  plus haut est proposée, avant les autres règles de l'originale (raison « dossier prioritaire »). Pour les quasi
  identiques et les similaires, la taille et la netteté passent toujours avant. La liste se range comme les classements de
  Rank It All (`FolderList`) : **poignée ⠿** à glisser (souris, doigt), ou flèches haut et bas du clavier ; code maison
  (`dropIndex`, `moveTo`), sans bibliothèque. Le premier essai, « Mettre en premier », n'était pas compris par
  l'utilisateur : le texte dit maintenant à quoi sert l'ordre.
- **Dossier débranché ou refusé** : il reste dans la liste (« Introuvable pour l'instant »), l'analyse se fait sans lui et
  le dit ; ses choix restent en base.
- **Noms** : dans l'appli PC, deux dossiers du même nom sont montrés avec leur chemin complet (`display.ts`) ; sur le
  site, « Photos » et « Photos (2) », sans quoi leurs photos auraient la même clé.
- **Suppression** : § 4.2. Le récapitulatif compte ce qui part de chaque dossier et, pour « toutes les copies exactes »,
  prévient si l'un d'eux est une sauvegarde.

## 2. Technique

| Élément | Choix |
|---|---|
| Front | Vite, React 19, TypeScript ; CSS `src/styles.css` (base, thème clair / sombre selon l'appareil), `src/sort.css` (tri, suppression), `src/junk.css` (swipe), `src/space.css` (deux cartes, stats), `src/people.css` (photos par personne), `src/theme.css` (habillage, § 2.2) |
| Appli PC | **Electron** 45 (`electron/`, construit par esbuild), exe portable par **electron-builder** (`npm run dist`, workflow `release.yml`) : § 2.1 |
| Base locale | IndexedDB via **Dexie** (`src/lib/db.ts`), base `twin-pics` : `photos`, `thumbs`, `labels`, `meta`, `marks`, `junkMarks`, et pour les personnes `faces`, `avatars`, `people`, `faceTags` |
| Lecture des dossiers | Appli PC : le processus principal liste les dossiers (`electron/list.ts`), la page lit chaque photo par `app://twin-pics/_photo/…`. Site : **File System Access API** (`showDirectoryPicker`, Chrome / Edge), sinon champ `webkitdirectory` (`files.ts`) |
| Analyse | fichiers lus par la page (2 à la fois), analysés dans des workers (`analyze.worker.ts`), un par cœur moins un (6 au plus) ; EXIF par **exifr** |
| Photos similaires | **Transformers.js** + ONNX Runtime Web, modèle `onnx-community/dinov2-small` : carte graphique (WebGPU, `fp16`, 44 Mo), sinon processeur (WebAssembly, `q8`, 24 Mo) ; appli Android : **ONNX Runtime pour Android** (moteur natif, plusieurs cœurs, § 3.7) |
| Photos inutiles | règles sur des mesures de qualité (`quality.ts`) ; modèle **MobileCLIP-S1** (`Xenova/mobileclip_s1`, partie image) : carte graphique (`fp16`, 43 Mo), sinon processeur (`fp32`, 86 Mo) ; phrases livrées avec l'appli (`junkPrompts.json`), § 4.3 |
| Visages | **ONNX Runtime Web** : **YuNet** (processeur, 0,2 Mo, livré) et **AuraFace** (carte graphique, sinon processeur ; 261 Mo, téléchargé), § 8 |
| Hébergement | Site : **GitHub Pages** (`https://daviddza.github.io/twin-pics/`), déployé à chaque push sur `main`. Appli PC : *Releases* GitHub, une par version de `package.json` |
| Tests | **Vitest** (`tests/`, Node : empreintes, regroupement, tri, liste et suppression de l'appli PC sur un vrai dossier temporaire, traductions) ; **Playwright** (`e2e/` : le site, Chrome installé, téléphone et PC ; `e2e-pc/` : la vraie appli Electron ou l'exe) |

```
electron/            appli PC (processus principal, Node) : construit en dist-electron/ par scripts/build-electron.mjs
  main.ts              fenêtre, protocole app://twin-pics/, échanges avec l'interface (IPC)
  preload.ts           window.twinPics (types : src/platform/bridge.ts)
  list.ts              liste des dossiers ; remove.ts : Corbeille, dossier « À supprimer », annulation ; paths.ts
src/
  App.tsx            les trois écrans, lancement de l'analyse
  platform/          site, appli PC ou Android : index.ts (desktop, remover, réglages de suppression), bridge.ts (types), android.ts (galerie)
  lib/
    files.ts           une photo trouvée (FoundFile), lecture du dossier sur le site
    filetypes.ts       types de fichiers, dossiers ignorés (partagé avec electron/)
    choices.ts         le tri : garder / supprimer, photos à supprimer, copies exactes d'un coup, duels (code pur)
    ignored.ts         groupes mis de côté (« Pas des doublons », « Pas inutiles ») (code pur)
    stats.ts           stats et badges (code pur) ; statsStore.ts : leur enregistrement ; notify.ts : messages
    zoom.ts            zoom de la visionneuse : molette, clavier, deux doigts (code pur)
    quality.ts         netteté de la zone la plus nette, luminosité, contraste (code pur)
    junk.ts            photos inutiles : raisons, scores MobileCLIP, groupes (code pur) ; junkPrompts.json
    clip.worker.ts     MobileCLIP (vecteur de 512 nombres par photo)
    albums.ts          dossiers de la galerie du téléphone (code pur) ; back.ts : bouton Retour d'Android
    folders.ts         liste des dossiers (ajout, ordre, noms), § 1.1 ; components/FolderList : la poignée ⠿
    nameDate.ts        date de prise de vue lue dans le nom du fichier (code pur), § 3
    display.ts         chemins affichés à partir du dossier analysé
    scan.ts            l'analyse de bout en bout (base, lecture, workers, modèle, paires)
    nativeModel.ts     modèles sur le moteur natif du téléphone (Android, § 3.7) : carré RVB, « worker » natif
    background.ts      analyse en arrière-plan (Android, § 2.3) : progression envoyée à la notification
    pool.ts            limiter les tâches simultanées (Limiter), faire travailler des workers (WorkerPool), progression de la reconnaissance (PhotoProgress), workers par modèle
    analyze.worker.ts  une photo : EXIF, décodage, dHash, netteté, miniature, SHA-256, entrée du modèle
    embed.worker.ts    le modèle des photos similaires (vecteur de 384 nombres par photo)
    pairs.worker.ts    paires candidates (findPairs) hors de l'interface
    imagehash.ts       dHash, Hamming, netteté, cosinus : code pur, testé sous Node
    groups.ts          paires candidates, groupes, suggestion : code pur
    faceScan.ts        l'analyse des visages de bout en bout ; faces.ts : modèles, messages, nom d'un visage en base (§ 8)
    faces.worker.ts    visages d'une photo (YuNet), redressés ; faceid.worker.ts : leur vecteur (AuraFace)
    faceGeometry.ts    lire les sorties de YuNet, redresser un visage (code pur)
    people.ts          qui est qui : reconnus, inconnus regroupés, propositions (code pur) ; people.worker.ts
    answers.ts         réponses de l'utilisateur (nommer, ignorer, corriger, réunir) ; album.ts : filtre, années (code pur)
    db.ts model.ts messages.ts
  components/        écrans et briques (Results, Space, GroupCard, Sorter, SwipeSorter, RemoveDialog, Viewer, StatsDialog…) ;
                     scanText.ts : textes de la progression (écran d'analyse, notification)
                     People (PeopleAsk, PeopleAlbum, WhoBar, PersonDialog, usePeople) : photos par personne
  i18n/              un dictionnaire par langue (fr.ts en référence)
android/             appli Android (Capacitor) : Gallery.java (MediaStore), GalleryPlugin.java, MainActivity.java ;
                     Models.java + ModelsPlugin.java : moteur natif des modèles (ONNX Runtime pour Android, § 3.7) ;
                     AnalysisService.java : analyse en arrière-plan (service au premier plan, § 2.3)
tests/  e2e/  e2e-pc/  e2e-android/  Vitest, Playwright site, appli PC, téléphone simulé (e2e/photos.ts : dossier d'essai)
scripts/             construction et lancement de l'appli PC, icône (build/icon.ico, depuis public/favicon.svg)
tools/vitesse/       banc de mesure de vitesse (décodage, modèle sur processeur ou carte graphique), § 3.5
tools/inutiles/      phrases de MobileCLIP et calibrage des photos inutiles sur un dossier, § 4.3
tools/doublons/      paires quasi identiques d'un dossier, retenues ou refusées, § 3.3
tools/visages/       visages d'un dossier regroupés, seuils, § 8.3
```

### 2.1 Appli PC (Electron)

Décidée le 22/11/2026 : un exe plutôt qu'un site, pour un vrai accès au disque (Corbeille de Windows, dossier
« À supprimer », pas de permission à redonner à chaque lancement). Même modèle que My Concert Setlists : exe
**portable** (rien à installer, non signé), construit et publié par GitHub Actions.

- **L'interface est le site construit** (`dist/`), servie par le protocole `app://twin-pics/` (`protocol.handle`,
  schéma déclaré `standard` et `secure`) : une origine stable où marchent IndexedDB, les workers en module, le cache
  du modèle (Cache Storage) et la carte graphique (WebGPU, vérifié : « calculées par la carte graphique »). En
  développement (`npm run dev:pc`), elle vient de Vite (`VITE_DEV_URL`).
- **Photos** : `app://twin-pics/_photo/<chemin>` ; le processus principal ne sert que les fichiers des dossiers
  choisis pendant la session (`roots`). Les chemins sont complets, avec des « / » (`F:/Photos/a.jpg`) ; ils servent
  aussi de clé (`photoKey`). Affichés à partir de leur dossier analysé (`display.ts`), complets dans l'infobulle.
- **Pont** (`preload.ts`, `contextIsolation`, `sandbox`) : `window.twinPics` = choisir des dossiers, dossiers de la
  dernière fois (`reglages.json` dans le dossier de l'appli), lister, choisir le dossier « À supprimer », supprimer, annuler, ouvrir
  l'Explorateur, ouvrir un lien. Les liens `target="_blank"` s'ouvrent dans le navigateur.
- **Ouverture** (23/11/2026, l'utilisateur trouvait l'appli lente à s'ouvrir ; mesures sur son PC) : le portable
  d'electron-builder se décompresse à chaque lancement (≈ 300 Mo, vérifiés par l'antivirus), sans rien montrer : **34 à
  36 s** la première fois, 9 s ensuite ; l'appli elle-même s'ouvre en 0,5 s (5 s la toute première fois).
  Depuis la 0.6, **notre script d'exe portable** (`build/portable.nsi`, mis à la place du modèle d'electron-builder par
  `scripts/portable-nsi.mjs` dans `npm run dist` et `release.yml`) : fenêtre avec **barre de progression** et texte dans la
  langue de Windows, et appli décompressée **gardée** dans `%LOCALAPPDATA%\Twin Pics Portable\<construction>` (dossier
  d'attente renommé à la fin ; constructions précédentes effacées). Mesuré : barre à 0,6 s, appli à 8 à 11 s la première
  fois, **0,4 s ensuite**. Le modèle, lui, décompressait puis copiait tout une seconde fois.
  Dans la page, **barre d'ouverture** (`index.html`, sans code) jusqu'à ce que l'appli la remplace, sur le fond de la
  fenêtre (`backgroundColor` : pas d'éclair blanc).
- **Pas d'installateur** : il y en a eu un en 0.5 et 0.6, pour contourner la lenteur du portable ; inutile depuis que
  celui-ci s'ouvre tout de suite (décision de l'utilisateur, 23/11), et l'utilisateur ne comprenait pas où il installait.
  `release.yml` ouvre l'exe portable pour l'essayer avant de publier.
- **Une seule fenêtre** (`requestSingleInstanceLock`) : deux appli ouvertes se disputeraient la base locale.
- **Paquet** : toutes les dépendances sont des `devDependencies` (l'interface est empaquetée par Vite) : l'exe
  n'embarque aucun `node_modules` (≈ 110 Mo, Electron compris).
- Variables d'environnement des tests : `TP_USER_DATA` (dossier de l'appli), `TP_PICK_FOLDER` /
  `TP_PICK_REMOVE_FOLDER` (réponses des fenêtres de choix de dossier ; plusieurs séparés par « ; »), `TP_FAKE_TRASH` (dossier qui remplace la
  Corbeille), `TP_FAKE_TRASH_FAIL` (Corbeille refusée, comme sur une clé USB).

### 2.2 Habillage (`theme.css`)

Demandé le 22/11/2026 : « un peu plus fun ». Chargé en dernier, il ne change que l'apparence : les couleurs du logo
(bleu `--brand-a`, orange `--brand-b`) en dégradé (`--brand`) pour les boutons principaux, les onglets choisis, les
titres et les chiffres ; deux halos de couleur en fond ; boutons arrondis qui réagissent au survol et au clic ; cartes
douces avec ombre ; un emoji décoratif par case de chiffres (👯 🗂️ 💾, ignorés par les lecteurs d'écran) ;
**logo animé** (`TwinCards` : deux photos jumelles qui se rejoignent au départ, se mélangent pendant l'analyse) ;
barre de progression du tri ; « VS » entre les deux photos d'un duel ; 🎉 à la fin du tri et après une suppression.
Toutes les animations s'arrêtent si le système demande moins de mouvement (`prefers-reduced-motion`).

### 2.3 Appli Android (Capacitor, 0.12, 25/11/2026)

Feu vert de l'utilisateur le 25/11. Même interface, emballée par **Capacitor 8** (`capacitor.config.json`, `android/`) : le
site construit (`dist/`) dans une WebView, et un module natif **Java** (le modèle de projet de Capacitor l'est ; pas de
Kotlin à ajouter). Mise en route et premier essai : [ANDROID.md](ANDROID.md).

- **Android 11 au moins** (API 30) : c'est la première version qui a la corbeille du système ; avant, une suppression
  serait définitive. WebView 111 au moins (mise à jour par le Play Store).
- **Galerie** (`Gallery.java`) : liste par MediaStore (mémoire du téléphone et carte SD), chemins « DCIM/Camera/… »
  (carte SD : précédés du nom du volume). Photo lue à `https://localhost/_photo/<numéro>`, servie par
  `MainActivity` (`shouldInterceptRequest`). `ACCESS_MEDIA_LOCATION` + `setRequireOriginal` : sans eux, Android efface le
  lieu à la lecture, et deux fichiers différents paraîtraient identiques octet pour octet.
- **Autorisation** : toutes les photos, ou seulement celles choisies (Android 14) ; refusée : bouton vers les réglages.
- **Dossiers** (`albums.ts`) : tous cochés au départ ; on retient ceux **décochés** (`albums-off`), un nouveau dossier est
  donc analysé d'office. La galerie est relue à chaque analyse et au retour dans l'appli. HEIC comptées à part. Le
  bouton **« Analyser n photos » est au-dessus** de la liste déroulante des dossiers (0.12.4, demandé par l'utilisateur :
  le geste principal d'abord ; avant, il était en dessous, poussé vers le bas quand la liste s'ouvrait).
- **Suppression** (`remover` dans `platform/index.ts`, commun à l'appli PC) : `MediaStore.createTrashRequest`, par lots de
  1 000 (Android demande confirmation à chaque lot) ; récupérables 30 jours. Photos disparues écartées avant (une seule
  ferait refuser toute la demande). Refus : on reste devant le récapitulatif. « Annuler » les sort de la corbeille
  (Android redemande).
- **Bouton Retour** (`back.ts`) : ferme la dernière chose ouverte ; sinon l'appli passe en arrière-plan sans se fermer.
- **Retour à l'écran de départ** (après un tri, une suppression) : la galerie est relue (`App.tsx`), pour que les
  nombres de photos des dossiers soient à jour (0.12.3 ; avant, ils restaient ceux d'avant la suppression).
- **Arrêter** : coupe aussi un modèle en cours de chargement (`loadModel` reçoit le signal) ; avant la 0.12.2, l'arrêt
  attendait la fin du téléchargement et de la préparation, ce qui figeait le téléphone.
- **Analyse en arrière-plan** (0.13.2, demandée par l'utilisateur le 03/12/2026 : 18 000 photos sur son téléphone, environ
  2 h 30 la première fois) : pendant l'analyse, un **service au premier plan** (`AnalysisService.java`) garde l'appli en
  vie écran éteint ou dans une autre appli, avec une **notification** de progression (une ligne par étape, « Analyse des
  photos : 120 / 18 000 », barre ; `progressLine` dans `scanText.ts`, envoyée au plus toutes les 2 s par
  `backgroundReporter`, `background.ts`). Sans lui, Android fige une appli en arrière-plan en quelques secondes et peut
  la fermer. Détails :
  - **verrou partiel** (`PARTIAL_WAKE_LOCK`, 10 h au plus) : le processeur reste éveillé, l'écran peut s'éteindre ;
  - **type** « traitement de médias » (`mediaProcessing`, Android 15 et plus), « synchronisation de données »
    (`dataSync`) avant ; Android 15 les limite à 6 h par jour (`onTimeout` : le service s'arrête proprement) ;
  - **page** : la WebView garde la priorité de l'appli même cachée (`setRendererPriorityPolicy(IMPORTANT, false)` dans
    `MainActivity`) ; Capacitor ne met pas ses minuteries en pause (`KeepRunning`, vrai par défaut) ;
  - **fin** : le service s'arrête ; si l'appli n'est pas à l'écran, une notification « Analyse terminée — n photos
    analysées » la rouvre d'un toucher (effacée au retour dans l'appli) ; « Arrêter » ou une erreur : rien ;
  - **notifications** (Android 13 et plus) : la permission est demandée une fois, au début de la première analyse ;
    refusée, le service marche quand même (notification cachée) ;
  - service refusé par Android (rare) : l'écran reste allumé, comme avant la 0.13.2 (`FLAG_KEEP_SCREEN_ON`) ;
  - à l'écran d'analyse : « Tu peux éteindre l'écran ou changer d'appli… laisse le téléphone en charge » ;
  - **Play Console** : ces permissions (`FOREGROUND_SERVICE_DATA_SYNC`, `FOREGROUND_SERVICE_MEDIA_PROCESSING`) demandent
    une déclaration (*Contenu de l'appli → Services de premier plan*), ANDROID.md § 3.
  Page fermée par Android malgré tout (mémoire) : ce qui est analysé est en base, une nouvelle analyse reprend là.
- **Mémoire** : 3 workers d'analyse au plus (2 si le téléphone a 4 Go ou moins ; une photo de 50 Mpx décodée = 200 Mo) ;
  les modèles tournent dans le **moteur natif** (0.13, § 3.7) ; s'il échoue, dans la page : un worker par modèle sur le
  processeur, **deux** à partir de 8 Go et 8 cœurs (0.12.4, `modelWorkers` ; chacun garde tout le modèle, 100 à 250 Mo).
  Les deux recherches à modèle sont **cochées au premier lancement**, comme sur
  PC (demande de l'utilisateur, 02/12/2026) ; le choix de l'utilisateur est retenu ensuite (`opt-similar`, `opt-junk-model`).
- **Carte graphique** (modèles de la page seulement, quand le moteur natif manque) : WebGPU est dans la WebView depuis sa
  version 146 (début 2026) ; sinon processeur. Depuis la 0.12.4,
  une carte graphique sans demi-précision sert quand même, en pleine précision (`gpuDtype`). À vérifier sur un vrai
  téléphone (celui simulé n'en dit rien) : la ligne des résultats le dit. Vitesse : § 3.6.
- **Barres d'Android** (plein écran obligatoire depuis Android 15) : marges posées par Capacitor (`SystemBars`, la page
  n'a pas `viewport-fit=cover`). Fond de la fenêtre clair ou sombre comme la page.
- **Pas de sauvegarde chez Google** (`allowBackup=false`) : la base contient des miniatures.
- Version de `package.json` (0.13.3 → code 1303). Icône : `npm run icon:android`. Règles de confidentialité :
  `public/confidentialite.html` (6 langues).
- **Photo illisible à la lecture** (disparue entre la liste et l'analyse, sur toutes les plateformes) : comptée illisible,
  l'analyse continue, rien n'est retenu en base (`error: 'read'`). Avant, toute l'analyse échouait.

### 2.4 Mise à jour de l'interface Android depuis le site (0.15, 21/12/2026)

Demandée par l'utilisateur : ne plus importer un AAB à chaque modification. L'appli Android est un **lanceur** : pousser
sur `main` publie le site, et l'appli télécharge ces mêmes fichiers. Un nouvel AAB ne sert que si le code Java change.

- **Même adresse, donc mêmes données** : la page reste à `https://localhost` ; seuls les fichiers servis changent
  (`setServerPath` de Capacitor). L'analyse, le tri, les réglages et les stats restent. C'est pourquoi l'appli n'ouvre pas
  le site directement, et n'est pas une TWA : une autre adresse serait repartie d'une base vide (et une TWA n'a ni la
  galerie, ni la corbeille, ni l'analyse écran éteint).
- **Publication** : `npm run build` écrit `dist/phone.json` (`scripts/phone-manifest.mjs`) : chaque fichier et son SHA-256,
  la version, `build` (date du commit) et `shell` (fonctions natives nécessaires, `androidShell` de `package.json`). Les
  adresses de la page sont relatives (`base: './'`) : les mêmes fichiers pour le site, l'exe et le téléphone.
- **Téléchargement** (`WebUpdatePlugin.java`) : à l'ouverture et au retour dans l'appli (au plus une fois par minute). Les
  fichiers inchangés sont copiés du téléphone (le moteur de 27 Mo ne se retélécharge pas) ; un téléchargement coupé
  reprend. Un fichier qui ne correspond pas à la liste (site en cours de publication) : rien ne change, on réessaie.
- **Installation** : au lancement suivant, ou tout de suite par « Mettre à jour » (`UpdateNotice`, page de départ).
- **Retour en arrière** (`WebVersions.java`, code pur, `WebVersionsTest`) : la page confirme qu'elle s'ouvre et lit sa base
  (`updates.confirm`, `App.tsx`). Sans confirmation au bout de 30 s, ou après deux ouvertures ratées, la version précédente
  revient, et celle-là n'est plus proposée ; la suivante, si.
- **`androidShell`** : à augmenter dans `package.json` quand la page a besoin d'une fonction Java nouvelle. L'appli installée
  ne télécharge alors pas la page, et propose le Play Store ; il faut un nouvel AAB (ANDROID.md § 3).
- Un AAB plus récent que la version téléchargée la remplace par l'interface qu'il contient.
- Essai de bout en bout sur le téléphone simulé : `e2e-android/mise-a-jour.spec.ts` (faux site, données comparées avant et
  après, version cassée). L'appli de débogage ne lit jamais le vrai site.

## 3. L'analyse (`scan.ts`)

**Chaque photo n'est lue qu'une fois sur le disque** (21/11/2026). La version 0.1 relisait toutes les photos pour le
modèle : sur un disque dur (60 à 150 Mo/s), 10 000 photos (56 Go) prenaient 15 min d'analyse puis 50 min de photos
similaires (§ 3.5).

```
lecture (la page, 2 fichiers à la fois) → analyse (workers) → modèles (carte graphique, ou 2 workers processeur)
```

Deux modèles, chacun s'il est demandé (cases de la page de départ) : DINOv2 (photos similaires, `embed.worker.ts`) et
MobileCLIP (photos inutiles, `clip.worker.ts`). Ils reçoivent la même petite version de la photo (petit côté de
256 px, préparée par l'analyse) : toujours une seule lecture du fichier.

1. **Liste** des photos (sous-dossiers compris ; corbeilles et dossiers système ignorés). Images lues : jpg, jpeg,
   png, webp, gif, bmp, avif. HEIC / HEIF (iPhone) et vidéos comptées à part : Chrome ne sait pas ouvrir le HEIC.
2. **Reprise** : chaque photo a une clé `chemin + taille + date de modification` (`photoKey`) ; une photo déjà en base
   n'est pas réanalysée. Relancer l'analyse d'un dossier déjà vu prend quelques secondes. Exception : une photo
   mesurée avec une autre version des mesures de qualité (`qv` ≠ `QUALITY_VERSION`) est réanalysée — la première
   analyse en version 0.4 relit donc une fois toutes les photos analysées avant.
3. **Les modèles se chargent** pendant que l'analyse commence, **seulement s'il y a des photos à leur montrer** : la
   version utilisée la dernière fois (meta `models`) suffit à savoir que toutes les photos ont déjà leur vecteur.
   Relancer un dossier déjà vu ne charge donc aucun modèle (1 493 photos : 0,5 s, au lieu de 10 à 20 s de préparation
   des modèles). Si un modèle n'est pas prêt à la fin de l'analyse, la progression montre son téléchargement (jusqu'à
   sa fin seulement, 0.13.3), les essais de vitesse du téléphone (Android, la première fois, § 3.7), ou
   « Préparation du modèle » s'il est déjà sur l'appareil (`modelCached` regarde le cache de Transformers.js). Jusqu'à la
   0.4, elle disait « Téléchargement » dans les deux cas : les modèles n'étaient pourtant téléchargés qu'une fois.
   **L'analyse n'attend jamais les modèles** (0.12.3) : une petite version ne leur est confiée que s'ils sont prêts et
   que la file (`MODEL_QUEUE`, 64) a de la place (`Limiter.tryAcquire`) ; sinon la photo n'est pas marquée « envoyée »
   (`sentDino`, `sentClip`) et elle est relue pour eux juste après l'analyse (étape 7). Avant, l'analyse attendait une
   place : au téléphone (02/12/2026, 90 photos), vite jusqu'à 65, puis environ 30 s par photo, au pas du téléchargement
   et du modèle sur le processeur.
4. **Lecture** : la page lit le fichier (`file.arrayBuffer()`), **2 à la fois au plus** (`READS_AT_ONCE` : un disque
   dur ralentit s'il saute d'un fichier à l'autre), et le transfère au worker (sans copie). Au plus « workers + 4 »
   photos en mémoire à la fois.
5. **Analyse** dans les workers (`analyze.worker.ts`, un par cœur moins un, 6 au plus) :
   - date de prise de vue (`DateTimeOriginal`, sinon `CreateDate`) et appareil (EXIF). Sans date EXIF, celle **du nom du
     fichier** (0.11, `nameDate.ts`) : `IMG_20210505_172047.jpg`, `20240428_130249.jpg`, `PXL_…` (heure universelle),
     `2021-05-05 17.20.47.jpg`. Seulement des JPEG, une date et une heure complètes ; jamais dans un dossier de messagerie
     (date de l'envoi), ni pour une capture d'écran. Calculée à chaque analyse (`shotTime`), jamais en base : rien à relire,
     sauf les photos qui ont alors besoin du modèle. Vérifié sur `photos test` : 1 464 sur 1 468 à 4 s au plus de leur date
     EXIF, mais souvent à 1 à 3 s (d'où la règle des rafales, § 3.3) ;
   - décodage avec l'orientation EXIF ; petite version de 256 px → **dHash** ; version de 1024 px → **netteté** et
     **mesures de qualité** (`quality.ts`, § 4.3) ;
   - **miniature** JPEG de 200 px (table `thumbs`) ;
   - **SHA-256** seulement si un autre fichier a la même taille (deux copies exactes ont forcément la même) ;
   - **entrée des modèles** (petit côté de 256 px) : pour toutes les photos si MobileCLIP est demandé, sinon pour les
     photos **datées** si les photos similaires le sont (`wantPixels` : `all` / `dated` / `none`).
   Une photo illisible garde `error: 'decode'`.
6. **Modèles**, au fil de l'analyse : chaque entrée part aussitôt dans DINOv2 (photo datée) et dans MobileCLIP
   (toujours ; une copie quand les deux la veulent, elle est transférée). Au plus 64 entrées
   en attente (`MODEL_QUEUE`, ≈ 350 Ko chacune) : au-delà, la photo est relue pour lui après l'analyse (étape 3, depuis
   la 0.12.3 ; avant, l'analyse attendait le modèle). Toutes les photos datées passent
   dans le modèle (on ne sait qu'à la fin lesquelles ont une voisine dans le temps ; sur la carte graphique, ça ne coûte
   presque rien).
7. **Photos déjà analysées sans vecteur d'un modèle** (option cochée après coup, autre version du modèle) : relues
   une seule fois pour tous les modèles qui leur manquent, en mode `pixels` (décodage seul) ; pour DINOv2, seulement
   celles qui ont une voisine à moins de 30 min (`needsVector`) ; pour MobileCLIP, toutes.
   **Progression « Reconnaissance des photos »** (`PhotoProgress`, 0.12.4) : comptée **en photos** (une photo vue par les
   deux modèles compte une fois), sur un total fixe dès le départ : celles confiées aux modèles pendant l'analyse, plus
   toutes celles à relire, annoncées avant la relecture. Jusqu'à la 0.12.3, le total ne comptait que les passages déjà
   lancés et grandissait au fil de la relecture (remarque de l'utilisateur au téléphone, 02/12/2026 : « 1/10, puis 10/25,
   puis 20/40… jusqu'à 80/100, à la fin 100/100 »).
8. **Paires candidates** (`findPairs`, dans `pairs.worker.ts`) avec les seuils les plus larges des curseurs
   (`LIMITS`) ; ensuite, chaque mouvement de curseur ne fait que `buildGroups` sur ces paires : instantané.

« Arrêter » arrête tous les workers (`WorkerPool.terminate`) ; ce qui a été analysé est déjà en base.

### 3.1 Empreintes (`imagehash.ts`)

- **dHash** : image en niveaux de gris réduite à 9 × 8 (moyenne des surfaces), chaque bit dit si une case est plus
  claire que sa voisine de droite. Insensible au redimensionnement, à la recompression, aux petites retouches.
  Distance = nombre de bits différents (Hamming). Les images presque uniformes (≤ 4 ou ≥ 60 bits à 1 : photos noires,
  ciel uni) ne sont jamais rapprochées par leur dHash, seulement par leur SHA-256.
- **Netteté** : variance du laplacien **rapportée au contraste** (variance des niveaux de gris), sur une version de
  1024 px. Mesurée d'abord sur la version de 256 px, elle jugeait plus nette une photo légèrement floue mais plus
  claire (photos d'essai, 20/11) : à 256 px un léger flou disparaît, et la variance du laplacien grandit avec le
  contraste. Ne se compare qu'entre photos d'un même groupe.

### 3.2 Modèle des photos similaires (`embed.worker.ts`, `model.ts`)

DINOv2-small (Meta, Apache 2.0) : bon pour reconnaître « la même scène », mieux que CLIP qui rapproche plutôt « le même
sujet ». Vecteur = jeton CLS (384 nombres), normalisé ; ressemblance = cosinus. Entrée : petit côté de 256 px (le
modèle garde le carré central de 224 px). Téléchargé depuis Hugging Face et gardé par le navigateur (Cache Storage) ;
le moteur WebAssembly d'ONNX Runtime (27 Mo) est servi par le site lui-même.

- **Carte graphique** (WebGPU) : version `fp16` (44 Mo) si elle calcule en demi-précision (`shader-f16`), sinon `fp32`
  (88 Mo ; 0.12.4, `gpuDtype` : avant, c'était le processeur, bien plus lent), un worker. Même règle pour MobileCLIP.
- Sinon **processeur** (WebAssembly) : version `q8` (24 Mo), deux workers. `localStorage['model-device'] = 'wasm'`
  force le processeur (tests, dépannage).
- Un vecteur garde le nom de sa version (`embModel` = `embedId(dtype)`) : changer de version le fait recalculer.
  Les deux versions donnent presque les mêmes ressemblances (écart de 0,035 au plus, § 3.5), mais les seuils sont à
  régler sur la version de la carte graphique.
- Les résultats disent où le modèle a tourné (« calculées par la carte graphique / le processeur ») et, depuis la 0.12.4,
  le **temps moyen par photo** de chaque modèle (« 850 ms par photo » ; mesuré dans le worker, `ms` du message `vector` ;
  seulement pour les photos passées dans le modèle cette fois).

Mesures du 20/11 (Node, q8, fonds d'écran de Windows et variantes) : même image décalée de 6 % ou retouchée 0,91 à
0,98 ; images différentes 0,56 à 0,72 ; deux fonds d'écran du même thème (même composition, autres couleurs) 0,98.
Rafale d'essai (cadrage décalé de 14 %, plus claire, floue) : 0,877.

### 3.3 Groupes (`groups.ts`)

- **Copies exactes** et **quasi identiques** (dHash ≤ `nearMax`, 8 par défaut) : reliées directement, cherchées
  partout, quelle que soit la date.
- **Similaires** (cosinus ≥ `simMin`, 0,90 par défaut, et écart de prise de vue ≤ `windowMin`, 10 min par défaut) :
  des paires les plus ressemblantes aux moins ressemblantes, avec un **garde-fou contre les chaînes** : deux groupes ne
  fusionnent que si toutes leurs photos se ressemblent au moins à `simMin − 0,05` (`CHAIN_SLACK`). Sans lui, A
  ressemble à B, B à C… et le groupe réunit des photos sans rapport.
- Nature du groupe : « copies exactes » si tous les fichiers sont identiques, « similaires » si un lien « similaire » a
  servi **ou si c'est une rafale**, sinon « quasi identiques ».
- **Rafale parmi les quasi identiques** (`burstShots`, 0.10, 24/11/2026) : deux prises de vue presque pareilles ont des dHash
  aussi proches qu'une photo et sa copie. Leur groupe, déjà relié par le dHash, restait « quasi identique », et l'appli y
  proposait le plus gros fichier au lieu de la photo la plus nette (26 des 32 groupes quasi identiques de `photos test` ; 8
  suggestions changent). Les dates tranchent : au moins deux photos datées, de la plus grande définition du groupe, à 1 s
  d'écart au moins (précision de l'EXIF) et `windowMin` au plus. La suggestion se choisit parmi ces prises de vue : jamais
  une copie réduite ou sans date (WhatsApp), même jugée plus nette. Même date = copie ou retouche : rien ne change. Sans
  modèle, donc aussi quand les photos similaires ne sont pas demandées. Les dates EXIF et celles des noms (0.11) sont
  comparées **à part** : une photo et sa copie sans EXIF ont 1 à 3 s d'écart sans être une rafale. Les EXIF d'abord, les
  autres pouvant être leurs copies.
- **Suggestion** (`suggestBest`) : copies exactes → celle du dossier le plus haut (§ 1.1), sinon l'originale (pas dans un dossier WhatsApp, Telegram,
  téléchargements, pas de « (1) » ni « Copie » dans le nom ; puis la plus ancienne, puis le chemin le plus court) ;
  quasi identiques → la plus grande définition, puis le plus gros fichier ; similaires → la plus nette.
- Les photos **presque vides** (`isFlat` : dHash ≤ 4 ou ≥ 60 bits à 1, ou **contraste < 10**) ne sont jamais « quasi
  identiques » ni « similaires » (le modèle les juge pareilles, mais ce ne sont pas des doublons à départager) : elles
  vont dans les photos inutiles (§ 4.3). Le contraste a été ajouté le 23/11/2026 : les photos noires de l'utilisateur
  (une poche, à Cuba) ont une empreinte faite de bruit (31 bits à 1 sur 64, donc pas « uniforme »), à 6 ou 7 bits d'un
  ciel bleu de Croatie : 25 photos noires se retrouvaient en double d'une photo de mer. Vérifié sur ses 1 493 photos
  (`node tools/doublons/empreintes.mjs`) : seules ces paires sont refusées, 103 groupes de doublons, aucune photo noire.
- Groupes triés par date ; dans un groupe, la suggestion d'abord, puis par date. Identifiant stable (`groupId`) :
  empreinte des clés des photos, pour retrouver les groupes mis de côté.
- Sous chaque photo, sa ressemblance avec la suggestion : « identique », « n bits d'écart » ou « ressemble à n % ».

### 3.4 Base locale (`db.ts`)

- `photos` : une ligne par fichier (clé, chemin, taille, date de modification, SHA-256, dHash, netteté, dimensions,
  date EXIF, appareil, erreur, vecteur et nom du modèle).
- `thumbs` : miniatures (≈ 10 Ko chacune ; à surveiller pour 50 000 photos : ROADMAP).
- `labels` : groupes mis de côté (`groupId`, verdict `wrong`, nature, clés des photos), § 4.4. Les anciens verdicts
  `good` (« Bien trouvé », jusqu'à la 0.4, sans effet) sont ignorés.
- `meta` : `folders` (site : accès aux dossiers, gardés par Chrome ; redemandés au clic sur « Analyser ») ;
  `models` (versions des modèles), `stats` (§ 4.6).
- `photos` porte aussi, depuis la version 0.4 : `quality` et `qv` (mesures de qualité et leur version), `clip` et
  `clipModel` (vecteur MobileCLIP et sa version, `clipId(dtype)`).
- `marks` (version 2 de la base, doublons) et `junkMarks` (version 3, photos inutiles : copiées des `marks` des groupes
  « j… ») : le tri, photo par photo (`key`, `mark` = `keep` / `remove`, `groupId`, date), § 4.

- `faces`, `avatars`, `people`, `faceTags` (version 4) : photos par personne, § 8.4.

### 3.5 Vitesse (21/11/2026)

Premier essai de l'utilisateur (version 0.1) : 10 000 photos, 56 Go, sur un **disque dur** : 15 min d'analyse, puis
50 min de photos similaires. Banc de mesure `node tools/vitesse/mesure.mjs [dossier]` (Chrome installé, 30 photos de
12 Mpx générées si aucun dossier), sur le PC de l'utilisateur (Ryzen 5 5600G, 12 fils ; carte NVIDIA) :

| Étape | Par photo |
|---|---|
| Décodage d'une photo de 12 Mpx | 110 à 122 ms (87 à 101 ms en la décodant directement réduite) |
| Modèle, processeur `q8`, 1 worker | 278 à 286 ms |
| Modèle, processeur `q8`, 4 workers | 105 à 140 ms |
| Modèle, carte graphique `fp32` / `fp16` | 34 / 29 à 31 ms (chargement 7 à 16 s, une fois) |
| Modèle, carte graphique `q8` | 351 ms (à éviter) |

Accord avec le processeur `q8` : vecteurs d'une même photo à 0,984 au moins, ressemblances entre photos à 0,035 près.

Appli entière, 60 photos datées de 12 Mpx sur SSD : **372 ms par photo en version 0.1, 93 ms en 0.2** (4 fois plus
rapide). Sur un disque dur, la lecture des fichiers devient la limite (56 Go à ≈ 60 Mo/s ≈ 15 min), lue une seule
fois au lieu de deux.

### 3.6 Vitesse sur téléphone : la reconnaissance (02/12/2026, 0.12.4)

Retour de l'utilisateur sur la 0.12.3 : l'analyse va bien, mais la **reconnaissance** (les deux modèles) « prend un temps
fou ». Question posée : atteint-on les limites d'un téléphone pas très puissant ?

**Réponse : pas les limites du téléphone, celles de la WebView.** Dans l'appli Android, les modèles tournent dans la page
(ONNX Runtime Web), avec trois freins :

1. **Un seul cœur par modèle.** ONNX Runtime Web ne calcule sur plusieurs cœurs que si la page est « isolée »
   (`crossOriginIsolated`, en-têtes COOP et COEP, qui donnent `SharedArrayBuffer`). Chrome sur Android le permet depuis
   la version 88 ; **la WebView d'Android ne l'a jamais permis** (pas de COOP : sources Chromium, blink-dev, 2020 ; rien
   trouvé de plus récent). Chaque worker de modèle calcule donc sur un cœur, alors que le téléphone en a 8.
2. **Probablement pas de carte graphique.** WebGPU n'est dans la WebView que depuis sa version 146, et le modèle
   demandait la demi-précision (`shader-f16`), jamais confirmée dans la WebView ; sinon : le processeur. Depuis la
   0.12.4, une carte graphique sans demi-précision sert quand même (`fp32`).
3. **WebAssembly** : 1,5 à 3 fois plus lent que le même calcul en code natif (pas d'instructions propres au processeur
   du téléphone, pas de puce d'IA).

Ordres de grandeur (estimés, pas mesurés sur le téléphone de l'utilisateur) : sur le PC, DINOv2 `q8` prend 280 ms par
photo sur un cœur (§ 3.5) ; un cœur de téléphone est 2 à 4 fois plus lent (plus encore si Android met le worker sur un
petit cœur), et MobileCLIP `fp32` sur le processeur est plus lourd que DINOv2 `q8`. D'où **1 à 3 s par photo**, les deux
modèles tournant en même temps : 100 photos ≈ 2 à 5 min, 1 000 photos ≈ 20 à 50 min, une galerie de 10 000 photos
plusieurs heures. L'étape « analyse » (décodage, empreintes) utilise déjà 3 workers et passe mieux.

**Fait en 0.12.4** (sans changer de moteur) : temps par photo affiché dans les résultats (ce que le téléphone donne
vraiment) ; carte graphique sans demi-précision utilisée ; deux workers par modèle sur un téléphone de 8 Go et 8 cœurs
(environ deux fois plus vite, si la mémoire suit) ; progression juste (§ 3, étape 7). **Essai** : `MainActivity` pose les
en-têtes COOP et COEP sur toutes les pages de l'appli ; le téléphone simulé dit si la WebView les suit
(`crossOriginIsolated`, annotation « WebView » du workflow) ; si oui, ONNX Runtime calcule sur plusieurs cœurs sans rien
changer d'autre. **Résultat** (02/12/2026, WebView 124) : page **non isolée**, `SharedArrayBuffer` absent — confirmé, la
WebView ne le permet pas ; le moteur natif reste la seule voie vers plusieurs cœurs. Même essai : DINOv2 à 929 ms par photo
sur le téléphone simulé (première mesure affichée par la 0.12.4).

**La vraie solution : un moteur natif**, demandé par l'utilisateur le 02/12/2026 (« lance-toi ») et fait en **0.13** :
§ 3.7.

### 3.7 Moteur natif des modèles (Android, 0.13)

Les deux modèles tournent dans **ONNX Runtime pour Android** (`com.microsoft.onnxruntime:onnxruntime-android`, module
`ModelsPlugin.java`), hors de la WebView : **plusieurs cœurs**, code natif au lieu de WebAssembly. Le reste de l'analyse
ne change pas.

```
page : lecture, décodage, petite version (analyze.worker.ts) → carré RVB de 256 px (squareRgb), base64
     → ModelsPlugin.embed (Java, une file par modèle) → Models.tensor → ONNX Runtime → vecteur (384 ou 512 nombres)
```

- **Côté page** (`nativeModel.ts`) : un modèle natif ressemble à un modèle de la page — un `WorkerPool` dont le « worker »
  (`nativeWorker`) confie chaque photo au téléphone et rend les mêmes messages (`vector`, `failed`) ; `scan.ts` le prend en
  premier sur Android (`nativeFirst`), et reprend les modèles de la page si le moteur natif échoue (pas de réseau pour le
  télécharger, erreur de chargement). `model-device` = `wasm` force la page. « Arrêter » coupe le téléchargement natif
  (`release`).
- **La photo envoyée** : le carré central de 256 px en RVB (196 Ko, 262 Ko en base64 : le pont de Capacitor ne transporte
  que du texte), tiré de la petite version que l'analyse prépare déjà (petit côté de 256 px ; une photo plus petite est
  agrandie, bilinéaire). C'est ce que Transformers.js donne à MobileCLIP (petit côté 256, carré central 256) ; DINOv2
  prend le carré central de 224 px de ce carré, comme Transformers.js (petit côté 256, carré central 224).
- **Côté Java** (`Models.java`, code pur, essayé par `ModelsTest`) : couleurs / 255 ; DINOv2 normalisé comme ImageNet
  (moyenne 0,485 / 0,456 / 0,406, écart type 0,229 / 0,224 / 0,225), MobileCLIP sans normalisation (d'après les
  `preprocessor_config.json` des deux modèles) ; vecteur = premier jeton de `last_hidden_state` (DINOv2, comme le pipeline
  `image-feature-extraction`) ou `image_embeds` (MobileCLIP), ramené à une longueur de 1.
- **Modèles** : les mêmes fichiers que la page sur le processeur — DINOv2 `q8` (`model_quantized.onnx`, 24 Mo),
  MobileCLIP `fp32` (`vision_model.onnx`, 86 Mo) — téléchargés par Java depuis Hugging Face la première fois, gardés dans
  le dossier de l'appli (`files/models/`, un fichier `.part` tant que ce n'est pas fini). Progression : événements
  `progress` du module, même barre que dans la page. **Reprise** (0.13.3, `Models.download`) : un téléchargement coupé
  (« Arrêter », réseau, appli fermée) garde son `.part` et demande la suite au serveur (en-tête `Range`, réponse 206) ;
  serveur qui renvoie tout (200) : on repart de zéro ; morceau plus long que le fichier (416) : effacé. Avant, le `.part`
  était effacé à chaque arrêt. Délai sans données : 30 s (60 s avant).
- **Vecteurs à part** : `NATIVE_IDS` (`…@q8-natif`, `…@fp32-natif`). Mêmes fichiers, mais la préparation diffère d'un
  pixel (recadrage arrondi, agrandissement) : jamais comparés à ceux de la page. Une galerie déjà reconnue par la 0.12 est
  recalculée une fois.
- **Sessions** : une par modèle, préparées à chaque analyse qui en a besoin, libérées à la fin (`release`) ; une file par
  modèle (une photo à la fois, calculée sur plusieurs cœurs), fermée seulement après le calcul en cours.
- **Cœurs** (0.13.1, `ModelsPlugin.environment`, `Models.threads`) : **un seul groupe de fils de calcul pour les deux
  modèles** (`ThreadingOptions` d'ONNX Runtime, `disablePerSessionThreads`), sans attente active (`setGlobalSpinControl(false)`).
  En 0.13.0, chaque modèle avait le sien (la moitié des cœurs, 4 au plus) : 8 fils sur un téléphone à 8 cœurs, dont la
  moitié sur les cœurs lents, et des fils qui tournaient à vide entre deux calculs, au détriment de l'autre modèle.
  Le nombre de fils vient de la vitesse de chaque cœur (`/sys/devices/system/cpu/cpuN/cpu_capacity`, sinon la fréquence
  maximale) : ONNX Runtime coupe chaque calcul en parts égales, le calcul attend donc le cœur le plus lent qu'il occupe ;
  avec les k cœurs les plus rapides, il avance à k × (vitesse du k-ième). On garde le meilleur k (6 au plus, un cœur de
  plus seulement s'il fait gagner 10 %) : un haut de gamme (1 très rapide, 3 rapides, 4 lents) calcule sur ses 4 cœurs
  rapides, un milieu de gamme (2 rapides, 6 lents) sur 6 cœurs. Vitesse illisible : tous les cœurs, 6 au plus.
- **Résultats** : « Photos similaires calculées par le téléphone, sur 4 cœurs. » (le nombre de fils) et le temps par photo.
- **Mesuré** (03/12/2026, téléphone simulé de GitHub : x86_64, 4 cœurs, 4 Go ; mêmes photos, les deux modèles ensemble,
  `e2e-android`) : moteur natif **1,1 s** par photo pour DINOv2 et **0,7 s** pour MobileCLIP ; page **1,7 s** et **2,4 s**.
  MobileCLIP 3,4 fois plus rapide, DINOv2 1,5 fois, la reconnaissance environ 2 fois (les deux modèles tournent en même
  temps : le plus lent fixe le pas). Même ressemblance de la rafale d'essai (86 % des deux côtés) : la préparation des
  photos est la bonne. Un vrai téléphone a 8 cœurs (4 fils par modèle au lieu de 2) et un processeur ARM, où ONNX Runtime
  calcule le `q8` avec des instructions dédiées : il devrait faire mieux ; seul l'essai de l'utilisateur le dira. Si
  DINOv2 reste le plus lent, essayer sa version `fp32` (88 Mo) : sur un processeur sans ces instructions, le `q8` y perd.
- **Mesuré sur le téléphone de l'utilisateur** (03/12/2026, 0.13.1, milieu de gamme, 6 cœurs choisis) : DINOv2
  **609 ms** par photo, MobileCLIP **453 ms** ; 69 photos en 35 s, soit 0,5 s par photo : ce sont les modèles qui
  fixent le pas, pas la lecture des photos. Pour ses 18 000 photos : environ 2 h 30 la première fois, d'où l'analyse
  en arrière-plan (§ 2.3) et les essais qui suivent.
- **Le téléphone choisit sa façon de calculer** (0.13.2, `ModelsPlugin.tune`, `Models.choose`) : chaque téléphone est
  différent, et les mesures du téléphone simulé (x86) ne disent rien d'un processeur ARM ni de sa puce d'IA. À la
  première analyse, pour chaque modèle, le téléphone essaie chaque **version** (`Models.variants` : DINOv2 `q8` et
  `fp32`, 88 Mo de plus téléchargés une fois ; MobileCLIP `fp32`) avec chaque **façon de calculer** (`Models.ENGINES`) :
  - `cpu` : ONNX Runtime seul (la façon de la 0.13) ;
  - `xnnpack` : module XNNPACK d'ONNX Runtime, souvent plus rapide pour les convolutions (MobileCLIP) ;
  - `nnapi` : puce d'IA ou graphique du téléphone (NNAPI, demi-précision permise, sans le calcul de secours de NNAPI
    sur le processeur : très lent). Abandonné par Android 15 mais encore là ; beaucoup de téléphones le font mal, d'où
    la vérification qui suit.

  Sur une image d'essai fixe (`Models.testImage` : dégradés et motifs, une image unie cacherait des erreurs) : un
  passage à vide, puis 3 calculs chronométrés (temps médian). Le vecteur est comparé à celui du processeur seul, même
  version : ressemblance d'au moins 0,995 (`Models.SAME`), sinon refusé (puce qui calcule mal). Le premier essai qui
  marche est la référence ; un autre ne la remplace que s'il est **au moins 10 % plus rapide** (`Models.GAIN`). Les
  tailles des entrées sont fixées (`setSymbolicDimensionValue`, `Models.fixedDims` : NNAPI l'exige, ONNX Runtime
  optimise mieux). Un essai à la fois (`TUNE_LOCK`, les deux modèles se chargent ensemble ; téléchargements en dehors).
  Le choix est **gardé** (préférences `models`, clé `tuning-1-<modèle>` : version, façon, tailles) : les analyses
  suivantes le reprennent sans rien essayer ; changer les façons essayées = changer la clé. Une version non choisie est
  effacée du téléphone. Choix illisible ou qui ne marche plus : nouveaux essais.
  - **Vecteurs** : nommés d'après la version (`nativeId` : `…@q8-natif`, `…@fp32-natif`), pas d'après la façon (même
    vecteur à 0,995 près).
  - **Résultats** : « calculées par la puce d'IA du téléphone » si NNAPI est choisi, sinon « par le téléphone, sur n
    cœurs ». Ce qui a été essayé est gardé dans la page (`localStorage`, `native-tuning-dino`, `native-tuning-clip`),
    par exemple « q8/cpu 954 ms ; q8/xnnpack 1020 ms ; q8/nnapi échec ; fp32/cpu 1300 ms ; … → q8/cpu ».
  - **« Arrêter »** pendant la préparation : la page n'attend plus le téléphone (`loadNative`, 0.13.2) ; le téléphone
    finit l'étape en cours puis libère tout. Avant, l'écran attendait la fin de la préparation.
  - **Premier départ plus clair** (0.13.3, après l'essai de la 0.13.2 par l'utilisateur, 03/12/2026 : « resté figé un
    moment à 199 Mo sur 199 Mo » ; après « Arrêter » puis relance, « soit ça recommençait le téléchargement, soit ça
    bloquait sur Préparation du modèle »). Causes : les essais (jusqu'à 9 sessions, dont NNAPI, qui peut mettre des
    minutes à préparer un modèle) ne montraient rien, la barre restait sur les octets ; un arrêt effaçait le
    téléchargement en cours et tous les essais déjà faits ; le chargement relancé attendait derrière l'ancien (deux fils
    en tout pour les chargements). Désormais :
    - **étape « Essais de vitesse du téléphone : 3 / 9 »** (phase `tuning`, événements `progress` avec `step: 'tune'`),
      avec la phrase « Une seule fois : le téléphone cherche sa façon la plus rapide… » ; aussi dans la notification. La
      barre quitte les octets dès que le téléchargement est fini (`showBytes` dans `scan.ts`, aussi pour la page sur PC :
      « Préparation du modèle » au lieu de « 44 Mo / 44 Mo ») ;
    - **essais repris** : chaque essai fini est noté dans les préférences (`trials-1-<modèle>`, `Models.TrialLog` :
      résultats, vecteur de référence du processeur seul, essai en cours) ; une relance ne refait que ceux qui manquent,
      puis le journal est effacé quand le choix est fait ;
    - **essai bloquant écarté** : au plus 60 s par essai (`Models.TRIAL_LIMIT_MS`, « trop long »), le calcul abandonné
      finit à part et ferme sa session ; un essai resté « en cours » (appli plantée ou fermée pendant la préparation par
      la puce d'IA) compte comme un échec (« interrompu ») et n'est pas refait — sauf le processeur seul, la référence ;
    - **un fil par chargement** (`loader`) : une relance n'attend plus derrière l'ancien chargement ; elle attend
      seulement que l'essai en cours de l'ancien finisse (`TUNE_LOCK`, « Arrêter » coupe l'attente) ;
    - fichier qu'ONNX Runtime n'arrive pas à ouvrir avec le processeur seul : effacé, retéléchargé la fois suivante.
  - **Mesuré sur le téléphone de l'utilisateur** (0.13.2, 03/12/2026) : DINOv2 **438 ms** par photo (609 en 0.13.1),
    MobileCLIP **449 ms** (453) ; les essais ont donc trouvé mieux pour DINOv2, rien pour MobileCLIP. La façon choisie
    n'a pas été relevée (gardée dans la page, `native-tuning-dino`). Pistes restantes, pas faites (gain incertain ou
    résultats à recalibrer) : une image plus petite pour DINOv2, plusieurs photos par calcul, les photos récentes en
    premier.
- Pas encore : décodage par Android (`ImageDecoder` : plus rapide, lirait le HEIC) ; les photos récentes en premier.

## 4. Tri et suppression

Demandé le 22/11/2026 : deux façons de trier, une pour le PC (plus de place) et une pour le téléphone, avec un bouton
pour passer de l'une à l'autre ; garder une photo (cas de base), plusieurs, ou aucune ; un récapitulatif avant de
supprimer ; les suppressions faites à la fin, en une fois.

### 4.1 Le tri (`Sorter`, `choices.ts`)

- **Plein écran**, groupe par groupe : « Groupe i sur N », nature, nombre de photos, date, « n gardées, n à supprimer ».
  Bouton **« Affichage : Grille | Duels »** (retenu : `sort-view` ; par défaut, duels si l'écran est tactile ou petit,
  grille sinon). « Retour aux groupes » ferme.
- **Grille** : tout le groupe à l'écran, aussi grand que possible (2 colonnes jusqu'à 4 photos, 3 jusqu'à 9, puis 4 ;
  les lignes se partagent la hauteur ; **deux photos** : l'une sous l'autre sur toute la hauteur quand l'écran est en
  portrait, comme un duel, côte à côte en paysage — classe `pair`, 0.12.4, demandé par l'utilisateur), la suggestion gardée et les autres à supprimer (`suggestionOnly`). Un clic sur
  une photo change son choix (cadre vert plein « ✓ Gardée » / rouge pointillé « ✕ À supprimer », photo pâlie) ;
  touches 1 à 9 et Entrée ; **« Plein écran »**, posé sur chaque photo (sous la photo au téléphone, en grille), ouvre
  la visionneuse (où le choix se change aussi). Boutons « Garder la
  suggestion », « Tout garder », « Tout supprimer » (avertissement « Aucune photo gardée »), « ‹ Précédent »,
  « Passer », « Valider › ». Les photos d'origine sont affichées jusqu'à 12 par groupe, les miniatures au-delà
  (`PhotoImage` : la miniature d'abord, puis le fichier).
- **Duels** (« duel simple + résumé », choix de l'utilisateur) : la suggestion affronte la photo suivante, on touche la
  préférée, la gagnante affronte la suivante (`startDuel`, `pickWinner`) ; à la fin, le **résumé** du groupe est la
  grille, avec seulement la gagnante gardée (`onlyKeep`) : c'est là qu'on en garde plusieurs ou aucune, ou « Refaire
  les duels ». Un groupe déjà trié s'ouvre directement sur son résumé, **un groupe de deux photos aussi** (le duel
  n'apporterait rien de plus, remarque de l'utilisateur le 22/11). « Plein écran » sur chaque photo du duel.
- **Téléphone en paysage** : les deux photos du duel côte à côte, barres compactes, consigne masquée ; le résumé défile
  et « Valider » reste collé en bas (aussi en portrait).
- **Téléphone : les photos d'abord** (0.12.3, `phone.css`, `useCompact`, même règle : largeur ≤ 600 px, ou paysage de
  hauteur ≤ 500 px). Retour de l'utilisateur (02/12/2026) : « on ne voit pas assez les photos, les autres boutons
  prennent trop de place ». Barre d'une ligne (« Fermer » au lieu de « Retour aux groupes », sans le mot « Affichage ») ;
  le groupe en une ligne (sans la date) ; l'aide (« Touche celle que tu préfères »…) jusqu'au premier geste de sa sorte
  pendant cette ouverture de l'appli (`helpSeen.ts`) ; le nom et la taille posés sur la photo (duel, swipe) ;
  « Suggestion » sans sa raison ; boutons plus fins ; au résumé, les actions rares (garder la suggestion, tout garder,
  tout supprimer, pas des doublons, refaire les duels) repliées sous **« Plus d'actions ▾ »**. Sur PC, rien ne change.
- **Retenu** : « Valider » enregistre le choix de chaque photo (`marks`) et passe au groupe suivant **non trié**.
  « Passer » ne retient rien ; en fin de liste, « Revoir les groupes passés ». Un groupe est trié quand toutes ses
  photos le sont (`isSorted`) : si les réglages changent et qu'il gagne une photo, il redevient à trier (ses choix
  restent proposés, `initialChoice`).

### 4.2 La suppression (`RemoveDialog`, `electron/remove.ts`)

- **Ce qui est supprimé** (`pendingRemoval`) : les photos « à supprimer » des groupes **triés** du moment, de la fonction
  ouverte seulement ; pour les photos inutiles, chaque photo jetée compte, même si son groupe n'est pas fini (et l'absence
  de photo gardée n'est pas signalée : c'est le but). Une photo
  marquée qui n'est plus dans aucun groupe (réglages changés) n'est jamais touchée.
- **Toutes les copies exactes** (`exactCleanup`, bouton de la page des doublons) : dans chaque groupe proposé (même
  quasi identique ou similaire), les fichiers identiques octet pour octet sauf un (la suggestion si elle en fait partie,
  sinon l'originale), sans les trier. Des copies déjà triées à la main ne sont pas concernées. Même récapitulatif.
- **« Avant de supprimer »** : « n photos à supprimer (taille), n gardées, dans n groupes », avertissement si des
  groupes ne gardent aucune photo, la liste des groupes (miniatures « Gardée » / « À supprimer », noms au clic ; 60
  groupes puis « et n autres groupes »), **« Où vont les photos supprimées »** (liste : Corbeille de Windows ou
  dossier « À supprimer », retenu : `remove-mode`, `remove-folder`), « Annuler » / « Supprimer n photos ».
- **Corbeille de Windows** (`shell.trashItem`) : sur un disque sans Corbeille (clé USB), Electron refuse au lieu
  d'effacer : la photo n'est pas touchée et le compte rendu conseille le dossier « À supprimer ».
- **Dossier « À supprimer »** : par défaut un dans chaque dossier analysé, `<dossier analysé>/Twin Pics - À supprimer`
  (même disque : déplacement immédiat ; nom traduit, toujours
  commencé par `Twin Pics - ` : jamais analysé, `isSkippedDir`), ou un seul dossier choisi (« Changer… », exclu de
  l'analyse ; les photos de plusieurs dossiers y sont séparées par le nom du leur). Les photos y gardent leurs sous-dossiers, jamais par-dessus un fichier (« plage (2).jpg ») ; d'un disque
  à l'autre, copie puis effacement. **« Annuler »** juste après les remet à leur place.
- Envoi par paquets de 20 (progression « Suppression… n / N ») ; le processus principal refuse tout fichier hors des
  dossiers analysés. Ensuite : compte rendu (« n photos supprimées, taille libérée », où elles sont, échecs), les photos
  disparaissent des groupes (`gone`) et leurs choix sont effacés. Les lignes de `photos` restent (une photo remise à
  sa place garde la même clé).

### 4.3 Photos inutiles (`quality.ts`, `junk.ts`, `clip.worker.ts`, 22/11/2026)

Idée de l'utilisateur : une catégorie à côté des doublons pour les photos « pas intéressantes » ; « tout » (floues,
sombres, poche, captures, documents, tickets, mèmes) ; un modèle téléchargé en plus, « pas de problème » ; les dossiers
WhatsApp traités comme les autres (filtres par conversation : ROADMAP § 6.1) ; des **groupes** de photos inutiles
semblables pour en traiter plusieurs d'un coup, **sans filtre de temps** ; un mode **swipe** (je garde / je jette) à la
place des duels.

- **Mesures** (`measureQuality`, sur la version de 1024 px) : `sharp` = netteté de la **zone la plus nette** (variance
  du laplacien, grille 4 × 4 ; un portrait au fond flou reste net), `lum` (luminosité moyenne), `dark` / `bright`
  (part des pixels presque noirs / blancs), `contrast` (écart type).
- **Raisons** (`junkReasons`), plusieurs possibles :
  - sans modèle : **presque vide** (contraste < 10 ; rien d'autre alors), **trop sombre** (luminosité < 35 et plus de
    55 % de pixels noirs), **trop claire** (> 228 et plus de 50 % de blancs), **floue** (`sharp` < `blurMax`, 30),
    **capture d'écran** (nom « Screenshot », « Capture d'écran »… ; ou PNG sans appareil photo aux proportions d'un
    écran ; une capture n'est jamais « floue » ni « trop claire ») ;
  - avec MobileCLIP : chaque photo comparée à 72 phrases (`tools/inutiles/prompts.ts` : catégories document, ticket,
    capture, mème, prise par erreur, et beaucoup de photos « normales ») ; softmax (échelle 100) ; une catégorie est
    retenue au-dessus de `clipMin` (70 %). **Prise par erreur** demande en plus une photo ratée (netteté < 300,
    luminosité < 50 ou contraste < 25) : le modèle seul se trompait sur les grottes, le sol d'une place, des selfies.
  - l'utilisateur décoche les raisons qu'il ne veut pas voir (`off`).
- **Les phrases** sont calculées une fois par la partie « texte » du modèle (`node tools/inutiles/calibrer.mjs
  --phrases`) et livrées (`src/lib/junkPrompts.json`, 72 vecteurs de 512) : l'utilisateur ne télécharge que la partie
  « image ». Changer une phrase : relancer `--phrases`.
- **Pas de version `q8`** du modèle : mesuré le 22/11, elle donne des résultats faux (photos de vacances « mèmes » à
  88 %) ; `fp16` et `fp32` s'accordent.
- **Calibrage** (22/11, 1 493 photos de voyage de l'utilisateur, `photos test/`) : 49 proposées (3 %), dont une série
  de 25 photos noires (une poche, à Cuba) ; sur les 24 autres, environ 6 erreurs (un distributeur, un panneau en cœur,
  un gaufrier…), à corriger par l'utilisateur ou le curseur « certitude ». Netteté des photos : 1 % sous 3,3, 5 % sous
  350, médiane 4 200. Outils : `calibrer.mjs [dossier] [nombre]` (répartitions, photos retenues par raison,
  `test-results/calibrage.json`) et `planche.mjs <raison>` (planche contact).
- **Groupes** (`buildJunkGroups`) : parmi les photos inutiles (celles des doublons comprises depuis la 0.5), deux photos
  qui partagent une raison sont reliées si MobileCLIP les juge proches (`groupMin`, 85 %), si leurs dHash sont à 6 bits
  au plus, ou si elles sont toutes deux presque vides ; même garde-fou contre les chaînes que les similaires ;
  **aucune limite de temps**. Plus gros groupes d'abord. Identifiant `j…`, pas de suggestion (`best` = −1), raisons par
  photo et raison principale (`junk`). Au-delà de 4 000 photos inutiles, pas de regroupement par le modèle (à mesurer).
- **Interface** : sa page (§ 1 ; réglages `JunkSettings` : raisons à cocher,
  curseurs netteté, certitude du modèle, ressemblance pour regrouper ; retenus : `junk-params`), cartes avec la raison
  principale et les raisons de chaque photo, « Pas inutiles ». Option de la page de départ
  « Reconnaître aussi les documents, tickets et mèmes » (`opt-junk-model`, cochée par défaut).
- **Tri** : « Affichage : Grille | Swipe » (retenu à part : `junk-view` ; swipe par défaut au téléphone). **Grille** : tout
  le groupe, à jeter par défaut (pas de suggestion). **Swipe** (`SwipeSorter`, `SwipeCard`) : **une photo à la fois**
  (demandé le 23/11/2026 ; jusqu'à la 0.4, une carte pour tout un groupe), dans l'ordre des groupes ; nom, raisons,
  taille, date ; la suivante est déjà visible sous la carte. Glissée à la souris ou au doigt (au-delà de 110 px ; tampons
  « Je garde » / « Je jette » qui apparaissent avec le geste), boutons, flèches ← → ; « Précédent » revient (le choix est
  montré et se change), « Passer » ne décide rien. **Pas de résumé à la fin** : après la dernière photo, retour à la liste.

### 4.4 Groupes mis de côté, effacer les choix (`ignored.ts`, 23/11/2026)

- **« Pas des doublons » / « Pas inutiles »** (carte du groupe, et pendant le tri) : le groupe n'est plus proposé, ni
  trié, ni supprimé ; message avec « Annuler », puis « Groupes mis de côté (n) » en bas de la page, « Remettre dans la
  liste ». Jusqu'à la 0.4, ces boutons (et « Bien trouvé », retiré) ne servaient qu'à noter la détection.
- Doublons : un groupe est caché si toutes ses photos étaient dans un même groupe mis de côté (il reste caché s'il
  rétrécit, il revient s'il gagne une photo : c'est peut-être un vrai double). Photos inutiles : photo par photo.
- **Mis de côté tout seul par le tri** (0.9, demandé le 24/11/2026 : ne plus repasser par la liste pour « Pas des
  doublons ») : déduit des choix eux-mêmes (`keptTogether`, `keptKeys`), rien de plus en base, donc un choix changé se
  répercute aussitôt et les tris d'avant la 0.9 comptent. Doublons : un groupe dont toutes les photos sont gardées, dans le
  même tri (`groupId`). S'il y a aussi des photos à supprimer, il reste « Trié » dans la liste jusqu'à leur suppression,
  puis ce qui reste est mis de côté. Photos inutiles : chaque photo gardée, tout de suite. La grille le dit (« Les photos
  gardées seront mises de côté »). « Remettre dans la liste » efface le choix de ces photos. Les deux boutons restent.
- **Photos à supprimer** : cadre rouge et étiquette, jamais de voile ni de gris (retirés en 0.9 : on ne les voyait plus,
  il fallait cliquer sur chacune), dans la grille, la liste et le récapitulatif.
- **Effacer les choix** : « Effacer tous mes choix… » (barre du haut, les deux fonctions) et, sur chaque page, **« Effacer mes
  choix des doublons… » / « … des photos inutiles… »** (0.9, celle-ci seulement). Après confirmation, les photos triées **des
  dossiers analysés** redeviennent à trier et leurs groupes mis de côté reviennent. Aucun fichier touché ; les stats restent.

### 4.5 Zoom (`zoom.ts`, `Viewer`, 23/11/2026)

Dans la visionneuse : **molette** (le point sous la souris ne bouge pas), touches **+ − 0**, double clic (250 %), boutons
− / + / « Photo entière », **deux doigts** sur un écran tactile (déjà prêt pour Android, événements « pointer »). La photo
agrandie se déplace à la souris ou au doigt, sans sortir de l'écran ; 100 % = photo entière, 1 200 % au plus. **Le zoom est
gardé en passant à la photo suivante** : on compare le même détail sur deux photos presque pareilles.

### 4.6 Stats et badges (`stats.ts`, `statsStore.ts`, `StatsDialog`, 23/11/2026)

- **Compteurs** en base (meta `stats`) : analyses, dossiers différents, plus grosse analyse ; photos triées (première
  décision seulement), gardées, la nuit (0 h à 5 h), âge de la plus ancienne (dates d'avant 1990 ignorées) ; groupes de
  doublons triés, gardés ou supprimés en entier, le plus gros ; duels, swipes, record en une minute ; photos supprimées par
  fonction (dont copies exactes), record d'un coup, suppressions, photos remises ; place libérée ; jours d'utilisation ;
  listes finies ; groupes mis de côté ; photos regardées en zoom. Les records ne baissent pas (`atLeast`), « Annuler » une
  suppression décompte.
- **Cinquante badges** (demandés par l'utilisateur ; `BADGES` : un compteur, un seuil), en 7 familles, un nom et un emoji
  chacun. Gagné = pour de bon (meta `badges` : sa date), même si le compteur redescend. Annoncé par un message (un seul
  s'il y en a plus de deux d'un coup). La 0.5 avait 8 badges à trois niveaux : ceux déjà mérités sont redonnés.
- Rien n'est envoyé. Ajouter un badge : une ligne dans `BADGES`, son nom dans les 6 langues (le test le vérifie).

## 5. Traduction

6 langues, ton familier. Langue de l'appareil si elle est traduite, sinon l'anglais ; choix en bas de page
(`app-lang`, localStorage), qui recharge la page. Dictionnaires `src/i18n/*.ts` typés sur `fr.ts` : la compilation
échoue s'il manque un texte. `tests/i18n.test.ts` : mêmes clés, aucun texte vide, aucun texte resté en français (sauf
les mots qui s'écrivent pareil, listés dans le test), pas d'espace avant « : ! ? ; » hors du français. Tailles et
durées par `Intl` (`bytes`, `duration`).

## 6. Tests

- **Lire le code de retour, pas la fin de l'affichage** : `npm run e2e | grep … && git push` pousse même si des tests
  échouent (le `grep` masque l'échec). C'est arrivé le 25/11/2026 (0.12.0 publiée avec 12 tests du site en échec).
- `npx tsc -b`, `npm test`, `npm run build`, `npm run e2e`, `npm run e2e:pc` avant chaque push ; le déploiement et la
  construction de l'exe relancent `npm test`. Après `npm run dist`, `npm run e2e:exe` passe les tests sur l'exe.
- **Vitest** : empreintes sur des images générées par sharp (`tests/images.ts` : même calcul que le worker, sous
  Node) — copie réduite et recompressée ≤ 4 bits, éclaircie ≤ 6 bits, photos différentes > 16 bits, photo floue (même
  plus claire) moins nette ; regroupement (copies exactes et suggestion de l'originale, quasi identiques selon le
  réglage, rafales parmi elles et copies qui n'en sont pas, images uniformes écartées, similaires selon la ressemblance et l'écart de temps, garde-fou contre les
  chaînes, photos sans date jamais similaires, ordre et identifiant des groupes, photos qui ont besoin du modèle) ;
  traductions (dont : le dossier « À supprimer » n'est jamais analysé, dans toutes les langues).
- **Version 0.5** : `ignored.test.ts` (groupes mis de côté : rétréci, agrandi, deux fonctions à part), `stats.test.ts`
  (50 badges différents et traduits, seuils, gardés après une annulation, annonce une seule fois, compteurs et records), `zoom.test.ts` (point fixe, bornes, deux doigts),
  `db.test.ts` (base de la 0.4 reprise), `groups.test.ts` (photos noires au bruit trompeur), `choices.test.ts` (copies
  exactes d'un coup).
- **Dates des noms** (`nameDate.test.ts`) : noms d'appareils, Pixel, date sans heure, numéros, captures, dates impossibles ou à
  venir, messageries ; `groups.test.ts` : rafale datée par les noms, copies sans EXIF, photos qui ont besoin du modèle ;
  Playwright : dossier sans EXIF (rafale, date affichée ; avec `E2E_MODELE=1`, photos similaires).
- **Photos inutiles** (`junk.test.ts`) : mesures sur des images générées (nette, floue partout, sujet net sur fond
  flou, sombre, brûlée, vide), chaque règle, captures par le nom ou les proportions, certitude du modèle, « prise par
  erreur » seulement si ratée, raisons décochées, phrases livrées (normalisées, toutes les catégories), groupes sans
  limite de temps, raisons différentes jamais ensemble, photos à laisser de côté, photo décidée seule, garde-fou contre les chaînes,
  regroupement par dHash sans le modèle, tout à jeter par défaut. Images uniformes jamais « similaires »
  (`groups.test.ts`).
- **0.12.2 et 0.12.3** (Playwright, site) : « Arrêter » pendant un téléchargement du modèle qui ne répond jamais (retour
  au départ en moins de 5 s) ; **80 photos** (`MANY_DIR`), modèle jamais prêt : l'analyse va au bout (avant : bloquée à 64) ;
  `pool.test.ts` : `tryAcquire` ; téléphone : barre d'une ligne, photos du duel ≥ 70 % de la hauteur, nom posé sur la
  photo, aide cachée après le premier choix, « Plus d'actions » replié (sur PC : tout affiché) ; Android (fausse
  galerie) : nombres de photos à jour après une suppression. Chacun de ces tests échoue sans la correction.
- **0.12.4** : `recognition.test.ts` — progression de la reconnaissance (100 photos relues : 0 / 100 dès le départ, total
  qui ne bouge jamais ; photo des deux modèles comptée une fois ; photo finie pour un modèle puis relue pour l'autre ;
  photo illisible), workers par modèle (carte graphique, PC, téléphone selon mémoire et cœurs), précision sur la carte
  graphique (`fp16` / `fp32` / rien), temps par photo (`shortTime`). Playwright : grille de deux photos l'une sous l'autre
  en portrait (≥ 55 % de la hauteur, sans défilement), côte à côte en paysage et sur PC, trois photos sans changement ;
  Android (fausse galerie) : « Analyser n photos » au-dessus de la liste des dossiers, fermée et ouverte ; avec
  `E2E_MODELE=1` : totaux montrés pendant la reconnaissance tous égaux, temps par photo affiché.
- **0.13, moteur natif** (§ 3.7) : `nativeModel.test.ts` — carré central de 256 px (photo en largeur, en hauteur, plus
  petite agrandie sans tache, dégradé gardé), base64 comme Node, « worker » natif (vecteur et temps rendus, échec d'une
  photo, modèle libéré), chargement (noms de vecteurs à part, progression, « Arrêter » coupe le téléchargement, échec
  remonté) ; **JUnit** `ModelsTest.java` (`./gradlew testDebugUnitTest`, dans le workflow Android) — carré de 224 px et
  normalisation d'ImageNet pour DINOv2, carré entier sans normalisation pour MobileCLIP, ordre des pixels, octets sans
  signe, image refusée, vecteur du premier jeton ramené à 1, fils de calcul, modèle déjà sur le téléphone jamais
  retéléchargé ; Playwright (fausse galerie, faux moteur) : les deux modèles calculés par le téléphone, temps par photo,
  aucun téléchargement par la page, modèles libérés ; moteur en panne → modèles de la page ; téléphone simulé
  (`E2E_MODELE=1`) : vrais modèles natifs, la page de texte reconnue « Document », la rafale proposée.
- **0.13.1** : JUnit `ModelsTest.java` — cœurs choisis d'après leur vitesse (haut de gamme : les 4 rapides ; milieu de
  gamme : 6 ; tous pareils ou inconnus : tous, 6 au plus ; un cœur de plus seulement s'il fait gagner 10 %), vitesse lue
  dans `cpu_capacity`, sinon la fréquence maximale, sinon inconnue ; Playwright : nombre de cœurs dans les résultats
  (« sur 4 cœurs »), espace d'au moins 12 px entre la liste des dossiers et la première option, fermée et ouverte.
- **0.13.2** : `background.test.ts` — progression envoyée à la notification au plus toutes les 2 s par étape, aussitôt
  à chaque nouvelle étape ; une ligne par étape (photos, octets, sans compte). `nativeModel.test.ts` — version choisie
  par le téléphone (vecteurs `…@fp32-natif`, essais gardés), `nativeId`, « Arrêter » pendant la préparation sans
  attendre le téléphone. JUnit `ModelsTest.java` — versions essayées (même préparation des photos), choix de la façon de
  calculer (10 % plus rapide, vecteur à 0,995 près, échecs ignorés, aucune qui marche), choix gardé (écrit, relu,
  illisible), tailles fixées, image d'essai variée, ressemblance. Playwright (fausse galerie) : service démarré puis
  arrêté avec « Analyse terminée » et le nombre de photos, progression de la notification sans rafale ; « Arrêter »
  pendant une préparation qui ne finit jamais (note sur l'écran éteint, service arrêté sans « Analyse terminée ») ;
  puce d'IA et DINOv2 `fp32` choisis : textes des résultats, vecteurs `fp32-natif`. Téléphone simulé : **analyse en
  arrière-plan** (1 500 photos, appli quittée, écran éteint, veille profonde forcée : la progression de la notification
  avance ; au retour, résultats, plus de service ni de notification) ; avec `E2E_MODELE=1`, chaque façon de calculer
  essayée et une choisie (annotations « Essais dino », « Essais clip »).
- **0.13.3** (premier départ, § 3.7) : JUnit `ModelsTest.java` — téléchargement **repris** où il s'était arrêté (petit
  serveur local qui répond à `Range` : seule la suite est demandée, la barre repart du morceau gardé), serveur sans
  reprise (on repart de zéro), morceau trop long (416 : effacé, tout redemandé), « Arrêter » garde le morceau puis la
  relance le complète ; début d'une réponse partielle ; **journal des essais** (écrit, relu, essai resté en cours compté
  « interrompu » sauf le processeur seul, version oubliée, illisible), ordre des façons, limite de temps.
  `nativeModel.test.ts` — avancée des essais transmise à la page. `background.test.ts` — « Essais de vitesse du
  téléphone : 3 / 9 » dans la notification. Playwright (fausse galerie) : téléchargement fini, l'écran passe aux essais
  (« 4 / 12 », phrase d'explication, plus d'octets), notification, puis résultats. Téléphone simulé (`E2E_MODELE=1`) :
  « Arrêter » après 2 essais, relance : pas de nouveau téléchargement, analyse au bout (annotation « Essais repris »,
  capture `android-essais.png`).
- **Mis de côté** (`ignored.test.ts`) : par un bouton, ou par le tri (tout gardé, gardé en partie, nouvelle photo, tris
  différents).
- **Tri** (`choices.test.ts`) : suggestion seule par défaut, en garder plusieurs ou aucune, groupe trié ou non, choix
  repris, photos à supprimer et place libérée, « tout supprimer » signalé, photo marquée hors groupe jamais supprimée,
  duels (la gagnante affronte la suivante, groupe de deux photos).
- **Dossiers** (`folders.test.ts`) : ajout, dossier répété ou compris dans un autre (chemins, File System Access API, champ
  d'envoi), disque entier, ordre et glissement, noms et chemins affichés ; `groups.test.ts` : copie du dossier le plus haut proposée.
- **Appli PC** (`pc.test.ts`, vrai dossier temporaire) : liste (sous-dossiers, HEIC et vidéos comptés, corbeilles et
  dossier « À supprimer » ignorés), chemins (« .. » refusé), Corbeille (refus = photo intacte), dossier « À supprimer »
  (sous-dossiers, pas d'écrasement, annulation), photo hors du dossier ou disparue, noms libres ; plusieurs
  dossiers (rangs, dossier répété, sous-dossier, jonction, dossier introuvable, « À supprimer » dans chacun ou choisi).
- **Outils de parallélisme** (`pool.test.ts`) : jamais plus de tâches simultanées que permis, place libérée après un
  échec, file d'attente du modèle qui bloque l'analyse quand elle est pleine ; une demande à la fois par worker, chaque
  réponse à sa demande, erreur limitée à sa demande, « Arrêter » qui annule tout.
- **Playwright** (`npm run e2e`) : dossier d'essai généré (`e2e/photos.ts` : copies exactes, copie WhatsApp, version
  réduite, rafale floue, photo cassée, HEIC, vidéo), lu par le champ `webkitdirectory` (la fenêtre de choix de dossier
  ne s'automatise pas). Parcours : écran de départ, groupes trouvés et suggestions, photos non analysées, curseurs,
  barre du haut sans page intermédiaire, « Pas des doublons » (annuler, retenu, remettre), seconde analyse sans rien refaire, visionneuse (zoom à la
  molette, au clavier, au double clic, à deux doigts, gardé d'une photo à l'autre), stats et badges (badge gagné et daté), un clic d'une fonction à l'autre (retenue), plusieurs dossiers (liste, ordre à la poignée et au clavier, doublons d'un dossier à l'autre, retrait), barre d'ouverture, miniatures, pas de défilement horizontal (dont le pied de page, dans les 6 langues),
  anglais. Avec `E2E_MODELE=1` (télécharge le modèle) : rafale trouvée pendant l'analyse, la plus nette proposée, et
où a tourné le modèle affiché ; même chose sur le processeur forcé ; photos similaires demandées après une analyse
sans elles (photos déjà vues complétées).
- **Playwright, visionneuse** (`e2e/parcours.spec.ts`) : flèches à gauche et à droite de la photo, clavier ; au
  téléphone, glisser le doigt.
- **Playwright, tri sur le site** (`e2e/tri.spec.ts`, téléphone et PC) : groupe de deux photos directement au résumé
  (en garder deux), deux duels dans un groupe de trois (« VS », la copie gagne), « Plein écran » pendant un duel, fin du tri, fenêtre « Avant de supprimer » sans bouton de suppression mais avec le
  lien vers l'appli PC ; grille (« Tout garder », « Passer », « Revoir les groupes passés », choix changé dans la
  visionneuse, « Trier ce groupe ») ; tri retenu après une nouvelle analyse ; effacer tous mes choix (les deux fonctions) ou ceux d'une page ; tout garder met de côté tout seul (retour en arrière, retenu, remis) ; toutes les copies exactes ; téléphone : duel l'une sous l'autre en
  portrait, côte à côte en paysage (760 × 393), résumé sans défilement horizontal. Captures dans `test-results/`.
- **Playwright, photos inutiles** (`e2e/inutiles.spec.ts`, dossier d'essai `Ratées` : deux photos noires, une floue,
  une sombre, deux captures, une page de texte) : page (6 groupes, 7 photos, les noires regroupées, raisons), réglages
  (décocher « Floue »), swipe photo par photo (bouton, clavier, geste à la souris, geste trop court sans effet, retour en
  arrière, reprise, fin sans résumé, revoir le tri), « Pas inutiles »,
  grille (tout à jeter par défaut, plein écran), téléphone (swipe par défaut, carte et boutons à l'écran en portrait et
  en paysage) ; avec `E2E_MODELE=1` : page de texte « Document », photos noires « Prise par erreur », sur la carte
  graphique et sur le processeur ; deuxième analyse sans charger de modèle, modèle relu sans « Téléchargement ».
- **Playwright, appli PC** (`npm run e2e:pc`, `e2e-pc/appli.spec.ts`, vraie appli Electron, copie du dossier
  d'essai) : photos d'origine lues par `app://`, grille, récapitulatif, Corbeille (dossier d'essai), dossier « À
  supprimer » (sous-dossiers, ignoré par la nouvelle analyse), annulation, toutes les copies exactes, disque sans Corbeille, « Tout supprimer »
  et touches 1 à 9 / Entrée, tri et dossier retrouvés au lancement suivant, plusieurs dossiers (choisis d'un coup, « À supprimer » dans chacun,
  annulation, clé débranchée, dossier retenu par une version d'avant la 0.8), photos inutiles triées en swipe puis à la
  Corbeille ; avec `E2E_MODELE=1`, photos similaires
  sur la carte graphique.

- **Android** : `android.test.ts` (dossiers, corbeille acceptée, refusée, en erreur, annulée par lots, bouton Retour) ;
  `e2e/android.spec.ts` (l'interface avec une fausse galerie, `window.twinPicsAndroid`) ; `e2e-android/` : la **vraie appli
  sur un téléphone simulé** (Android 15, dans GitHub Actions) — autorisation, analyse, paysage, corbeille d'Android,
  annulation, bouton Retour, les deux modèles sur le moteur natif (0.13). Le résultat et les erreurs sont en annotations du
  workflow, avec la ligne des résultats (temps par photo).
  Pièges : Playwright fait croire à la page qu'elle est toujours visible (l'arrière-plan se vérifie par `dumpsys`) ; les
  fenêtres d'Android se trouvent par `uiautomator` ; « … ne répond pas » est normal sur ce téléphone très chargé.
  `i18n.test.ts` : les règles de confidentialité ont les mêmes points dans les 6 langues.

- **Photos par personne (0.14)** : `people.test.ts` — inconnus regroupés du plus au moins fréquent, jamais deux visages d'une
  photo ensemble, un nom retrouve les autres visages, doute = question, petit visage flou jamais demandé ; **enfants** (de
  proche en proche d'une année à l'autre, jamais avant la naissance, deux enfants pareils au même âge) ; liste stable
  pendant les réponses ; réponses (même nom, retirés, « ce n'est pas », ignorer, réunir, annuler) ; filtre « ensemble »,
  années et mois, jour lu dans le nom ; photo déplacée ; YuNet et redressement. Playwright (`personnes.spec.ts`, téléphone et
  PC) : visages posés directement en base (le dossier d'essai est dessiné, et le modèle pèse 261 Mo) — nommer au clavier,
  « C'est Lou ? », ignorer et remettre, filtre à une et deux personnes, années, correction en plein écran, noms retenus, âge,
  réunion, oubli annulé ; modèle impossible à télécharger, « Arrêter » pendant son téléchargement. **Pas automatique** : les
  vrais modèles sur de vrais visages (aucune photo de personne dans le dépôt) ; à refaire à la main avec `tools/visages`.

## 7. Conventions

Les mêmes que Rank It All : messages de commit et commentaires en français, sobres ; textes de l'interface jamais en
dur (dictionnaires, 6 langues) ; un mot plutôt qu'une icône seule ; vérifier les écrans aux formats téléphone et PC ;
docs (README, ARCHITECTURE, ROADMAP) et tests livrés avec chaque changement ; push sur `main` une fois vérifié.
Chaque nouvelle version de l'appli PC : l'exe construit aussi en local dans `release/` (`npm run dist`, demandé par
l'utilisateur le 23/11), vérifié par `npm run e2e:exe` ; les anciens exe y restent.

## 8. Photos par personne (0.14, 15/12/2026)

Demandé par l'utilisateur : « trier et regarder mes photos en fonction de qui est dessus », avec une identification à la main
(les visages les plus fréquents d'abord, un nom ou « ignorer »), un filtre par une ou plusieurs personnes **ensemble**, un
rangement par années, et la gestion des enfants qui grandissent. Appli PC et site ; pas encore Android (ROADMAP).

### 8.1 L'analyse (`faceScan.ts`)

```
lecture (2 fichiers à la fois) → YuNet + redressement (un worker par cœur) → AuraFace (carte graphique) → base
```

- **À part** de celle des doublons : qui ne veut que ses photos par personne n'attend pas les doublons, et inversement.
  L'inconvénient : les photos sont lues une seconde fois si on utilise les deux.
- **YuNet** voit la photo entière réduite à 640 px ; chaque visage est ensuite **redécoupé dans la photo d'origine**, redressé
  (yeux, nez et bouche à une place fixe, 112 px) et passé dans **AuraFace** : 512 nombres.
- La recherche n'attend pas le modèle (téléchargement compris) : jusqu'à 400 photos patientent (`WAITING`).
- **Nom d'une photo** (`photoStamp`) : nom du fichier, taille et date de modification, **sans ses dossiers**. Une photo rangée
  ailleurs garde donc ses noms ; la même photo dans deux dossiers n'apparaît qu'une fois (dossier le plus haut). La taille et la
  date seules ne suffisaient pas : deux copies écrites à la même milliseconde étaient confondues dans les tests, et une archive
  décompressée peut donner la même date à toutes ses photos.
- **Nom d'un visage** : `<photo>#<rang>`. Changer la détection change les rangs : les réponses de l'utilisateur seraient perdues.
  Toute nouvelle version (`FACE_VERSION`) devra les reporter (par la place du visage dans la photo).
- Date pour le rangement : EXIF, sinon date du nom (§ 3), sinon **jour** lu dans le nom (`nameDay`, WhatsApp compris).

### 8.2 Modèles : pourquoi ceux-là

Les modèles les plus connus (InsightFace, `buffalo_l`) sont réservés à la recherche : exclus pour une appli publiée. Deux
candidats libres, essayés sur `photos test` (1 493 photos, 763 visages, 2021 à 2024) :

| | AuraFace (retenu) | SFace |
|---|---|---|
| Licence, taille | Apache 2.0, 261 Mo | Apache 2.0, 39 Mo |
| Groupes | une seule personne par groupe dans les grands groupes regardés, lunettes et casquette comprises | mélange les gens dès qu'il y a des lunettes ou un profil |
| Temps par visage (DirectML) | 17 ms | 3,5 ms |

### 8.3 Qui est qui (`people.ts`)

1. **Confirmés** : nommés par l'utilisateur.
2. **Reconnus** seuls : ressemblance ≥ `AUTO_MIN` (0,40) et au moins `AUTO_MARGIN` (0,08) de plus que la deuxième personne ; une
   personne au plus une fois par photo. Seuls les visages **confirmés** servent à attribuer : une erreur n'en entraîne pas d'autres.
3. **Inconnus** : regroupés (ressemblance moyenne ≥ `GROUP_MIN`, 0,27 ; jamais deux visages d'une même photo). À partir de
   `ASK_MIN` (0,24) avec une personne connue : « C'est Lou ? ». Là, les visages reconnus seuls comptent aussi.

**Enfants** : une personne a un portrait **par année** (`portraits`), et l'écart d'années coûte (`AGE_COST`, 0,015 par an, 4 ans au
plus). De proche en proche, 2 ans mène à 3 ans ; deux frères et sœurs semblables au même âge sont départagés par la date.
Année de naissance facultative : jamais reconnu avant. Études sur le sujet : la ressemblance d'un enfant avec lui-même baisse
déjà en six mois. D'où le choix de demander plutôt que de deviner. **Pas encore mesuré sur de vraies photos** : `photos test` n'a
qu'un enfant, sur une seule année (30 photos, bien regroupées).

**« Ignorer »** crée une personne sans nom : ses autres visages sont ignorés aussi ; « Remettre » l'efface.

**Mesuré** (`tools/visages/calibrer.mjs`) : 12 visages nommés pour chacune des 3 personnes fréquentes → 340 des 362 autres
visages retrouvés, aucun attribué à une autre des trois (dossier de Corse en double compris). Regrouper 20 000 visages prend 39 s (données inventées) : c'est fait une fois par
ouverture, dans un worker, et les réponses ne font qu'enlever des visages (`Grouper`) ; la liste ne bouge donc pas pendant
qu'on répond.

### 8.4 Base et réponses

- `faces` (une ligne par photo : date, taille, visages et leurs vecteurs, 2 Ko chacun), `avatars` (vignettes), `people` (nom, année de
  naissance, ou ignoré), `faceTags` (réponse par visage : `person`, `not`).
- Une réponse (`answers.ts`) rend un nouvel état ; seule la différence est écrite (`changes`), et « Annuler » remet l'ancien. Le message
  « Enregistré » attend que l'écriture soit faite. Redonner un nom existant (accents et majuscules ignorés) complète la personne.

### 8.5 Vitesse (PC de l'utilisateur)

1 493 photos en **2 min 13** la première fois, téléchargement du modèle compris (environ 90 ms par photo) ; **1 s** ensuite. Sans carte graphique utilisable (processeur, mesuré sur 69 photos) : environ 1 s par visage.
