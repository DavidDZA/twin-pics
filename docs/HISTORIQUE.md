# Historique — les versions et leurs raisons

> Du plus ancien au plus récent. « § » : paragraphes de l'[architecture](ARCHITECTURE.md), sauf mention de la feuille de route.

Fait (20/11) : **prototype PC** — dossier choisi dans Chrome / Edge, copies exactes, quasi identiques et similaires
(modèle DINOv2 dans le navigateur), suggestion de la photo à garder, curseurs de réglage en direct, réponses « Bien
trouvé » / « Pas des doublons » gardées, visionneuse, 6 langues, tests Vitest et Playwright, déploiement GitHub Pages.

(21/11) Premier essai de l'utilisateur : 10 000 photos (56 Go, disque dur) en 15 min + 50 min de photos similaires.
**Version 0.2** : chaque photo lue une seule fois, modèle sur la carte graphique (WebGPU) pendant l'analyse, lectures
limitées à 2 à la fois ; 4 fois plus rapide sur des photos de 12 Mpx (ARCHITECTURE § 3.5).

(21/11) Essai de la version 0.2 par l'utilisateur sur ses vraies photos : **« la détection a super bien marché »**.
Projet mis en pause, à reprendre plus tard.

(22/11) **Version 0.3, appli PC** (décisions § 1.1) : exe portable (Electron), le site gardé pour essayer ; tri en
**grille** (PC) ou en **duels** (téléphone, portrait et paysage), bouton pour passer de l'un à l'autre ; garder une
photo, plusieurs ou aucune ; fenêtre « Avant de supprimer » ; Corbeille de Windows ou dossier « À supprimer » au
choix, annulable ; tri retenu entre deux lancements. ARCHITECTURE § 2.1 et § 4.

(22/11, retour de l'utilisateur) **Version 0.3.1** : un groupe de deux photos va directement au résumé en mode
duels ; bouton « Plein écran » sur chaque photo (grille et duels) ; flèches à gauche et à droite dans la
visionneuse (et glisser le doigt) ; habillage plus « fun » (ARCHITECTURE § 2.2). Idée de l'utilisateur : détecter
les photos « pas intéressantes » — discutée, puis faite en 0.4.

(22/11) **Version 0.4, photos inutiles** (ARCHITECTURE § 4.3) : onglet « Inutiles » (floues, sombres, claires,
presque vides, captures par des règles ; documents, tickets, mèmes, prises par erreur par MobileCLIP), regroupées sans
limite de temps, mode **swipe** (je garde / je jette) ; seuils calibrés sur 1 493 photos de l'utilisateur. La
première analyse en 0.4 relit une fois toutes les photos (nouvelles mesures, et MobileCLIP).

(23/11) **Essai de la 0.4 par l'utilisateur** (850 photos en 1 min 30) : modèle « retéléchargé » à chaque fois, appli
lente à s'ouvrir, swipe à faire image par image et sans résumé, un cas bizarre (photos noires en double d'une photo de
mer), fonctions à séparer, choix à pouvoir effacer, « Bien trouvé » / « Pas des doublons » sans effet, zoom manquant.
Les erreurs des photos inutiles ne sont « pas graves pour l'instant ».

(23/11) **Version 0.5**, en réponse : doublons et photos inutiles séparés (ARCHITECTURE § 1), swipe photo par photo
(§ 4.3), « Pas des doublons » met vraiment le groupe de côté et « Effacer mes choix » (§ 4.4), zoom (§ 4.5), stats et
badges (§ 4.6), toutes les copies exactes en un bouton (§ 4.2), photos noires hors des doublons (§ 3.3), modèles ni
rechargés ni annoncés « téléchargés » à tort (§ 3), installateur (§ 2.1 : 36 s d'ouverture pour l'exe portable).

(23/11) Essai de la 0.5 : **« tout est nickel »**. Demandes : une barre au démarrage, passer des doublons aux inutiles en
un clic, 50 badges ; installateur pas compris (« il installe où ? »). **Version 0.6** : barre d'ouverture et portable
rapide (0,4 s dès le deuxième lancement), installateur avec assistant, « Doublons | Photos inutiles », 50 badges
(ARCHITECTURE § 1, § 2.1, § 4.6).

(23/11) Essai de la 0.6 : « ça s'ouvre ultra vite ». **Version 0.7** : une seule page (plus de choix doublons / inutiles
ni de « Retour » ; « Relancer », « Autre dossier » et « Effacer tous mes choix… » en haut), plus d'installateur.

(24/11) **Version 0.8** (0.8.1 pour la poignée ; la 0.8.0 n'a pas été publiée), demandée par l'utilisateur : **plusieurs dossiers à la fois** (ARCHITECTURE § 1.1) : liste retenue,
doublons d'un dossier à l'autre, copie du dossier le plus haut proposée (ordre à la poignée ⠿, comme Rank It All, demandé
pendant le premier essai), « À supprimer » dans chaque dossier.

(24/11) **Version 0.9**, retours pendant l'essai de la 0.8 : groupe mis de côté tout seul quand on garde plusieurs
doublons ou une photo inutile (ARCHITECTURE § 4.4) ; « Effacer mes choix » d'une seule page ; plus de voile
gris sur les photos à supprimer.

(24/11) **Version 0.10** : les **rafales** rangées parmi les quasi identiques passent dans les similaires, avec la plus nette
proposée (ARCHITECTURE § 3.3) ; trouvées pendant l'essai des visages (§ 6.2). Comparaison avec les autres applis : § 7.

(24/11) **Version 0.11** : date lue dans le **nom du fichier** quand la photo n'a pas de date EXIF (ARCHITECTURE § 3).

(25/11) **Version 0.12, première appli Android** (ARCHITECTURE § 2.3), feu vert de l'utilisateur : galerie, dossiers à cocher,
corbeille du téléphone, bouton Retour, paysage ; essayée sur un téléphone simulé à chaque push. **0.12.1** : pied de page du site, qui débordait au
téléphone (la 0.12.0, poussée trop vite, avait ce défaut : ARCHITECTURE § 6).

(02/12) **Android en test interne** dans la Play Console (secrets de signature posés, appli créée, 0.12.1 publiée).
**Version 0.12.2** : « photos similaires » et « documents, tickets et mèmes » cochés au premier lancement aussi sur
Android (demande de l'utilisateur), choix retenu ensuite ; « Arrêter » coupe aussi un modèle en cours de
téléchargement ou de préparation (l'arrêt attendait la fin du chargement : sur le téléphone, appli figée, redémarrage).

(02/12) **Version 0.12.3**, après l'essai de la 0.12.2 sur le téléphone (90 photos) : l'analyse **n'attend plus les
modèles** (elle s'arrêtait à 65 photos puis avançait d'environ 30 s par photo ; ARCHITECTURE § 3, étape 3) ; au
téléphone, **les photos d'abord** dans le tri (ARCHITECTURE § 4.1) ; nombres de photos des dossiers **à jour après une
suppression** (ARCHITECTURE § 2.3).

(02/12) **Version 0.12.4**, après l'essai de la 0.12.3 sur le téléphone : grille de **deux photos l'une sous l'autre** en
portrait (côte à côte en paysage ; ARCHITECTURE § 4.1) ; progression de la reconnaissance **juste** (le total
grandissait : 1/10, 10/25… ; ARCHITECTURE § 3, étape 7) ; **« Analyser n photos » au-dessus** de la liste des dossiers
(ARCHITECTURE § 2.3) ; reconnaissance toujours très lente au téléphone : **expliquée** (ARCHITECTURE § 3.6 : la WebView
ne calcule que sur un cœur par modèle), temps par photo affiché, carte graphique sans demi-précision utilisée, deux
workers par modèle sur un téléphone de 8 Go.

(03/12) **Version 0.13, moteur natif** sur Android, demandé par l'utilisateur le soir du 02/12 (« lance-toi sur le
moteur natif ») : les deux modèles tournent dans ONNX Runtime pour Android, sur plusieurs cœurs, hors de la WebView
(ARCHITECTURE § 3.7) ; la page reprend la main s'il échoue. Les modèles sont retéléchargés une fois (par l'appli, plus
par la page) et la galerie re-reconnue une fois. Sur le téléphone simulé : reconnaissance environ 2 fois plus rapide
(MobileCLIP 3,4 fois, DINOv2 1,5 fois), mêmes résultats.

(03/12) **Version 0.13.1**, après l'essai de la 0.13.0 sur le téléphone (« la reconnaissance est toujours lente », sans
chiffres) : les deux modèles partagent un seul groupe de cœurs, choisi d'après la vitesse de chaque cœur (cœurs rapides
seulement sur un haut de gamme), sans fils qui tournent à vide (ARCHITECTURE § 3.7) ; le nombre de cœurs s'affiche
dans les résultats ; un espace entre la liste des dossiers et « Chercher aussi les photos similaires ».

(03/12) 0.13.1 essayée par l'utilisateur : 6 cœurs, DINOv2 609 ms et MobileCLIP 453 ms par photo, 69 photos en 35 s.
Il a **18 000 photos** : environ 2 h 30 la première fois (« ça va faire long… »). Il a choisi (« fais 1 et 2 ») :
**Version 0.13.2** : (1) **analyse en arrière-plan** — service au premier plan et sa notification, l'analyse continue
écran éteint ou dans une autre appli (ARCHITECTURE § 2.3) ; (2) **le téléphone choisit sa façon de calculer** — à la
première analyse, il essaie DINOv2 `q8` et `fp32`, MobileCLIP, chacun avec le processeur seul, XNNPACK et sa puce d'IA
(NNAPI), et garde la plus rapide qui donne le même vecteur (ARCHITECTURE § 3.7). Aussi : « Arrêter » pendant la
préparation d'un modèle ne fait plus attendre. Pas fait (proposé en 3e) : les photos récentes en premier.

(03/12) 0.13.2 essayée par l'utilisateur : DINOv2 **438 ms** par photo (609 en 0.13.1), MobileCLIP **449 ms** (453).
« Toujours pas ultra rapide, mais j'imagine qu'on peut pas mieux » ; premier départ « pas top » : barre figée à « 199 Mo
sur 199 Mo », puis après « Arrêter » et relance, téléchargement repris de zéro ou « Préparation du modèle » sans fin.
**Version 0.13.3** : étape « Essais de vitesse du téléphone : n / 9 » (avec une phrase d'explication, aussi dans la
notification), téléchargement **repris** où il s'était arrêté, essais notés un par un et **repris** après un arrêt,
essai de plus de 60 s ou interrompu par un plantage écarté, relance qui n'attend plus derrière l'ancien chargement
(ARCHITECTURE § 3.7). Vitesse : pas d'autre idée sûre ; pistes notées en § 5 point 3, « on en reste là pour l'instant ».

(15/12) **Version 0.14, photos par personne** (ARCHITECTURE § 8), demandée par l'utilisateur (« l'appli devient 2 en 1 ») :
visages trouvés et regroupés, « Qui est-ce ? » (les plus fréquents d'abord, un nom ou « Ignorer »), filtre par une ou
plusieurs personnes ensemble, dossiers par année, enfants comparés aux photos de la même époque. Appli PC et site.

(21/12) **Version 0.15, l'appli Android se met à jour depuis le site** (ARCHITECTURE § 2.4). L'utilisateur voulait une TWA
(« mon appli téléphone n'est qu'un lanceur, à chaque modif je repousse le Web »), sans publier sur le Store. Une TWA aurait
perdu la galerie, la corbeille, l'analyse écran éteint, le moteur natif et toutes les données ; ouvrir le site dans l'appli
aurait aussi changé d'adresse, donc perdu les données (« c'est pas possible ça »). D'où le lanceur qui garde l'adresse.

(21/12) **Version 0.15.1, code rangé** par plateforme et par fonction (ARCHITECTURE § 2), sans changement visible. Vérifié en
ouvrant avec elle une base remplie par la vraie 0.14 : tout est retrouvé. Documentation découpée, cet historique mis à part.

(21/12) **Version 0.16, photos déjà écartées** (MENAGE § 4.7), demandée par l'utilisateur en copiant son téléphone sur le PC : des
photos supprimées en triant `Nos photos` (ratées, ou « pas très intéressantes » d'un voyage) reviennent avec la sauvegarde. Dossier
« Déjà trié » (sauf ses sous-dossiers « ! », pas encore triés chez lui), une page par sortie avec les photos gardées à côté, et la
mémoire des photos supprimées : « juste des infos comme le nom […] pas toute la photo, sinon on gagne pas de place ». Préparé
d'abord hors de l'appli (une autre session y travaillait) et vérifié sur ses vraies dates.

(21/12) **Version 0.16.1** : dans « Qui est-ce ? », un clic sur un visage montre sa photo en grand, le visage entouré (PERSONNES
§ 8.3.1), demandé par l'utilisateur « pour être sûr de qui c'est ».
(21/12) **Version 0.16.2** : le cadre du visage en grand entoure la même zone que sa vignette ronde, toute la tête (« on a pas les cheveux dans le
rectangle », « même le menton parfois », « le rond initial est au bon niveau »).
