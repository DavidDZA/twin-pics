# Feuille de route — ce qui reste à faire

> État au 21/12/2026 (version 0.16.1). Comment l'appli marche : [ARCHITECTURE.md](ARCHITECTURE.md). Ce qui est fait, et
> pourquoi : [HISTORIQUE.md](HISTORIQUE.md). Réflexions de départ : `DavidDZA\IDEES-APPLIS.md`, idée 1.
>
> **Reprendre ici** (21/12/2026 ; exe 0.16.1 dans `release/`) :
>
> - **Déjà écartées ?** (0.16, MENAGE § 4.7), **par l'utilisateur** : analyser `F:\Nos photos` (« Déjà trié », sauf « ! ») et
>   `F:\Nos sauvergardes de téléphone\David\Photos et vidéos`. Préparé sur ses vraies dates (`DavidDZA\Sauvegarde Telephone\Fonction pour
>   Twin Pics`) : 438 photos et vidéos dans 80 sorties, Portugal 2018 (75) et Japon 2019 (52) en tête. À relever : les sorties
>   proposées sont-elles les bonnes, les photos gardées à côté aident-elles, l'écart de 36 h et le minimum de 5 photos. Les
>   26 vidéos ne sont pas analysées (Twin Pics ne lit pas les vidéos). WhatsApp : pas encore essayé (1 038 images d'après l'essai, indice faible).
> - **Android, par l'utilisateur** : importer **une dernière fois** un AAB (0.15 ou plus récent), celui qui apprend à l'appli à
>   se mettre à jour depuis le site (ARCHITECTURE § 2.4), par-dessus l'appli actuelle, **sans la désinstaller** : l'analyse, le
>   tri et les stats restent. Ensuite, chaque push sur `main` arrive sur le téléphone. À relever : la mise à jour suivante est-elle
>   bien annoncée sur la page de départ, puis tout est-il encore là ?
> - **Usage** : appli Android gardée pour l'utilisateur, en test interne ; pas de publication sur le Store (21/12/2026).
> - **Photos par personne**, par l'utilisateur : l'essayer sur de vraies photos de famille, **avec des enfants sur plusieurs
>   années** (`photos test` n'en a qu'un, sur une année). À relever : combien de fois un même enfant revient dans « Qui
>   est-ce ? », des « C'est … ? » faux, des photos attribuées à tort (frères et sœurs surtout), la durée sur toute la photothèque.
>   Les seuils sont dans `people/recognize.ts`.
> - **Ensuite, au choix** :
>   - **doublons filtrés par personne** (demandé le 15/12, « pas le but premier ») : ne trier que les groupes où se trouvent une
>     ou plusieurs personnes choisies ;
>   - **Android** : AuraFace est lourd pour un téléphone ; mesurer d'abord dans le moteur natif (ARCHITECTURE § 3.7) ;
>   - sauvegarde des noms (exporter, importer) : ils ne sont que dans la base de l'appli ;
>   - tout effacer d'un coup (visages et noms) ; ouvrir le dossier d'une photo, copier une sélection dans un dossier.
>
> 0. **Android** :
>    - **par l'utilisateur** : lancer l'analyse de toute la galerie, écran éteint, téléphone en charge ;
>    - **à relever** : l'analyse a-t-elle continué écran éteint (notification, résultats au retour) ; le premier départ
>      ne se revoit qu'après avoir effacé les données de l'appli (les essais sont faits, gardés) ;
>    - vitesse (438 / 449 ms par photo, environ 2 h 15 pour 18 000 photos) : l'utilisateur en reste là pour l'instant.
>      Pistes si besoin : les photos récentes en premier (résultats utiles avant la fin), une image plus petite pour
>      DINOv2 (moins de calcul, à recalibrer sur les photos d'essai), plusieurs photos par calcul (gain incertain),
>      décodage par Android (`ImageDecoder`, si la lecture des photos devient le frein) ;
>    - **page des résultats** au téléphone : pas encore allégée (tuiles, boutons, réglages) ; à voir avec l'utilisateur ;
>    - **à éclaircir** (signalé le 02/12, pas toujours reproduit) : « je décoche un dossier, le nombre de photos ne change
>      pas ». Le code et les tests du choix des dossiers sont justes (`GalleryPicker`, `albums.ts`) : demander quel nombre
>      (bouton « Analyser N photos », compte du dossier, résultats ?), quel dossier, et si la case se décoche bien ;
>    - **mesures** du premier essai (ANDROID.md § 2) : nombre de photos, durée, carte graphique ou processeur.
>    - Le gel après « Arrêter » est corrigé en 0.12.2 ; s'il revient, penser à la mémoire (modèle rechargé à chaque
>      analyse relancée).
>    Pas à pas et état : [ANDROID.md](ANDROID.md). Ensuite, selon les mesures : § 5, point 3.
>
> 1. **Par l'utilisateur** : un vrai ménage de ses photos sur PC (seule l'utilisation montrera les manques). À
>    regarder : le clic de plus (« Analyser »), l'ordre des dossiers (poignée ⠿), l'avertissement pour une sauvegarde, les
>    groupes mis de côté tout seuls, les rafales, les dates lues dans les noms.
> 2. **Proposé** (pas encore décidé) : **annonce des nouvelles versions** et **astuces de première visite**
>    (§ 3), les deux manques les plus gênants pour une appli publique.
> 3. **Autres petits plus sur PC**, au choix : dossier « sauvegarde » comparé mais jamais supprimé (§ 3 ; « Déjà trié » le fait pour les photos déjà écartées), vidéos en double
>    (§ 6.1 ; plus long), HEIC s'il en a (§ 3), « ces deux photos sont des doublons » avec un export pour régler les seuils (§ 2).

## 1. Décisions prises (20/11/2026)

- Photos de l'utilisateur : **dossiers du PC**, **galerie du téléphone**, **Google Photos**.
- Appli **publiée** : dépôt public, open source (MIT), 6 langues, Play Store plus tard.
- On commence par le **prototype PC**. Nom : **Twin Pics**.

### 1.1 Décisions du 22/11/2026

- **PC : un exe** (Electron), pas un site ; le site reste pour les essais (il ne supprime pas).
- **Android : Capacitor** (§ 5.3).
- **Deux façons de trier**, avec un bouton pour passer de l'une à l'autre : **grille** sur PC (tout le groupe à
  l'écran, plus de place), **duels** sur téléphone. Sur Android, penser au **paysage** (pour regarder les photos).
- Cas de base : **garder une seule photo** ; possible d'en garder plusieurs, ou de toutes les supprimer.
- **Récapitulatif** avant de supprimer vraiment (ce qui est gardé / supprimé).
- Questions posées le 22/11, réponses : photos supprimées **au choix** (Corbeille de Windows ou dossier « À
  supprimer ») ; grille = **tout le groupe d'un coup** (pas 4 par 4 en séries) ; duels = **duel simple + résumé** (le
  duel choisit la meilleure, garder plusieurs ou aucune se fait dans le résumé du groupe) ; suppression **à la fin, en
  une fois** (pas après chaque groupe).

### 1.2 Décisions du 23/11/2026

- **Ni Mac, ni iPhone / iPad** : pas de version, pas d'effort particulier (PhotoKit, signature Apple…).
- **WhatsApp seulement sur Android** (pas sous Windows, où les images n'indiquent pas leur conversation).
- **Deux fonctions séparées** : doublons, photos inutiles ; une seule page, un clic pour passer de l'une à l'autre.
- **Plus d'installateur** : seulement l'exe portable.
- ~~Android : ne rien commencer pour l'instant~~ — feu vert le 25/11/2026.

## 2. Mesurer la détection sur les vraies photos

> Détection validée par l'utilisateur le 21/11 (« a super bien marché ») ; ceci reste utile pour affiner les seuils.

1. Lancer l'analyse sur un vrai dossier ; noter le nombre de photos et la durée de chaque étape (analyse, modèle).
2. Parcourir les groupes, marquer « Pas des doublons » les erreurs, jouer avec les curseurs.
3. Choisir les seuils par défaut à partir des groupes mis de côté (comme les propositions de Rank It All : test hors
   ligne sur les vraies données). Il faudra un **export** (groupes mis de côté + scores des paires).
4. Groupes manqués : ajouter un moyen de dire « ces deux photos sont des doublons » (aujourd'hui, seules les erreurs
   des groupes trouvés se voient).
5. Photos inutiles : même démarche — « Pas inutiles », « Je garde », mesures de qualité et scores MobileCLIP exportés, pour
   revoir `blurMax`, `clipMin` et `groupMin` (calibrage de départ : ARCHITECTURE § 4.3).

Questions encore ouvertes : nombre de photos ; vidéos ; ce que « similaire » veut dire pour l'utilisateur (rafales, même
scène à quelques minutes, copies retouchées).

## 3. Appli PC utilisable

- ~~**Trier** : duels, grille, « garder la suggestion », « tout supprimer », « passer »~~ — fait le 22/11 (0.3).
- ~~**Supprimer sans risque** : Corbeille de Windows ou dossier « À supprimer », récapitulatif, annulation~~ — fait le
  22/11 (0.3), dans l'appli PC seulement. Annulation : seulement pour le dossier « À supprimer », juste après (la
  Corbeille se vide ou se restaure depuis Windows).
- ~~**Ménage des copies exactes** en un bouton~~ — fait le 23/11 (0.5).
- Site : supprimer aussi (dossier « À supprimer » par la File System Access API en écriture) ? Pas utile tant que le
  site ne sert qu'aux essais.
- ~~**Plusieurs dossiers à la fois**~~ — fait le 24/11 (0.8). Reste, si besoin : déclarer un dossier « sauvegarde » (comparé,
  jamais supprimé).
- Exe : signature de code (évite l'avertissement de Windows, payante) ; annonce d'une nouvelle version (un exe portable ne se met pas à jour tout
  seul : prévenir et ouvrir la page des *Releases*). ~~Installateur~~ — fait en 0.5, retiré en 0.7.
- HEIC (certains téléphones Android aussi) dans l'appli PC : décodage par le processus principal (sharp / libheif), si
  l'utilisateur en a.
- ~~Groupes « pas des doublons » qui ne reviennent plus ; stats et badges~~ — fait le 23/11 (0.5). Reste : astuces de
  première visite (comme Rank It All).
- PWA (installable, hors ligne).

## 4. Performances (à mesurer d'abord)

- Grosse bibliothèque (50 000 photos) : comparaison dHash de toutes les paires (1,25 milliard, quelques secondes dans
  un worker) → index multi-blocs si besoin ; miniatures en base (≈ 500 Mo) → n'en garder que pour les photos d'un
  groupe possible.
- ~~Modèle sur la carte graphique, une seule lecture des photos~~ — fait le 21/11 (version 0.2). Reste, sur le
  processeur : plusieurs fils d'exécution (isolation cross-origin, impossible sur GitHub Pages sans astuce de service
  worker).
- Décodage (110 ms par photo de 12 Mpx) : décoder directement à taille réduite (−20 %) quand les dimensions sont
  connues (EXIF) ; la miniature EXIF intégrée pourrait servir au tri préalable.

## 5. Autres sources de photos

1. **Google Drive** : API Drive (connexion Google), `md5Checksum` sans téléchargement, miniatures analysées sur
   l'appareil, corbeille Drive. Accès complet = portée restreinte : vérification de sécurité payante pour une appli
   publique ; jusqu'à 100 testeurs déclarés sans.
2. **Google Photos** : l'API ne donne plus la bibliothèque depuis le 31/03/2025 ; passer par les copies du téléphone,
   ou un export **Google Takeout** sur le PC (que le prototype sait déjà lire comme un dossier).
3. **Android** : ~~galerie, corbeille du système, duels par défaut, paysage~~ — fait le 25/11 (0.12, ARCHITECTURE § 2.3).
   Restent, après le premier essai :
   - **mesures** sur un vrai téléphone : durée, mémoire avec 10 000 photos, carte graphique ou processeur ;
   - ~~**modèles trop lents** (constaté le 02/12/2026 : « un temps fou ») : moteur natif~~ — fait le 03/12 (0.13, ONNX Runtime
     pour Android sur plusieurs cœurs, ARCHITECTURE § 3.7). Puce d'IA (NNAPI), XNNPACK et DINOv2 `fp32` essayés par le téléphone lui-même depuis la 0.13.2 ;
   - ~~analyse **écran éteint** (service au premier plan) si elle dure trop longtemps~~ — fait le 03/12 (0.13.2, ARCHITECTURE § 2.3) ;
   - décodage à taille réduite par Android (`ImageDecoder`) : plus rapide, et lit le **HEIC** ;
   - vidéos en double (§ 6.1), WhatsApp par conversation (§ 6.1) ;
   - publication : fiche du Store (textes, captures), déclaration de la permission photos, test fermé de 14 jours.

## 6. Plus tard

### 6.1 Photos inutiles : la suite

~~Règles simples et MobileCLIP, groupes sans limite de temps, mode swipe~~ — fait le 22/11 (0.4, ARCHITECTURE § 4.3).
Restent :

- **WhatsApp par conversation ou groupe** (demandé le 22/11, « on verra plus tard ») : filtrer les images reçues par
  conversation, et marquer une conversation « normale » ou « poubelle » (tout ce qui en vient est proposé). **Sur Android
  seulement** (décision du 23/11) : dossiers par conversation dans certaines versions, à vérifier.
- Apprendre des choix de l'utilisateur (« Pas inutiles », « Je garde ») pour ajuster les seuils, voire un
  petit classifieur sur les vecteurs MobileCLIP.
- Mesurer la vitesse de MobileCLIP sur 10 000 photos (carte graphique, processeur) et le regroupement au-delà de
  4 000 photos inutiles.

Captures d'écran, photos floues ou ratées, mèmes reçus, vidéos en double ; visages et yeux ouverts (essai : § 6.2) ;
préférences apprises des duels.

### 6.2 Visages et yeux fermés : essai du 24/11/2026, pas intégré

Idée : entre photos similaires, proposer celle où les gens ont les yeux ouverts. Essai hors de l'appli sur `photos test`
(112 groupes à départager, 259 visages) : **YuNet** (OpenCV, MIT, 0,2 Mo, entrée 640 px) trouve les visages, **MediaPipe Face
Landmarker** (Apache 2.0, modèle 3,7 Mo et moteur 14,7 Mo) mesure les yeux sur chaque visage agrandi (carré de 2 fois le
visage, 384 px). 41 ms par photo et 23 ms par visage, sur le processeur.

- **Règle retenue** : visage principal = au moins 40 % du plus grand du groupe et 60 px. **Fermé** : `eyeBlink` ≥ 0,42 pour les
  deux yeux et ouverture géométrique (EAR) moyenne ≤ 0,13 (l'EAR écarte les lunettes de soleil). **Vu ouvert** : EAR moyenne
  ≥ 0,14 et chaque œil ≥ 0,11, tête tournée de 30° au plus. On ne change la suggestion que si elle a des yeux fermés, pour une
  photo avec autant de visages et plus d'yeux vus ouverts (« pas fermé » ne suffit pas : main devant le visage, profil).
- **Résultat** : 4 suggestions aux yeux fermés, 3 corrigées, 1 sans meilleure photo ; 7 visages jugés fermés, dont 2 plissés par
  le soleil. Règle réglée sur ces mêmes photos. Trop rare pour 19 Mo : à reprendre avec beaucoup de photos de groupe ou de
  famille, ou pour Android. **Jamais** une raison de jeter (bébé qui dort).
- **Netteté du visage** : abandonnée (2 changements, 2 mauvais : un profil plus net préféré à un sourire).
- **Photos pivotées ou en miroir** (empreintes dans les 8 sens) : aucune vraie, 150 fausses paires ; abandonné.
- ~~Rafales sans date EXIF : lire la date dans le nom du fichier~~ — fait le 24/11 (0.11).

## 7. Les autres applis (24/11/2026)

Recherche rapide, d'après les pages des éditeurs (rien installé). Chaque brique existe ailleurs ; pas trouvé d'appli gratuite,
open source et locale qui réunisse doublons, similaires, photos inutiles et tri.

- **PC** : FolioSort (29,99 €, le plus proche : doublons, floues, captures), Skimrr (19,99 $ : doublons, floues, HEIC et RAW),
  Czkawka / Krokiet (open source, aussi sur Android ; pivotées et miroir), digiKam (doublons, notation de qualité), Excire Foto.
- **Téléphone** : Google Photos (piles de photos sauvegardées en ligne), Swipewipe, Wipix, PicPicks (duels), CleanMyPhone.
- **Plus rare chez les autres** : documents, tickets, mèmes et photos de poche sur PC ; similaires par un modèle local, sans
  Docker ni serveur. **Mieux chez les autres** : HEIC et RAW, yeux fermés. Avant Android : recherche plus poussée sur le Play Store.
