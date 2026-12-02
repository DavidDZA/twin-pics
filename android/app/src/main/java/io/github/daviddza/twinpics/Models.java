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

        Spec(String kind, String url, String file, int crop, float[] mean, float[] std, String output, int dim) {
            this.kind = kind;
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
        "https://huggingface.co/onnx-community/dinov2-small/resolve/main/onnx/model_quantized.onnx",
        "dinov2-small-q8.onnx",
        224,
        new float[] { 0.485f, 0.456f, 0.406f },
        new float[] { 0.229f, 0.224f, 0.225f },
        "last_hidden_state",
        384
    );

    static final Spec CLIP = new Spec(
        "clip",
        "https://huggingface.co/Xenova/mobileclip_s1/resolve/main/onnx/vision_model.onnx",
        "mobileclip-s1-vision-fp32.onnx",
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

    /** Fils de calcul par modèle : la moitié des cœurs, 4 au plus (les deux modèles et l'analyse tournent ensemble). */
    static int threads(int cores) {
        return Math.max(1, Math.min(4, cores / 2));
    }

    interface Progress {
        void on(long loaded, long total, boolean cached);
    }

    /**
     * Le fichier du modèle, téléchargé la première fois dans `dir` (gardé ensuite) ; un fichier `.part` tant que ce n'est
     * pas fini, jamais pris pour le modèle. `cancelled` : « Arrêter » pendant le téléchargement.
     */
    static File download(File dir, Spec spec, Progress progress, BooleanSupplier cancelled) throws IOException {
        File file = new File(dir, spec.file);
        if (file.isFile() && file.length() > 0) {
            progress.on(file.length(), file.length(), true);
            return file;
        }
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("dossier " + dir);
        File part = new File(dir, spec.file + ".part");
        HttpURLConnection c = (HttpURLConnection) new URL(spec.url).openConnection();
        c.setConnectTimeout(30_000);
        c.setReadTimeout(60_000);
        c.setInstanceFollowRedirects(true);
        try {
            int code = c.getResponseCode();
            if (code != 200) throw new IOException("téléchargement du modèle : HTTP " + code);
            long total = c.getContentLengthLong();
            long loaded = 0;
            long shown = 0;
            byte[] buf = new byte[256 * 1024];
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part)) {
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
            if (total > 0 && loaded != total) throw new IOException("téléchargement incomplet : " + loaded + " sur " + total);
            if (!part.renameTo(file)) throw new IOException("renommage de " + part);
            progress.on(loaded, Math.max(total, loaded), false);
            return file;
        } catch (IOException | RuntimeException e) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            throw e;
        } finally {
            c.disconnect();
        }
    }
}
