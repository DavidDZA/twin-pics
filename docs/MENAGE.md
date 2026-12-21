# Le ménage : trier, supprimer, photos inutiles

Vue d'ensemble et table des paragraphes : [ARCHITECTURE.md](ARCHITECTURE.md).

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
  --phrases`) et livrées (`src/cleanup/junkPrompts.json`, 72 vecteurs de 512) : l'utilisateur ne télécharge que la partie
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

### 4.7 Photos déjà écartées (`returning.ts`, `discarded.ts`, `KeptStrip`, 0.16, 21/12/2026)

Demandé par l'utilisateur en copiant son téléphone sur le PC : `F:\Nos photos` est trié (sauf les dossiers en « ! »), mais le
téléphone garde des photos supprimées pendant ces tris. Elles reviennent avec la sauvegarde, sans double : les doublons ne les voient
pas. Rien ne prouve qu'une photo a été supprimée plutôt que jamais copiée : **on propose, on ne décide pas**.

- **« Déjà trié »** : case sur chaque dossier de la liste (à partir de deux dossiers), retenue (`sorted-folders`, par chemin ; par nom
  sur le site), et **« Sauf les sous-dossiers qui commencent par »** (`sorted-except`, « ! » par défaut). Passés à l'analyse
  (`Source.sorted`, rangs des dossiers ouverts) seulement si un dossier l'est et un autre non. Pas sur Android (la galerie).
- **Sortie** (`findOutings`) : photos datées d'un même dossier trié, à moins de 36 h l'une de l'autre, 5 au moins, du premier au
  dernier jour entiers. **Revient** : photo d'un dossier non trié, datée pendant une sortie (la plus fournie s'il y en a plusieurs),
  **sans** copie exacte ni quasi identique dans un dossier trié (`linksToReference` ; une quasi identique à une seconde ou plus d'écart,
  dates EXIF, est une autre prise de vue : elle revient, marquée « ressemble à une photo gardée », comme une similaire).
  Vérifié avant l'intégration sur les vraies dates de l'utilisateur : 438 photos et vidéos de l'appareil photo, 80 sorties.
- **Page « Déjà écartées ? »** (troisième fonction, `backMarks`, réglage `back-view`) : une carte par sortie (dossier, jours, photos),
  les plus fournies d'abord ; au-dessus des photos, **les photos gardées** de la sortie (`KeptStrip`, `nearestKept` : les plus proches
  dans le temps de chacune, et la plus ressemblante si le modèle a tourné ; 24 au plus, 8 en swipe autour de la photo montrée), à
  ouvrir en grand. Tri en grille ou swipe ; **tout est gardé d'avance** ; pas de « Pas des doublons » : une photo gardée est mise de
  côté, comme pour les photos inutiles. Au-delà de 16 photos, la grille défile (`many`). Jamais une photo d'un dossier trié n'est
  proposée ni supprimée ici.
- **Mémoire** (`discarded`, version 5 de la base ; demandée par l'utilisateur : « juste des infos comme le nom […] pas toute la photo ») :
  à chaque suppression dans l'appli PC, les photos dont rien n'est gardé (inutiles, déjà écartées, groupe de doublons supprimé en
  entier ; pas une copie en trop) sont retenues par nom, taille, date, dHash et SHA-256 (≈ 200 octets). Reconnue si elle revient
  (`samePhoto` : même SHA-256 ; ou même taille et même image ou même nom ; ou même image à la même seconde), même ailleurs ou
  renommée : carte « Déjà supprimées avec Twin Pics » en premier, **à supprimer d'avance**, même sans dossier trié. « Annuler »
  une suppression l'oublie ; une photo revenue puis gardée est oubliée à l'analyse suivante ; « Photos écartées retenues (n) » →
  « Tout oublier ». Pas au téléphone (une photo supprimée n'y revient pas toute seule).
- **Stats** : `removedBack`, compté dans « photos supprimées ». Règles de confidentialité : la mémoire est décrite.
