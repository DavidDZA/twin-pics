# Appli Android — mise en route

Le téléphone de l'utilisateur est professionnel (pas d'APK hors magasin) : les essais passent par le **test interne** de la
Play Console, comme Rank It All. Le test interne n'est pas soumis à l'examen complet de Google ; l'appli arrive en quelques
minutes sur les comptes choisis.

## État au 21/12/2026 (version 0.15.1)

Appli gardée pour l'utilisateur, en test interne : pas de publication sur le Store. Depuis la 0.15, elle met elle-même son
interface à jour depuis le site (§ 3). Les photos par personne (0.14) n'y sont pas encore proposées.

| Étape | État |
|---|---|
| Code, 6 langues, tests, docs, règles de confidentialité | fait |
| Compilation et essai sur téléphone simulé (GitHub Actions) | vert |
| Secrets de signature dans le dépôt `twin-pics` | fait (02/12) ; le mot de passe est celui de `mot-de-passe.txt`, à côté de la clé |
| Appli dans la Play Console, test interne | fait (02/12, 0.12.1 publiée) ; chaque version suivante : nouvel AAB à importer (§ 3) |
| Premier essai sur un vrai téléphone, mesures | **en cours** (§ 2) ; 0.12.1 essayée le 02/12 : gel après « Arrêter » (corrigé en 0.12.2), nombre de photos inchangé en décochant un dossier (à éclaircir, ROADMAP « Reprendre ici ») |
| 0.12.2 essayée le 02/12 (analyse bloquée à 65 photos, photos trop petites dans le tri, nombres pas à jour après une suppression : corrigés en 0.12.3) | fait |
| 0.12.3 essayée le 02/12 (grille de deux photos côte à côte en portrait, total de la reconnaissance qui grandit, « Analyser » sous les dossiers : corrigés en 0.12.4 ; reconnaissance très lente : expliquée, ARCHITECTURE § 3.6) | fait |
| 0.13 : moteur natif des modèles (ONNX Runtime pour Android, plusieurs cœurs ; ARCHITECTURE § 3.7), essayé sur le téléphone simulé | fait (03/12) |
| 0.13.0 essayée sur le téléphone : reconnaissance « toujours lente » (pas encore de chiffres) | constaté (03/12) |
| 0.13.1 : un seul groupe de cœurs pour les deux modèles, choisi d'après la vitesse des cœurs ; nombre de cœurs dans les résultats ; option plus collée à la liste des dossiers | fait (03/12) |
| 0.13.1 essayée : 6 cœurs, DINOv2 609 ms et MobileCLIP 453 ms par photo, 69 photos en 35 s ; 18 000 photos sur le téléphone, environ 2 h 30 la première fois | mesuré (03/12) |
| 0.13.2 : analyse en arrière-plan (écran éteint, autre appli ; notification) ; le téléphone essaie plusieurs façons de calculer les modèles et garde la plus rapide (ARCHITECTURE § 2.3 et § 3.7) | fait (03/12) |
| 0.13.2 essayée : DINOv2 438 ms et MobileCLIP 449 ms par photo ; premier départ confus (barre figée à « 199 Mo / 199 Mo » pendant les essais ; après « Arrêter », téléchargement repris de zéro ou « Préparation du modèle » sans fin) | mesuré (03/12) |
| 0.13.3 : étape « Essais de vitesse du téléphone : n / 9 », téléchargement et essais repris où ils en étaient, essai bloquant écarté (ARCHITECTURE § 3.7) | fait (03/12) |
| 0.15 : l'interface se met à jour depuis le site, données gardées (ARCHITECTURE § 2.4), essayé sur le téléphone simulé | fait (21/12) |
| Importer cet AAB (0.15 ou plus récent) par-dessus l'appli, sans la désinstaller | **à faire** par l'utilisateur (§ 3) |
| Analyse de toute la galerie écran éteint | **à faire** par l'utilisateur |
| Fiche du Store, test fermé (14 jours), production | pas prévu (usage personnel) |

**Vérifié sur le téléphone simulé** (Android 15, WebView 124) : autorisation, liste de la galerie, analyse, photos d'origine
affichées, paysage, corbeille d'Android refusée puis acceptée, annulation, bouton Retour jusqu'à l'arrière-plan ; depuis la
0.13, les deux modèles sur le **moteur natif** (téléchargés par l'appli, page de texte reconnue « Document », rafale
proposée). Vitesse : § 4.

**Pas vérifié** : vitesse sur un vrai téléphone, mémoire sur une grande galerie, carte graphique (pas utilisable sur le
téléphone simulé), « photos choisies » d'Android 14 et Android 11 à 13 (testés seulement avec une fausse
galerie, ou pas du tout), carte SD, bascule clair / sombre, page rouverte par manque de mémoire.

## 1. Par l'utilisateur, une seule fois

1. **Clé de signature** : la même clé de dépôt que Rank It All convient (`upload-key.p12`, alias `upload`). Sur GitHub,
   dépôt `twin-pics` → *Settings → Secrets and variables → Actions → New repository secret*, deux secrets identiques à
   ceux de Rank It All :
   - `ANDROID_KEYSTORE_BASE64` : la clé en base64. Dans PowerShell, à côté du fichier :
     `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\upload-key.p12")) | Set-Clipboard`, puis coller ;
   - `ANDROID_KEYSTORE_PASSWORD` : son mot de passe.
2. **Play Console** → *Créer une application* : nom **Twin Pics**, langue par défaut anglais (en-US), application,
   gratuite. Le nom du paquet est `io.github.daviddza.twinpics` (fixé par le premier envoi).
3. Sur GitHub : *Actions → Appli Android → Run workflow* (branche `main`). À la fin, télécharger l'artefact
   **twin-pics-android** (il contient `twin-pics.aab`).
4. **Play Console** → *Tester et publier → Tests → Tests internes* : créer une version, importer `twin-pics.aab` ;
   onglet *Testeurs* : une liste avec l'adresse Google du téléphone ; copier le lien d'inscription et l'ouvrir sur le
   téléphone.
5. Ce que la Play Console peut demander au passage :
   - **Règles de confidentialité** : `https://daviddza.github.io/twin-pics/confidentialite.html` ;
   - **Autorisations photos et vidéos** (`READ_MEDIA_IMAGES`) : fonction principale de l'appli (gestion de la galerie :
     trouver et supprimer les doublons), accès fréquent à toutes les photos ;
   - **Sécurité des données** : aucune donnée collectée ni partagée ; **annonces** : non ; **identifiant publicitaire** : non.

## 2. Le premier essai : ce qu'on cherche à savoir

Noter, dans la barre du haut des résultats (« Analyse faite en… », « calculées par la carte graphique / le processeur »,
et depuis la 0.12.4 « n s par photo » après chaque modèle) :

1. une analyse **sans** les deux cases (doublons et règles simples) : nombre de photos, durée, l'appli tient-elle ?
2. puis avec « Chercher aussi les photos similaires », d'abord sur **un seul dossier** de quelques centaines de photos :
   durée, carte graphique ou processeur ;
3. puis avec les documents et mèmes, pareil ;
4. supprimer quelques photos, les revoir dans la corbeille de la galerie, les remettre.

Ces chiffres diront s'il faut un moteur natif pour les modèles (ROADMAP § 5).

## 3. Chaque nouvelle version

**Depuis la 0.15, rien à faire** : l'appli télécharge l'interface publiée sur le site à chaque push sur `main`
(ARCHITECTURE § 2.4). La version affichée en bas de page dit laquelle est ouverte.

**Un nouvel AAB seulement si le code natif change** (`android/`, `capacitor.config.json`, version de Capacitor) : l'importer
dans *Tests internes → Créer une version*. Le téléphone inscrit se met à jour par le Play Store, sans nouveau lien. **Ne
jamais désinstaller l'appli** : la désinstallation efface l'analyse, le tri et les stats. Si la page a besoin d'une fonction
Java nouvelle, augmenter `androidShell` dans `package.json`. La version est celle de `package.json` (0.13.3 → code 1303) :
elle doit augmenter à chaque envoi dans la Play Console.

**Depuis la 0.13.2 : déclaration des services de premier plan.** L'analyse en arrière-plan utilise un service au premier
plan (`AnalysisService`, permissions `FOREGROUND_SERVICE_DATA_SYNC` et `FOREGROUND_SERVICE_MEDIA_PROCESSING`). Pour une
appli qui vise Android 14 ou plus, la Play Console demande de déclarer chaque type utilisé : *Surveiller et améliorer →
Contenu de l'appli → Autorisations des services de premier plan*. À cocher : « Traitement multimédia » et
« Synchronisation des données » (traitement local), avec une description, par exemple : « L'utilisateur lance l'analyse
de sa galerie (recherche de photos en double, jusqu'à plusieurs heures la première fois). Elle continue écran éteint ;
une notification montre la progression ; elle s'arrête à la fin ou quand l'utilisateur l'arrête. Aucune donnée ne quitte
le téléphone. » La Play Console peut demander un **lien vers une vidéo** qui montre la fonction : un enregistrement
d'écran du téléphone (analyse lancée, notification, écran éteint), publié en « non répertorié » sur YouTube, suffit.
Sans cette déclaration, la Play Console peut refuser la publication, même en test interne. Sources :
support.google.com/googleplay/android-developer/answer/13392821, developer.android.com/develop/background-work/services/fgs/declare.
`.github/workflows/android.yml` compile, essaie l'appli sur un téléphone simulé et, sur `main`, signe `twin-pics.aab`.
Les étapes et les erreurs, signature comprise (taille de la clé décodée, longueur du mot de passe, message de
jarsigner), se lisent sans connexion par l'API de GitHub (annotations du workflow) ; l'APK d'essai, les
captures et l'AAB sont dans ses artefacts (connexion requise).

## 4. À savoir

- Google Play exige l'**API 36** pour les nouvelles applis depuis le 31/08/2026 : c'est la version visée
  (`android/variables.gradle`). Source : developer.android.com/google/play/requirements/target-sdk.
- **WebGPU dans la WebView** : annoncé à partir de la version 146 ; `shader-f16`, dont l'appli a besoin, n'est confirmé nulle
  part pour la WebView. Seul un vrai téléphone le dira. Source : annonce « WebGPU Compatibility mode » de blink-dev.
- **Pas de calcul sur plusieurs cœurs dans la WebView** : ONNX Runtime Web n'en fait que dans une page isolée
  (`crossOriginIsolated`, en-têtes COOP et COEP), que Chrome sur Android permet et la WebView non (blink-dev, 2020 ; rien de
  plus récent trouvé). Chaque modèle calcule donc sur un seul cœur : c'est la cause de la lenteur de la reconnaissance
  (ARCHITECTURE § 3.6). **Essai de la 0.12.4** : `MainActivity` pose quand même ces en-têtes (`isolate`) ; le téléphone
  simulé dit dans l'annotation « WebView » si la page est isolée (« isolée true / false »). Si oui, ONNX Runtime prend
  plusieurs cœurs tout seul (et un seul worker par modèle suffit, `modelWorkers`). **Résultat du 02/12/2026** (WebView 124,
  4 cœurs, 4 Go) : « isolée false ; SharedArrayBuffer false » — la WebView ignore bien ces en-têtes. Gardés (sans effet,
  sans risque) au cas où une WebView plus récente les suivrait. Même essai : DINOv2 `q8` à **929 ms par photo** sur le
  processeur du téléphone simulé (un PC de GitHub, pas un vrai téléphone).
- **Moteur natif** (0.13, ARCHITECTURE § 3.7) : la réponse à ce qui précède. ONNX Runtime pour Android
  (`onnxruntime-android` 1.32.0, Maven Central) dans `ModelsPlugin.java` ; ajoute environ 10 Mo à l'appli téléchargée
  (le Play Store ne livre que la version du processeur du téléphone). Les modèles sont téléchargés par Java dans
  `files/models/` (24 et 86 Mo, une fois ; perdus si l'appli est désinstallée). Essais Java : `ModelsTest`
  (`./gradlew testDebugUnitTest`, lancé par le workflow). **Mesuré sur le téléphone simulé** (03/12, mêmes photos) :
  natif 1,1 s (DINOv2) et 0,7 s (MobileCLIP) par photo, page 1,7 s et 2,4 s ; rafale à 86 % des deux côtés. Le workflow
  refait cette comparaison à chaque fois (annotations « Modèles » et « Page (comparaison) »).
- **Analyse en arrière-plan** (0.13.2, ARCHITECTURE § 2.3) : service au premier plan le temps d'une analyse, verrou
  partiel (processeur éveillé, écran éteint possible), notification de progression, « Analyse terminée » si l'appli
  n'est pas à l'écran. Android 15 limite ces services à 6 h par jour. Essayé sur le téléphone simulé à chaque compilation :
  1 500 photos, appli quittée, écran éteint, veille profonde forcée (annotation « Arrière-plan »).
- **Le téléphone choisit sa façon de calculer** (0.13.2, ARCHITECTURE § 3.7) : à la première analyse, DINOv2 `q8` et
  `fp32` (88 Mo de plus, une fois ; effacé s'il n'est pas choisi) et MobileCLIP, chacun avec le processeur seul, XNNPACK
  et NNAPI (puce d'IA) ; le plus rapide qui donne le même vecteur est gardé. Ce que le téléphone simulé a essayé : annotations
  « Essais dino » et « Essais clip ». Compter une à quelques minutes de plus pour cette première préparation, affichée
  « Essais de vitesse du téléphone : n / 9 » depuis la 0.13.3. Un « Arrêter » au milieu ne perd rien : téléchargement
  et essais reprennent où ils en étaient ; un essai de plus de 60 s, ou pendant lequel l'appli s'est arrêtée, est
  écarté (ARCHITECTURE § 3.7). Pour refaire les essais sur le téléphone : effacer les données de l'appli.
- **Corbeille** : lots de 1 000 par prudence ; la limite exacte d'Android n'a pas été retrouvée dans la documentation.
- `npx cap sync android` ne touche pas au code natif ; `android/app/src/main/assets/` et `capacitor-cordova-android-plugins/`
  sont regénérés (hors du dépôt).
