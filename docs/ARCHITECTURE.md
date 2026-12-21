# Architecture — comment marche Twin Pics

> **À lire en premier par toute nouvelle session de travail.** État au 21/12/2026 (version 0.16.0). Ce qui reste à faire :
> [ROADMAP.md](ROADMAP.md) ; les versions passées et pourquoi : [HISTORIQUE.md](HISTORIQUE.md) ; origine du projet :
> `DavidDZA\IDEES-APPLIS.md`, idée 1.

Les paragraphes gardent leur numéro, cité dans le code et les autres documents :

| § | Sujet | Où |
|---|---|---|
| 1 | L'appli, ses écrans, plusieurs dossiers à la fois | ici |
| 2 | Technique, rangement du code, appli PC, habillage, appli Android et ses mises à jour | ici |
| 3 | L'analyse : empreintes, modèles, groupes, base, vitesse, moteur natif | [ANALYSE.md](ANALYSE.md) |
| 4 | Tri, suppression, photos inutiles, groupes mis de côté, zoom, stats, photos déjà écartées | [MENAGE.md](MENAGE.md) |
| 5 | Traduction | ici |
| 6 | Tests | [TESTS.md](TESTS.md) |
| 7 | Conventions | ici |
| 8 | Photos par personne | [PERSONNES.md](PERSONNES.md) |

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
- **Résultats** (`Results`), **une seule page** (0.7). Une barre en haut : **« Doublons | Photos inutiles »**, et **« Déjà écartées ? »** s'il y a un dossier « Déjà trié » ou une photo
  supprimée revenue (MENAGE § 4.7) (nombre de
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
  **Rien n'est partagé entre elles** : choix (`marks`, `junkMarks`, `backMarks`), groupes mis de côté, suppression. Une photo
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
| Front | Vite, React 19, TypeScript ; CSS à côté de ce qu'il habille : `ui/styles.css` (base, clair / sombre), `ui/theme.css` (habillage, § 2.2), `ui/phone.css` (téléphone), `cleanup/*.css`, `people/people.css` |
| Appli PC | **Electron** 45 (`electron/`, construit par esbuild), exe portable par **electron-builder** (`npm run dist`, workflow `release.yml`) : § 2.1 |
| Base locale | IndexedDB via **Dexie** (`src/core/db.ts`), base `twin-pics` : `photos`, `thumbs`, `labels`, `meta`, `marks`, `junkMarks`, `backMarks`, `discarded` (photos supprimées, sans l'image), et pour les personnes `faces`, `avatars`, `people`, `faceTags` |
| Lecture des dossiers | Appli PC : le processus principal liste les dossiers (`electron/list.ts`), la page lit chaque photo par `app://twin-pics/_photo/…`. Site : **File System Access API** (`showDirectoryPicker`, Chrome / Edge), sinon champ `webkitdirectory` (`files.ts`) |
| Analyse | fichiers lus par la page (2 à la fois), analysés dans des workers (`analyze.worker.ts`), un par cœur moins un (6 au plus) ; EXIF par **exifr** |
| Photos similaires | **Transformers.js** + ONNX Runtime Web, modèle `onnx-community/dinov2-small` : carte graphique (WebGPU, `fp16`, 44 Mo), sinon processeur (WebAssembly, `q8`, 24 Mo) ; appli Android : **ONNX Runtime pour Android** (moteur natif, plusieurs cœurs, § 3.7) |
| Photos inutiles | règles sur des mesures de qualité (`quality.ts`) ; modèle **MobileCLIP-S1** (`Xenova/mobileclip_s1`, partie image) : carte graphique (`fp16`, 43 Mo), sinon processeur (`fp32`, 86 Mo) ; phrases livrées avec l'appli (`junkPrompts.json`), § 4.3 |
| Visages | **ONNX Runtime Web** : **YuNet** (processeur, 0,2 Mo, livré) et **AuraFace** (carte graphique, sinon processeur ; 261 Mo, téléchargé), § 8 |
| Hébergement | Site : **GitHub Pages** (`https://daviddza.github.io/twin-pics/`), déployé à chaque push sur `main`. Appli PC : *Releases* GitHub, une par version de `package.json` |
| Tests | **Vitest** (`tests/`, Node : empreintes, regroupement, tri, liste et suppression de l'appli PC sur un vrai dossier temporaire, traductions) ; **Playwright** (`e2e/` : le site, Chrome installé, téléphone et PC ; `e2e-pc/` : la vraie appli Electron ou l'exe) |

### Rangement du code

```
electron/          appli PC (processus principal, Node) : main.ts (fenêtre, protocole app://, échanges), preload.ts,
                   list.ts (liste des dossiers), remove.ts (Corbeille, « À supprimer », annulation), paths.ts
android/           appli Android : GalleryPlugin + Gallery (galerie, corbeille), ModelsPlugin + Models (moteur natif, § 3.7),
                   AnalysisService (arrière-plan, § 2.3), WebUpdatePlugin + WebVersions (mises à jour, § 2.4), MainActivity
src/
  App.tsx          l'écran affiché, et ce qui l'entoure
  platform/        ce qui change d'une plateforme à l'autre, et rien d'autre : web.ts (site), pc.ts, phone.ts ; index.ts choisit
                   bridge.ts : ce que donnent Electron et Android ; listing.ts, folders.ts, albums.ts, removal.ts, filetypes.ts
  core/            commun : db.ts (base), settings.ts (réglages), stats, messages (notify), bouton Retour, zoom, chemins affichés
  start/           page de départ (dossiers ou galerie, mise à jour) et progression ; useAnalysis.ts : le passage d'un écran à l'autre
  analysis/        lire et mesurer les photos : scan.ts (de bout en bout), models.ts (chargement), workers, pairs.ts (ressemblances)
  cleanup/         le ménage : groupes, photos inutiles, tri, suppression ; Results.tsx assemble useParams, useChoices,
                   useGroups et useRemoval
  people/          photos par personne (§ 8) : analyse des visages, qui est qui (recognize.ts), écrans
  ui/              briques partagées : visionneuse, miniatures, messages, pied de page, stats ; styles communs
  i18n/            un dictionnaire par langue (fr.ts en référence)
tests/  e2e/  e2e-pc/  e2e-android/   Vitest, puis Playwright : site, appli PC, téléphone simulé (§ 6)
scripts/           construction (exe, phone.json, icônes) ; tools/ : bancs de mesure et calibrages
```

Règles :

- **Dépendances dans un seul sens** (`tests/structure.test.ts`) : `core`, `platform` et `analysis` ne connaissent ni le ménage,
  ni les personnes ; `cleanup` et `people` se servent d'eux et ne se connaissent pas. Les calculs sont dans des modules sans
  interface, testés sous Node.
- **Jamais de « si Android » dispersé** : ce qui dépend de la plateforme passe par `folderSource`, `phone` ou `remover`
  (`platform/index.ts`). Restent dans les écrans quelques textes propres au téléphone.
- **Ne jamais perdre les données déjà enregistrées** : base (`core/db.ts`), noms des réglages (`core/settings.ts`), façon de
  nommer photos, groupes, visages et vecteurs. `tests/compat.test.ts` les fige ; un changement demande une reprise des
  anciennes données (`db.version(n).upgrade`).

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

## 5. Traduction

6 langues, ton familier. Langue de l'appareil si elle est traduite, sinon l'anglais ; choix en bas de page
(`app-lang`, localStorage), qui recharge la page. Dictionnaires `src/i18n/*.ts` typés sur `fr.ts` : la compilation
échoue s'il manque un texte. `tests/i18n.test.ts` : mêmes clés, aucun texte vide, aucun texte resté en français (sauf
les mots qui s'écrivent pareil, listés dans le test), pas d'espace avant « : ! ? ; » hors du français. Tailles et
durées par `Intl` (`bytes`, `duration`).

## 7. Conventions

Les mêmes que Rank It All : messages de commit et commentaires en français, sobres ; textes de l'interface jamais en
dur (dictionnaires, 6 langues) ; un mot plutôt qu'une icône seule ; vérifier les écrans aux formats téléphone et PC ;
docs (README, ARCHITECTURE, ROADMAP) et tests livrés avec chaque changement ; push sur `main` une fois vérifié.
Chaque nouvelle version de l'appli PC : l'exe construit aussi en local dans `release/` (`npm run dist`, demandé par
l'utilisateur le 23/11), vérifié par `npm run e2e:exe` ; les anciens exe y restent.
