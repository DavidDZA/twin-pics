# Tests

Vue d'ensemble et table des paragraphes : [ARCHITECTURE.md](ARCHITECTURE.md).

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
- **Données déjà enregistrées** (`compat.test.ts`, 0.15.1) : la base de la 0.14 rouverte ligne par ligne, les noms des réglages,
  des photos, groupes, visages et vecteurs. À ne pas « corriger » pour qu'il passe : il protège l'analyse et le tri de
  l'utilisateur. Vérifié aussi à la main le 21/12/2026 : base remplie par la vraie 0.14 (deux modèles, tri, groupe mis de
  côté, réglages), rouverte par la 0.15.1, identique.
- **Rangement du code** (`structure.test.ts`) : dépendances dans un seul sens.
- **Mises à jour de l'appli Android** : `WebVersionsTest` (Java : téléchargement repris, fichiers inchangés copiés, site en
  cours de publication, retour en arrière, nouvel AAB, dossier abîmé), `phoneManifest.test.ts`, `android.spec.ts` (annonce) et,
  sur le téléphone simulé, `mise-a-jour.spec.ts` (ARCHITECTURE § 2.4).
- **0.16, photos déjà écartées** : `returning.test.ts` — dossier trié et sous-dossiers « ! », photo du même jour (même avant la
  première gardée), jamais une photo du dossier trié, rien sans date, pour une sortie de moins de 5 photos ou un dossier « ! »,
  sorties séparées de plus de 36 h, la plus fournie, copie exacte (même hors de la première de son empreinte) ou quasi identique
  = doublon, autre prise de vue d'une rafale = « ressemble », photos gardées et parties, tout gardé d'avance, photos gardées montrées
  (plus proches, ressemblance), mémoire (ce qui est retenu, reconnue renommée ou réécrite, pas une ressemblance, à supprimer d'avance,
  une copie en trop n'est pas retenue). Playwright, site (téléphone et PC) : case « Déjà trié » à partir de deux dossiers, carte,
  swipe ; appli PC (`deja-ecartees.spec.ts`) : sans dossier trié pas de page, copie, autre jour et « !Cuba » écartés, grille, Corbeille,
  le dossier trié intact, la photo revenue sous un autre nom reconnue au lancement suivant ; swipe avec les photos gardées (les
  flèches de la visionneuse ne trient pas), « Annuler » oublie.- **0.16.1** (Playwright, `personnes.spec.ts`, téléphone et PC) : un visage de « Qui est-ce ? » en grand, le cadre à sa place (à 4 px
  près) et suivant le zoom, flèches vers les autres visages, « Ce n'est pas la même personne », « Retirer » sous chaque visage, seuls
  les visages restants nommés.- **0.16.2** : `zoom.test.ts` — cadre d'un visage agrandi (cheveux et menton), sans sortir de la photo ; Playwright : sa place à l'écran.
