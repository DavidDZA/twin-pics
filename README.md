# Twin Pics

Retrouver les photos en double et garder la meilleure ; retrouver ses photos selon **qui est dessus**. Tout se passe **sur l'appareil** : aucune photo n'est
envoyée sur un serveur. Gratuit, sans publicité, open source. En 6 langues (français, anglais, espagnol, allemand,
italien, portugais du Brésil), selon l'appareil ou au choix.

**État : appli PC** (version 0.16.1, 21/12/2026) : une appli Windows avec d'un côté le ménage, les **doublons**, les
**photos inutiles** (floues, ratées, captures d'écran, documents…) et les photos **déjà écartées** qui reviennent (nouveau), d'un ou plusieurs dossiers, et de l'autre les **photos par
personne**. Le ménage fait trier (garder une photo,
plusieurs ou aucune) et supprime ce qui doit l'être, après un récapitulatif. Le site web reste là pour essayer (il
trouve et trie, il ne supprime pas). L'**appli Android** est à usage personnel (test interne, pas sur le Play Store) : la galerie du téléphone,
les doublons et les photos inutiles, suppression dans la corbeille du téléphone (pas encore les photos par personne). Pas de version Mac ni iPhone.

## Ce qu'il trouve

| Niveau | Exemple | Comment |
|---|---|---|
| **Copies exactes** | le même fichier deux fois, copie WhatsApp identique | empreinte SHA-256 (seulement pour les fichiers de même taille) |
| **Quasi identiques** | même photo redimensionnée, recompressée, un peu retouchée | empreinte perceptuelle dHash (64 bits), cherchée partout |
| **Similaires** | rafale, même scène prise plusieurs fois | modèle DINOv2-small exécuté dans le navigateur (sur la carte graphique si possible), seulement entre photos prises à quelques minutes d'écart (date EXIF, sinon celle du nom du fichier) ; les rafales presque identiques, sans modèle |

**Photos inutiles** (l'autre fonction) : floues, trop sombres, trop claires, presque vides (prises dans la poche),
captures d'écran (règles simples, sans modèle) ; documents, tickets et factures, mèmes et dessins, photos prises par
erreur (modèle MobileCLIP, option). Chaque photo dit pourquoi ; celles qui se ressemblent sont **regroupées, quelle que
soit leur date**. Les deux fonctions ne se mélangent pas : chacune a sa page, ses réglages et ses choix.

Pour chaque groupe de doublons, une **suggestion** : l'originale (pas la copie WhatsApp), la plus grande, ou la plus nette. Des
curseurs règlent les seuils en direct. Un groupe marqué « Pas des doublons » (ou « Pas inutiles ») n'est plus
proposé ; il reste dans « Groupes mis de côté », d'où on peut le remettre.

**Déjà écartées ?** (0.16, appli PC et site) : on a trié un dossier, et une sauvegarde du téléphone ramène les photos qu'on avait
supprimées. Elles n'ont plus de double : les doublons ne les voient pas. Sur la page de départ, cocher **« Déjà trié »** sur le
dossier trié (sauf ses sous-dossiers qui commencent par « ! », réglable) ; une troisième page montre, **sortie par sortie**, les
photos des autres dossiers prises ces jours-là et absentes du dossier trié, avec celles déjà gardées à côté. Rien n'est à supprimer
d'avance : on en écarte une, toutes, ou aucune (grille ou swipe). Les photos supprimées sont retenues par leur nom, leur taille,
leur date et leurs empreintes (jamais l'image) : si elles reviennent encore, elles sont signalées « Déjà supprimées avec Twin Pics ».

## Photos par personne

Bouton **« Voir par personne »** de la page de départ (appli PC et site), à part du ménage :

1. **Analyse** : les visages de toutes les photos (la première fois, un modèle de 261 Mo à télécharger ; environ 1 min 30 pour
   1 000 photos avec une carte graphique). Les fois suivantes, seulement les nouvelles photos, même après avoir rangé les
   anciennes dans d'autres dossiers.
2. **« Qui est-ce ? »** : les visages inconnus, déjà regroupés, **les plus fréquents d'abord**. On donne un nom, ou « Ignorer ».
   Un clic sur un visage montre sa photo en grand, **le visage entouré** (flèches : les autres visages de la carte), avec « Ce n'est
   pas la même personne ». « Voir les n visages » permet de retirer ceux qui se sont glissés là par erreur. Après quelques noms, l'appli reconnaît seule
   les visages évidents et demande « C'est Lou ? » pour les autres (lunettes, profil, autre âge).
3. **« Photos »** : un dossier par année, puis les photos mois par mois. On choisit **une ou plusieurs personnes** : seules
   les photos où elles sont toutes ensemble s'affichent. En plein écran, les visages reconnus sont sous la photo ; un clic
   dessus corrige (« Ce n'est pas Lou », ou un autre nom).

**Enfants** : leur visage change, ils reviennent donc plusieurs fois dans « Qui est-ce ? », à des âges différents ; on redonne
le même nom (ou « Oui »). L'appli compare surtout avec les photos de la même époque. Avec l'année de naissance (« Modifier
Lou… »), l'âge s'affiche sur chaque année.

## Utilisation

1. **Appli PC** : télécharger `Twin.Pics.0.16.1.exe` dans les
   [*Releases*](https://github.com/DavidDZA/twin-pics/releases/latest). Rien à installer : la première ouverture se
   décompresse (une barre, 10 à 35 s), les suivantes sont immédiates (l'appli reste dans
   `%LOCALAPPDATA%\Twin Pics Portable`). Windows peut afficher « Windows a protégé votre ordinateur » (appli non
   signée) : *Informations complémentaires → Exécuter quand même*. Sur le PC de développement, chaque version est aussi
   construite dans le dossier `release/` du projet (hors du dépôt).
   Pour essayer sans rien installer : le [site](https://daviddza.github.io/twin-pics/), dans Chrome ou Edge.
2. « Choisir un dossier de photos » (sous-dossiers compris), « Ajouter un dossier » pour en analyser **plusieurs à la
   fois** (deux disques, le PC et une clé…), puis « Analyser ». La liste est retenue ; un dossier débranché y reste,
   signalé. Les doublons d'un dossier à l'autre sont trouvés ; entre deux copies, celle du **dossier le plus haut**
   est proposée (poignée ⠿ pour ranger la liste). La première analyse lit toutes les photos ; les suivantes ne relisent que les nouvelles. Les photos HEIC (iPhone) et les vidéos ne
   sont pas encore analysées. Sur un disque dur, la vitesse du disque fixe la durée (environ 15 min pour 56 Go).
   Ensuite, en haut : **Doublons | Photos inutiles** (un clic passe de l'une à l'autre ; **Déjà écartées ?** en plus, s'il y a un dossier « Déjà trié »), « Relancer », « Dossiers… » (la
   liste) et « Effacer tous mes choix… ».
3. **Toutes les copies exactes en un bouton** (page des doublons) : on garde l'originale de chaque photo, après le
   récapitulatif habituel (qui compte ce qui part de chaque dossier). Les groupes déjà triés à la main ne sont pas touchés.
4. **Trier les doublons**, groupe par groupe. Par défaut on ne garde que la suggestion ; on peut en garder plusieurs,
   ou aucune. Deux façons, au choix (bouton « Affichage ») :
   - **Grille** (PC) : tout le groupe à l'écran (deux photos : l'une sous l'autre si l'écran est en hauteur, côte à côte sinon) ; un clic sur une photo la garde ou la supprime (touches 1 à 9,
     Entrée pour valider) ; « Garder la suggestion », « Tout garder », « Tout supprimer », « Passer » ;
   - **Duels** (téléphone) : deux photos à la fois, on touche celle qu'on préfère, la gagnante affronte la suivante ;
     à la fin, le résumé du groupe permet d'en garder d'autres avant de valider. Un groupe de deux photos va
     directement au résumé. En paysage, les deux photos sont côte à côte.
   Pour les photos inutiles, **Grille** (tout le groupe, à jeter par défaut) ou **Swipe** : une photo à la fois, glissée
   à gauche « Je jette » ou à droite « Je garde » (ou les deux boutons, ou les flèches du clavier) ; après la dernière,
   retour à la liste.
   Chaque photo a un bouton **« Plein écran »** ; en plein écran, les flèches à gauche et à droite (ou le clavier, ou
   glisser le doigt) passent aux autres photos du groupe. **Zoom** : molette, double clic, touches + − 0, ou deux
   doigts ; il est gardé en passant d'une photo à l'autre, pour comparer un détail.
   Le tri est retenu, même si on ferme l'appli. Les photos gardées ensemble (deux ou plus ; une seule
   pour les photos inutiles) sont **mises de côté toutes seules** et ne sont plus proposées. « Effacer mes choix des
   doublons… » (ou « des photos inutiles… ») remet une page à trier, « Effacer tous mes choix… » les deux ; aucune photo
   n'est touchée.
5. **Supprimer n photos** : une fenêtre récapitule, groupe par groupe, ce qui est gardé et supprimé (et prévient si un
   groupe n'en garde aucune). Les photos vont, au choix, dans la **Corbeille de Windows** ou dans un **dossier « À
   supprimer »** (un dans chaque dossier analysé, ou un seul au choix ; rangées avec leurs sous-dossiers, annulable juste après). Sur un disque sans Corbeille (clé USB),
   l'appli ne touche à rien et le dit.
6. **Stats et badges** (en haut) : photos analysées, triées, supprimées, place libérée, et cinquante badges.

### Sur Android

Android 11 ou plus. « Autoriser l'accès à mes photos », « Analyser n photos » (en haut), et au besoin choisir les
dossiers de la galerie juste en dessous (tous au départ). La reconnaissance (photos similaires, documents) tourne sur le
**moteur natif** du téléphone, sur plusieurs cœurs (ONNX Runtime pour Android, depuis la 0.13 ; docs/ARCHITECTURE.md § 3.7) ;
à la première analyse, le téléphone essaie plusieurs façons de calculer (processeur, XNNPACK, puce d'IA) et garde la plus
rapide (0.13.2 ; une à quelques minutes, une seule fois, affiché « Essais de vitesse du téléphone » depuis la 0.13.3) ;
les résultats disent le temps par photo. Un téléchargement des modèles coupé (« Arrêter », réseau) reprend où il s'était
arrêté (0.13.3).
Le tri se fait en duels et en swipe (la grille reste possible), en portrait ou en paysage, avec le plus de place
possible pour les photos (les actions rares sous « Plus d'actions »). Les photos supprimées vont dans la
**corbeille du téléphone** (30 jours), après la confirmation d'Android. L'analyse continue écran éteint ou dans une autre
appli (service au premier plan et sa notification, depuis la 0.13.2). Comme sur PC,
les photos similaires et les documents sont cochés au premier lancement (un modèle à télécharger), décochables.

**Mises à jour** (depuis la 0.15) : l'appli télécharge toute seule la nouvelle version du site et l'annonce sur la page de départ
(« Mettre à jour ») ; l'analyse, le tri et les stats restent. La version ouverte est écrite en bas de page. Mise en route :
[docs/ANDROID.md](docs/ANDROID.md).

## Développement

```sh
npm install
npm run dev      # le site, http://localhost:5173
npm run dev:pc   # l'appli PC (Electron), interface rechargée à chaud
npm run build    # le site (dist/) et le processus principal de l'appli PC (dist-electron/)
npm run pc       # construire puis lancer l'appli PC
npm run dist     # exe portable → release/Twin Pics <version>.exe
npm test         # tests automatiques (Vitest), aussi lancés avant chaque déploiement
npm run e2e      # tests de bout en bout du site (Playwright, Chrome installé, formats téléphone et PC)
npm run e2e:pc   # tests de bout en bout de l'appli PC (vraie appli Electron)
npm run e2e:exe  # les mêmes, sur l'exe construit par npm run dist
npm run android  # construire le site et le copier dans le projet Android (android/) ; compilé par GitHub Actions
npm run e2e:android  # l'appli Android sur un téléphone simulé (lancé par GitHub Actions ; il faut adb)
cd android && ./gradlew testDebugUnitTest  # essais Java du moteur natif (ModelsTest ; lancés par GitHub Actions)
E2E_MODELE=1 npm run e2e   # avec les tests des photos similaires (télécharge le modèle) ; marche aussi avec e2e:pc
npm run icon     # refaire l'icône de l'exe (build/) depuis public/favicon.svg ; icon:android : celle d'Android
node tools/vitesse/mesure.mjs [dossier]   # banc de mesure de vitesse (décodage, modèle processeur / carte graphique)
node tools/inutiles/calibrer.mjs --phrases          # vecteurs des phrases de MobileCLIP → src/cleanup/junkPrompts.json
node tools/inutiles/calibrer.mjs [dossier] [nombre] # photos inutiles trouvées dans un dossier (seuils), test-results/
node tools/inutiles/planche.mjs <raison>            # planche contact des photos retenues par une raison
node tools/doublons/empreintes.mjs [dossier]        # paires quasi identiques, retenues ou refusées (photos vides)
node tools/visages/calibrer.mjs [dossier]           # visages regroupés, à vérifier à l'œil → test-results/visages.png
```

Stack : Vite, React, TypeScript, Dexie (IndexedDB), exifr, Transformers.js et ONNX Runtime Web, Electron et
electron-builder (appli PC), Capacitor et ONNX Runtime pour Android (appli Android), Vitest, Playwright, JUnit. Toutes les dépendances sont des `devDependencies` : l'interface est
empaquetée par Vite, l'exe n'embarque aucun `node_modules`.

Fonctionnement et rangement du code : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Suite du projet :
[docs/ROADMAP.md](docs/ROADMAP.md) ; versions passées : [docs/HISTORIQUE.md](docs/HISTORIQUE.md).

## Déploiement

- **Site, et interface de l'appli Android** : chaque push sur `main` déploie sur GitHub Pages via `.github/workflows/deploy.yml`
  (Settings → Pages → Source : **GitHub Actions**).
- **Appli PC** : à chaque push sur `main` avec une **nouvelle version** dans `package.json`, `.github/workflows/release.yml`
  teste, construit l'exe portable sous Windows, l'ouvre pour l'essayer et crée la release `vX.Y.Z` (Actions → Appli PC → Run workflow pour la
  reconstruire). Chaque nouvelle version est aussi construite en local (`npm run dist` → `release/`), puis vérifiée
  par `npm run e2e:exe`.

- **Appli Android** : `.github/workflows/android.yml` compile, essaie l'appli sur un téléphone simulé et, sur `main`, signe
  `twin-pics.aab` pour la Play Console, à importer seulement quand le code natif change (secrets `ANDROID_KEYSTORE_*`, [docs/ANDROID.md](docs/ANDROID.md)).

## Licence

[MIT](LICENSE) © 2026 Super Bobiz. Modèles : DINOv2 (Meta) et AuraFace (fal), licence Apache 2.0 ; YuNet
(OpenCV), licence MIT, livré avec l'appli (`src/models/`).
