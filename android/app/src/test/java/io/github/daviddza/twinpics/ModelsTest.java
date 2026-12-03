package io.github.daviddza.twinpics;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.FloatBuffer;
import java.nio.file.Files;
import org.junit.Test;

/**
 * Le moteur natif (`Models`) : la photo présentée aux modèles comme le fait Transformers.js dans la page (carré central,
 * couleurs, normalisation), le vecteur, le modèle gardé sur le téléphone. Lancés par `./gradlew testDebugUnitTest`
 * (GitHub Actions, workflow « Appli Android »).
 */
public class ModelsTest {

    /** Carré RVB `side` × `side` dont chaque pixel dit sa place : rouge = x, vert = y, bleu = 200. */
    private static byte[] ramp(int side) {
        byte[] rgb = new byte[side * side * 3];
        for (int y = 0; y < side; y++) {
            for (int x = 0; x < side; x++) {
                int i = (y * side + x) * 3;
                rgb[i] = (byte) x;
                rgb[i + 1] = (byte) y;
                rgb[i + 2] = (byte) 200;
            }
        }
        return rgb;
    }

    @Test
    public void dinoGardeLeCarreCentralDe224EtNormaliseCommeImageNet() {
        float[] t = Models.tensor(Models.DINO, ramp(256), 256);
        assertEquals(3 * 224 * 224, t.length);
        int plane = 224 * 224;
        // Premier pixel du carré central : (16, 16) dans l'image de 256 px.
        assertEquals((16 / 255f - 0.485f) / 0.229f, t[0], 1e-5);
        assertEquals((16 / 255f - 0.456f) / 0.224f, t[plane], 1e-5);
        assertEquals((200 / 255f - 0.406f) / 0.225f, t[2 * plane], 1e-5);
        // Dernier pixel : (239, 239).
        assertEquals((239 / 255f - 0.485f) / 0.229f, t[plane - 1], 1e-5);
        // Rangé ligne par ligne : le pixel suivant est à droite.
        assertEquals((17 / 255f - 0.485f) / 0.229f, t[1], 1e-5);
        assertEquals((16 / 255f - 0.456f) / 0.224f, t[plane + 1], 1e-5);
    }

    @Test
    public void mobileclipPrendToutLeCarreSansNormalisation() {
        float[] t = Models.tensor(Models.CLIP, ramp(256), 256);
        int plane = 256 * 256;
        assertEquals(3 * plane, t.length);
        assertEquals(0f, t[0], 0);
        assertEquals(255 / 255f, t[255], 1e-6);
        assertEquals(1 / 255f, t[plane + 256], 1e-6); // vert de la deuxième ligne
        assertEquals(200 / 255f, t[2 * plane + 12345], 1e-6);
    }

    @Test
    public void octetsLusSansSigne() {
        byte[] white = new byte[256 * 256 * 3];
        java.util.Arrays.fill(white, (byte) 255);
        assertEquals(1f, Models.tensor(Models.CLIP, white, 256)[0], 1e-6);
    }

    @Test
    public void imageDeMauvaiseTailleRefusee() {
        assertThrows(IllegalArgumentException.class, () -> Models.tensor(Models.DINO, new byte[10], 256));
        assertThrows(IllegalArgumentException.class, () -> Models.tensor(Models.CLIP, ramp(200), 200));
    }

    @Test
    public void vecteurPremierJetonRameneALongueur1() {
        // [1, 2 jetons, 2] : le premier jeton seulement.
        float[] v = Models.vector(FloatBuffer.wrap(new float[] { 3, 4, 100, 100 }), 2);
        assertArrayEquals(new float[] { 0.6f, 0.8f }, v, 1e-6f);
        assertArrayEquals(new float[] { 0, 0 }, Models.vector(FloatBuffer.wrap(new float[] { 0, 0 }), 2), 0);
        assertThrows(IllegalStateException.class, () -> Models.vector(FloatBuffer.wrap(new float[] { 1 }), 2));
    }

    @Test
    public void modeles() {
        assertSame(Models.DINO, Models.spec("dino"));
        assertSame(Models.CLIP, Models.spec("clip"));
        assertNull(Models.spec("autre"));
        assertEquals(384, Models.DINO.dim);
        assertEquals(512, Models.CLIP.dim);
        assertTrue(Models.DINO.url.endsWith("/onnx/model_quantized.onnx"));
        assertTrue(Models.CLIP.url.endsWith("/onnx/vision_model.onnx"));
    }

    @Test
    public void filsDeCalcul() {
        // 1 très rapide, 3 rapides, 4 lents (haut de gamme) : les 4 rapides (4 × 870 contre 8 × 380).
        assertEquals(4, Models.threads(new long[] { 380, 380, 380, 380, 870, 870, 870, 1024 }));
        // 2 rapides, 6 lents (milieu de gamme) : les lents comptent (6 × 400 contre 2 × 1024).
        assertEquals(6, Models.threads(new long[] { 400, 400, 400, 400, 400, 400, 1024, 1024 }));
        // Fréquences maximales (en kHz) au lieu de cpu_capacity : même raisonnement.
        assertEquals(4, Models.threads(new long[] { 1800000, 1800000, 1800000, 1800000, 2800000, 2800000, 2800000, 2800000 }));
        // Tous pareils, ou vitesse inconnue : tous, 6 au plus.
        assertEquals(4, Models.threads(new long[] { 1024, 1024, 1024, 1024 }));
        assertEquals(6, Models.threads(new long[8]));
        assertEquals(1, Models.threads(new long[1]));
        assertEquals(1, Models.threads(new long[0]));
        // Un cœur de plus seulement s'il fait gagner 10 % : 3 × 700 = 2 100, à peine plus que 2 × 1 024.
        assertEquals(2, Models.threads(new long[] { 700, 1024, 1024 }));
    }

    @Test
    public void vitesseDesCoeurs() throws Exception {
        File cpus = Files.createTempDirectory("cpu").toFile();
        long[] capacity = { 400, 400, 1024 };
        for (int i = 0; i < 3; i++) {
            File cpu = new File(cpus, "cpu" + i + "/cpufreq");
            assertTrue(cpu.mkdirs());
            write(new File(cpu, "cpuinfo_max_freq"), "2000000\n");
            write(new File(cpu.getParentFile(), "cpu_capacity"), capacity[i] + "\n");
        }
        assertArrayEquals(capacity, Models.speeds(cpus, 3));
        // Un cœur sans cpu_capacity : les fréquences maximales.
        assertTrue(new File(cpus, "cpu1/cpu_capacity").delete());
        assertArrayEquals(new long[] { 2000000, 2000000, 2000000 }, Models.speeds(cpus, 3));
        // Rien de lisible : inconnu (0).
        assertArrayEquals(new long[4], Models.speeds(cpus, 4));
    }

    private static void write(File file, String text) throws Exception {
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(text.getBytes("UTF-8"));
        }
    }

    @Test
    public void modeleDejaSurLeTelephoneJamaisRetelecharge() throws Exception {
        File dir = Files.createTempDirectory("modeles").toFile();
        File file = new File(dir, Models.DINO.file);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(new byte[1234]);
        }
        long[] seen = new long[3];
        File got = Models.download(dir, Models.DINO, (loaded, total, cached) -> {
            seen[0] = loaded;
            seen[1] = total;
            seen[2] = cached ? 1 : 0;
        }, () -> false);
        assertEquals(file, got);
        assertArrayEquals(new long[] { 1234, 1234, 1 }, seen);
    }
}
