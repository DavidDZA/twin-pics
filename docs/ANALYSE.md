# L'analyse des photos (doublons et photos inutiles)

Vue d'ensemble et table des paragraphes : [ARCHITECTURE.md](ARCHITECTURE.md).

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
