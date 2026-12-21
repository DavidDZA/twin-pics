# Photos par personne

Vue d'ensemble et table des paragraphes : [ARCHITECTURE.md](ARCHITECTURE.md).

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

### 8.3.1 Un visage en grand (0.16.1, 21/12/2026)

Demandé par l'utilisateur : dans « Qui est-ce ? », « pouvoir cliquer sur les images pour les agrandir, pour être sûr de qui c'est ».
Un clic sur une vignette ouvre la visionneuse sur sa photo, **le visage entouré** (`spot` de `Viewer`, `SpotFrame` : un calque de la
taille de la photo affichée, avec le même zoom ; le reste de la photo un peu assombri ; la même zone que la vignette ronde, un carré de 1,52 fois le visage, alors que le cadre du détecteur coupe les cheveux et parfois le
menton : `spotAround` dans `core/zoom.ts`, 0.16.2). Sans le cadre, une photo de groupe ne dirait
pas de qui il s'agit. Les flèches passent aux photos des autres visages de la carte (un groupe n'a jamais deux visages d'une même
photo). En dessous : « Ce n'est pas la même personne » / « Remettre ce visage », comme « Retirer » dans « Voir les n visages » (où le
clic sur la vignette agrandit aussi, désormais ; avant, il retirait le visage). Le cadre vient de la base (`FaceRow` : `x`, `y`, `w`,
`h` en fractions de la photo redressée, `FaceInfo.box`) : rien à réanalyser.

### 8.4 Base et réponses

- `faces` (une ligne par photo : date, taille, visages et leurs vecteurs, 2 Ko chacun), `avatars` (vignettes), `people` (nom, année de
  naissance, ou ignoré), `faceTags` (réponse par visage : `person`, `not`).
- Une réponse (`answers.ts`) rend un nouvel état ; seule la différence est écrite (`changes`), et « Annuler » remet l'ancien. Le message
  « Enregistré » attend que l'écriture soit faite. Redonner un nom existant (accents et majuscules ignorés) complète la personne.

### 8.5 Vitesse (PC de l'utilisateur)

1 493 photos en **2 min 13** la première fois, téléchargement du modèle compris (environ 90 ms par photo) ; **1 s** ensuite. Sans carte graphique utilisable (processeur, mesuré sur 69 photos) : environ 1 s par visage.
