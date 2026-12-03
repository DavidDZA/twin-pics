package io.github.daviddza.twinpics;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.FloatBuffer;
import java.util.concurrent.CancellationException;
import java.util.function.BooleanSupplier;

/**
 * Les deux modèles, pour le moteur natif (ONNX Runtime pour Android, `ModelsPlugin`) : où les télécharger, et comment
 * leur présenter une photo. Code pur (pas d'Android), essayé par `ModelsTest`.
 *
 * Mêmes fichiers et même préparation que dans la page (Transformers.js, `embed.worker.ts` et `clip.worker.ts`) :
 * - DINOv2-small (photos similaires) : version `q8`, carré central de 224 px d'une photo au petit côté de 256 px, couleurs
 *   ramenées à 0..1 puis normalisées (moyenne et écart type d'ImageNet) ; vecteur = premier jeton de `last_hidden_state` ;
 * - MobileCLIP-S1 (photos inutiles) : version `fp32`, carré de 256 px, couleurs ramenées à 0..1 sans normalisation ;
 *   vecteur = `image_embeds`.
 * La page envoie déjà le carré central de 256 px (RVB, `squareRgb` dans `nativeModel.ts`).
 */
final class Models {

    /** Côté du carré envoyé par la page. */
    static final int SIDE = 256;

    static final class Spec {
        final String kind;
        final String url;
        final String file;
        /** Côté du carré central donné au modèle. */
        final int crop;
        /** Normalisation des couleurs (null : aucune). */
        final float[] mean;
        final float[] std;
        final String output;
        /** Taille du vecteur. */
        final int dim;
        /** Version du modèle (`q8`, `fp32`) : nomme ses vecteurs côté page. */
        final String dtype;
        /** Taille du fichier (octets), pour la progression avant qu'il ne soit téléchargé. */
        final long bytes;

        Spec(String kind, String dtype, String url, String file, long bytes, int crop, float[] mean, float[] std, String output, int dim) {
            this.kind = kind;
            this.dtype = dtype;
            this.bytes = bytes;
            this.url = url;
            this.file = file;
            this.crop = crop;
            this.mean = mean;
            this.std = std;
            this.output = output;
            this.dim = dim;
        }
    }

    static final Spec DINO = new Spec(
        "dino",
        "q8",
        "https://huggingface.co/onnx-community/dinov2-small/resolve/main/onnx/model_quantized.onnx",
        "dinov2-small-q8.onnx",
        24446700,
        224,
        new float[] { 0.485f, 0.456f, 0.406f },
        new float[] { 0.229f, 0.224f, 0.225f },
        "last_hidden_state",
        384
    );

    /** DINOv2 non quantifié (0.13.2) : plus lourd, essayé une fois par `ModelsPlugin.tune` (parfois plus rapide). */
    static final Spec DINO_FP32 = new Spec(
        "dino",
        "fp32",
        "https://huggingface.co/onnx-community/dinov2-small/resolve/main/onnx/model.onnx",
        "dinov2-small-fp32.onnx",
        88532934,
        224,
        new float[] { 0.485f, 0.456f, 0.406f },
        new float[] { 0.229f, 0.224f, 0.225f },
        "last_hidden_state",
        384
    );

    static final Spec CLIP = new Spec(
        "clip",
        "fp32",
        "https://huggingface.co/Xenova/mobileclip_s1/resolve/main/onnx/vision_model.onnx",
        "mobileclip-s1-vision-fp32.onnx",
        86048150,
        256,
        null,
        null,
        "image_embeds",
        512
    );

    private Models() {}

    static Spec spec(String kind) {
        if (DINO.kind.equals(kind)) return DINO;
        if (CLIP.kind.equals(kind)) return CLIP;
        return null;
    }

    /** Une version précise d'un modèle (choix gardé par le téléphone) ; null si inconnue. */
    static Spec spec(String kind, String dtype) {
        for (Spec s : variants(kind)) if (s.dtype.equals(dtype)) return s;
        return null;
    }

    /** Les versions essayées, la version habituelle en premier. */
    static Spec[] variants(String kind) {
        if (DINO.kind.equals(kind)) return new Spec[] { DINO, DINO_FP32 };
        if (CLIP.kind.equals(kind)) return new Spec[] { CLIP };
        return new Spec[0];
    }

    // ── Choix de la façon de calculer (0.13.2) ─────────────────────────────────────────────────────────────────────
    //
    // Chaque téléphone est différent : le même calcul peut aller plus vite avec XNNPACK (module d'ONNX Runtime, bon pour
    // les convolutions de MobileCLIP), sur la puce d'IA ou graphique (NNAPI), ou avec DINOv2 non quantifié. Le téléphone
    // essaie une fois chaque façon sur une image d'essai (`ModelsPlugin.tune`) et garde la plus rapide qui donne le même
    // vecteur que le processeur seul (la façon habituelle).

    /**
     * Façons de calculer : processeur seul (ONNX Runtime), XNNPACK, puce d'IA ou graphique (NNAPI). Le processeur seul
     * d'abord (référence) ; NNAPI en dernier : le plus long à préparer, et le seul qui puisse bloquer.
     */
    static final String[] ENGINES = { "cpu", "xnnpack", "nnapi" };

    /** Même vecteur, à peu de chose près (NNAPI peut calculer en demi-précision). */
    static final double SAME = 0.995;
    /** Une autre façon que la façon habituelle doit faire gagner au moins 10 %. */
    static final double GAIN = 0.9;

    /** Un essai : une version, une façon, son temps par photo, sa ressemblance avec le processeur seul. */
    static final class Trial {
        final String dtype;
        final String engine;
        /** Temps par photo (ms) ; négatif : échec. */
        final double ms;
        final double cosine;

        Trial(String dtype, String engine, double ms, double cosine) {
            this.dtype = dtype;
            this.engine = engine;
            this.ms = ms;
            this.cosine = cosine;
        }

        boolean ok() {
            return ms >= 0 && cosine >= SAME;
        }

        @Override
        public String toString() {
            String result;
            if (ms == BLOCKED) result = "interrompu";
            else if (ms == TOO_LONG) result = "trop long";
            else if (ms < 0) result = "échec";
            else result = Math.round(ms) + " ms" + (cosine < SAME ? " (vecteur différent : " + String.format(java.util.Locale.ROOT, "%.3f", cosine) + ")" : "");
            return dtype + "/" + engine + " " + result;
        }
    }

    /** Temps d'un essai qui a échoué (erreur), resté en cours quand l'appli s'est arrêtée, ou trop long (`TRIAL_LIMIT_MS`). */
    static final double FAILED = -1;
    static final double BLOCKED = -2;
    static final double TOO_LONG = -3;

    /**
     * Un essai (préparer le modèle d'une façon, 4 calculs) qui dépasse ce temps est abandonné (0.13.3) : une puce d'IA
     * peut mettre des minutes à préparer un modèle, ou ne jamais finir. Le calcul continue à part et se libère tout seul.
     */
    static final long TRIAL_LIMIT_MS = 60_000;

    /**
     * `candidate` remplace `best` : il marche, et il est au moins 10 % plus rapide. Le premier essai (version habituelle,
     * processeur seul) est la référence.
     */
    static boolean better(Trial candidate, Trial best) {
        if (!candidate.ok()) return false;
        if (best == null || !best.ok()) return true;
        return candidate.ms < best.ms * GAIN;
    }

    /** Le meilleur des essais, dans l'ordre où ils ont été faits (null : aucun n'a marché). */
    static Trial choose(java.util.List<Trial> trials) {
        Trial best = null;
        for (Trial t : trials) if (better(t, best)) best = t;
        return best;
    }

    static double cosine(float[] a, float[] b) {
        if (a.length != b.length) return 0;
        double dot = 0, na = 0, nb = 0;
        for (int i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
            na += a[i] * a[i];
            nb += b[i] * b[i];
        }
        return na == 0 || nb == 0 ? 0 : dot / Math.sqrt(na * nb);
    }

    /** Image d'essai, toujours la même : dégradés et motifs colorés (une image unie cacherait des erreurs de calcul). */
    static byte[] testImage(int side) {
        byte[] rgb = new byte[side * side * 3];
        for (int y = 0; y < side; y++) {
            for (int x = 0; x < side; x++) {
                int i = (y * side + x) * 3;
                rgb[i] = (byte) (x * 255 / side);
                rgb[i + 1] = (byte) (y * 255 / side);
                rgb[i + 2] = (byte) (((x / 16 + y / 16) % 2) * 160 + ((x * y) % 64));
            }
        }
        return rgb;
    }

    /**
     * Le choix gardé par le téléphone : version, façon, tailles fixées des entrées (`batch_size=1,height=224`…).
     * `Choice.parse(c.toString())` redonne le même choix ; null si illisible.
     */
    static final class Choice {
        final String dtype;
        final String engine;
        final java.util.LinkedHashMap<String, Long> dims;

        Choice(String dtype, String engine, java.util.Map<String, Long> dims) {
            this.dtype = dtype;
            this.engine = engine;
            this.dims = new java.util.LinkedHashMap<>(dims);
        }

        @Override
        public String toString() {
            StringBuilder s = new StringBuilder(dtype + "|" + engine + "|");
            boolean first = true;
            for (java.util.Map.Entry<String, Long> e : dims.entrySet()) {
                if (!first) s.append(',');
                s.append(e.getKey()).append('=').append(e.getValue());
                first = false;
            }
            return s.toString();
        }

        static Choice parse(String text) {
            if (text == null) return null;
            String[] parts = text.split("\\|", -1);
            if (parts.length != 3 || java.util.Arrays.asList(ENGINES).indexOf(parts[1]) < 0) return null;
            java.util.LinkedHashMap<String, Long> dims = new java.util.LinkedHashMap<>();
            if (!parts[2].isEmpty()) {
                for (String pair : parts[2].split(",")) {
                    int eq = pair.lastIndexOf('=');
                    if (eq <= 0) return null;
                    try {
                        dims.put(pair.substring(0, eq), Long.parseLong(pair.substring(eq + 1)));
                    } catch (NumberFormatException e) {
                        return null;
                    }
                }
            }
            return new Choice(parts[0], parts[1], dims);
        }
    }

    /**
     * Tailles fixées des entrées du modèle (ONNX Runtime optimise mieux, NNAPI les exige) : chaque dimension nommée
     * (variable) de l'entrée [lot, couleurs, hauteur, largeur] reçoit 1, 3, `crop`, `crop`.
     */
    static java.util.Map<String, Long> fixedDims(String[] names, long[] shape, int crop) {
        long[] values = { 1, 3, crop, crop };
        java.util.LinkedHashMap<String, Long> dims = new java.util.LinkedHashMap<>();
        for (int i = 0; i < Math.min(names.length, shape.length) && i < 4; i++) {
            if (shape[i] < 0 && names[i] != null && !names[i].isEmpty()) dims.put(names[i], values[i]);
        }
        return dims;
    }

    /**
     * L'entrée du modèle, [1, 3, crop, crop] à plat : le carré central `crop` de l'image RVB `side` × `side` (un octet
     * par couleur), couleurs / 255, normalisées si le modèle le demande.
     */
    static float[] tensor(Spec spec, byte[] rgb, int side) {
        if (rgb.length != side * side * 3) throw new IllegalArgumentException("image de " + rgb.length + " octets pour " + side + " px");
        int c = spec.crop;
        if (c > side) throw new IllegalArgumentException("image trop petite");
        int off = (side - c) / 2;
        int plane = c * c;
        float[] out = new float[3 * plane];
        for (int y = 0; y < c; y++) {
            for (int x = 0; x < c; x++) {
                int src = ((y + off) * side + (x + off)) * 3;
                int dst = y * c + x;
                for (int ch = 0; ch < 3; ch++) {
                    float v = (rgb[src + ch] & 0xFF) / 255f;
                    if (spec.mean != null) v = (v - spec.mean[ch]) / spec.std[ch];
                    out[ch * plane + dst] = v;
                }
            }
        }
        return out;
    }

    /** Les `dim` premiers nombres de la sortie (premier jeton, ou le vecteur entier), ramenés à une longueur de 1. */
    static float[] vector(FloatBuffer output, int dim) {
        if (output.remaining() < dim) throw new IllegalStateException("sortie de " + output.remaining() + " nombres");
        float[] v = new float[dim];
        output.get(v, 0, dim);
        double n = 0;
        for (float x : v) n += x * x;
        n = Math.sqrt(n);
        if (n == 0) n = 1;
        for (int i = 0; i < dim; i++) v[i] = (float) (v[i] / n);
        return v;
    }

    /** Fils de calcul, au plus : l'analyse des photos (décodage dans la WebView) tourne en même temps. */
    static final int MAX_THREADS = 6;

    /**
     * Fils de calcul, partagés par les deux modèles (0.13.1 ; avant : la moitié des cœurs pour chacun, 8 fils sur un
     * téléphone à 8 cœurs). Un téléphone mélange cœurs rapides et cœurs lents, et ONNX Runtime coupe chaque calcul en
     * parts égales : le calcul attend le cœur le plus lent qu'il occupe. Avec les k cœurs les plus rapides, il avance donc
     * à k × (vitesse du k-ième) : on garde le k qui donne le plus (un cœur de plus seulement s'il fait gagner 10 %).
     * `speeds` : vitesse de chaque cœur (`speeds()`) ; inconnue (0) : tous pareils.
     */
    static int threads(long[] speeds) {
        int n = speeds.length;
        if (n == 0) return 1;
        long[] s = speeds.clone();
        java.util.Arrays.sort(s);
        boolean unknown = s[0] <= 0;
        int best = 1;
        double bestWork = unknown ? 1 : s[n - 1];
        for (int k = 2; k <= Math.min(n, MAX_THREADS); k++) {
            double work = unknown ? k : (double) k * s[n - k];
            if (work > bestWork * 1.1) {
                best = k;
                bestWork = work;
            }
        }
        return best;
    }

    /**
     * Vitesse de chaque cœur, lue dans `cpus` (`/sys/devices/system/cpu`) : `cpu_capacity` (vitesse relative donnée par
     * Android, 1024 pour le plus rapide), sinon la fréquence maximale ; tout à 0 si un cœur ne la donne pas.
     */
    static long[] speeds(File cpus, int cores) {
        for (String name : new String[] { "cpu_capacity", "cpufreq/cpuinfo_max_freq" }) {
            long[] s = new long[cores];
            boolean all = true;
            for (int i = 0; i < cores && all; i++) {
                s[i] = readLong(new File(new File(cpus, "cpu" + i), name));
                all = s[i] > 0;
            }
            if (all) return s;
        }
        return new long[cores];
    }

    private static long readLong(File file) {
        try (java.io.BufferedReader in = new java.io.BufferedReader(new java.io.FileReader(file))) {
            String line = in.readLine();
            return line == null ? 0 : Long.parseLong(line.trim());
        } catch (IOException | NumberFormatException | SecurityException e) {
            return 0;
        }
    }

    interface Progress {
        void on(long loaded, long total, boolean cached);
    }

    /**
     * Le fichier du modèle, téléchargé la première fois dans `dir` (gardé ensuite) ; un fichier `.part` tant que ce n'est
     * pas fini, jamais pris pour le modèle. `cancelled` : « Arrêter » pendant le téléchargement.
     */
    static File download(File dir, Spec spec, Progress progress, BooleanSupplier cancelled) throws IOException {
        return download(dir, spec.file, spec.url, progress, cancelled);
    }

    /**
     * Depuis la 0.13.3, un téléchargement coupé (« Arrêter », réseau, appli fermée) **reprend où il s'était arrêté** : le
     * `.part` est gardé, et la suite est demandée au serveur (`Range`). Serveur qui renvoie tout le fichier : on repart de
     * zéro. Avant, le `.part` était effacé : chaque arrêt faisait tout retélécharger.
     */
    static File download(File dir, String name, String url, Progress progress, BooleanSupplier cancelled) throws IOException {
        File file = new File(dir, name);
        if (file.isFile() && file.length() > 0) {
            progress.on(file.length(), file.length(), true);
            return file;
        }
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("dossier " + dir);
        File part = new File(dir, name + ".part");
        long have = part.isFile() ? part.length() : 0;
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(30_000);
        c.setReadTimeout(30_000);
        c.setInstanceFollowRedirects(true);
        if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
        boolean keep = true;
        try {
            int code = c.getResponseCode();
            if (have > 0 && code == 416) {
                // Le morceau gardé ne correspond plus au fichier du serveur : on repart de zéro.
                c.disconnect();
                deleteQuietly(part);
                return download(dir, name, url, progress, cancelled);
            }
            boolean resume = have > 0 && code == 206 && rangeStart(c.getHeaderField("Content-Range")) == have;
            if (code != 200 && !resume) throw new IOException("téléchargement du modèle : HTTP " + code);
            if (!resume) have = 0;
            long length = c.getContentLengthLong();
            long total = length >= 0 ? have + length : -1;
            long loaded = have;
            long shown = loaded;
            progress.on(loaded, total, false);
            byte[] buf = new byte[256 * 1024];
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part, resume)) {
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (cancelled.getAsBoolean()) throw new CancellationException("arrêté");
                    out.write(buf, 0, n);
                    loaded += n;
                    if (loaded - shown >= 1_000_000) {
                        shown = loaded;
                        progress.on(loaded, total, false);
                    }
                }
            }
            if (total > 0 && loaded > total) {
                keep = false;
                throw new IOException("téléchargement trop long : " + loaded + " sur " + total);
            }
            if (total > 0 && loaded < total) throw new IOException("téléchargement incomplet : " + loaded + " sur " + total);
            if (!part.renameTo(file)) throw new IOException("renommage de " + part);
            progress.on(loaded, Math.max(total, loaded), false);
            return file;
        } catch (IOException | RuntimeException e) {
            // Gardé pour reprendre plus tard, sauf s'il est faux.
            if (!keep) deleteQuietly(part);
            throw e;
        } finally {
            c.disconnect();
        }
    }

    /** Premier octet d'une réponse partielle (`Content-Range: bytes 100-999/1000` → 100) ; -1 si illisible. */
    static long rangeStart(String contentRange) {
        if (contentRange == null) return -1;
        String s = contentRange.trim();
        if (!s.startsWith("bytes ")) return -1;
        int dash = s.indexOf('-');
        if (dash < 0) return -1;
        try {
            return Long.parseLong(s.substring(6, dash).trim());
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static void deleteQuietly(File f) {
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    // ── Journal des essais (0.13.3) ─────────────────────────────────────────────────────────────────────────────────
    //
    // Les essais de la première fois (`ModelsPlugin.tune`) prennent une à quelques minutes. Chaque essai fini est noté
    // (préférences du téléphone) : après « Arrêter » ou une appli fermée, les essais reprennent où ils en étaient. Un essai
    // commencé et jamais fini (appli plantée ou fermée pendant qu'une puce d'IA préparait le modèle) est compté comme un
    // échec : on ne le refait pas, il pourrait bloquer encore. Sauf le processeur seul (`cpu`) : c'est la référence, il
    // ne bloque pas, il est refait.

    static final class TrialLog {
        final java.util.List<Trial> trials = new java.util.ArrayList<>();
        /** Essai en cours (`q8/nnapi`), null sinon. */
        String pending;
        /** Vecteur du processeur seul, par version : la référence des autres essais de cette version. */
        final java.util.Map<String, float[]> references = new java.util.LinkedHashMap<>();

        Trial get(String dtype, String engine) {
            for (Trial t : trials) if (t.dtype.equals(dtype) && t.engine.equals(engine)) return t;
            return null;
        }

        void add(Trial t) {
            Trial old = get(t.dtype, t.engine);
            if (old != null) trials.remove(old);
            trials.add(t);
        }

        /** Un essai resté « en cours » : l'appli s'est arrêtée pendant lui. Compté comme un échec (sauf `cpu`). */
        void abandonPending() {
            if (pending == null) return;
            int slash = pending.indexOf('/');
            if (slash > 0 && !"cpu".equals(pending.substring(slash + 1))) {
                add(new Trial(pending.substring(0, slash), pending.substring(slash + 1), BLOCKED, 0));
            }
            pending = null;
        }

        /** Une version à refaire entièrement (fichier abîmé, retéléchargé). */
        void forget(String dtype) {
            trials.removeIf(t -> t.dtype.equals(dtype));
            references.remove(dtype);
        }

        /** Texte gardé dans les préférences ; `parse(encode())` redonne le même journal. */
        String encode() {
            StringBuilder s = new StringBuilder("p=").append(pending == null ? "" : pending);
            for (Trial t : trials) {
                s.append('\n').append("t=").append(t.dtype).append('/').append(t.engine).append('/')
                    .append(t.ms).append('/').append(t.cosine);
            }
            for (java.util.Map.Entry<String, float[]> r : references.entrySet()) {
                s.append('\n').append("r=").append(r.getKey()).append('/');
                float[] v = r.getValue();
                for (int i = 0; i < v.length; i++) s.append(i > 0 ? "," : "").append(v[i]);
            }
            return s.toString();
        }

        /** Journal illisible ou absent : vide (les essais sont refaits). */
        static TrialLog parse(String text) {
            TrialLog log = new TrialLog();
            if (text == null) return log;
            try {
                for (String line : text.split("\n")) {
                    if (line.startsWith("p=")) {
                        log.pending = line.length() > 2 ? line.substring(2) : null;
                    } else if (line.startsWith("t=")) {
                        String[] p = line.substring(2).split("/");
                        if (p.length != 4) return new TrialLog();
                        log.add(new Trial(p[0], p[1], Double.parseDouble(p[2]), Double.parseDouble(p[3])));
                    } else if (line.startsWith("r=")) {
                        int slash = line.indexOf('/');
                        if (slash < 0) return new TrialLog();
                        String[] nums = line.substring(slash + 1).split(",");
                        float[] v = new float[nums.length];
                        for (int i = 0; i < nums.length; i++) v[i] = Float.parseFloat(nums[i]);
                        log.references.put(line.substring(2, slash), v);
                    }
                }
            } catch (NumberFormatException e) {
                return new TrialLog();
            }
            return log;
        }
    }
}
