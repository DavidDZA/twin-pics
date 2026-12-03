package io.github.daviddza.twinpics;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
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
    public void versionsEssayees() {
        assertArrayEquals(new Models.Spec[] { Models.DINO, Models.DINO_FP32 }, Models.variants("dino"));
        assertArrayEquals(new Models.Spec[] { Models.CLIP }, Models.variants("clip"));
        assertEquals(0, Models.variants("autre").length);
        assertSame(Models.DINO_FP32, Models.spec("dino", "fp32"));
        assertSame(Models.DINO, Models.spec("dino", "q8"));
        assertNull(Models.spec("clip", "q8"));
        // Même préparation des photos pour les deux versions de DINOv2.
        assertEquals(Models.DINO.crop, Models.DINO_FP32.crop);
        assertArrayEquals(Models.DINO.mean, Models.DINO_FP32.mean, 0f);
        assertArrayEquals(Models.DINO.std, Models.DINO_FP32.std, 0f);
        assertEquals(Models.DINO.output, Models.DINO_FP32.output);
    }

    private static Models.Trial trial(String dtype, String engine, double ms, double cosine) {
        return new Models.Trial(dtype, engine, ms, cosine);
    }

    @Test
    public void choixDeLaFaconDeCalculer() {
        Models.Trial cpu = trial("q8", "cpu", 600, 1);
        // Plus rapide de plus de 10 %, même vecteur : choisi.
        assertSame(cpu, Models.choose(java.util.Arrays.asList(cpu, trial("q8", "xnnpack", 580, 1))));
        Models.Trial nnapi = trial("q8", "nnapi", 200, 0.999);
        assertSame(nnapi, Models.choose(java.util.Arrays.asList(cpu, trial("q8", "xnnpack", 580, 1), nnapi)));
        // Plus rapide mais vecteur différent (puce qui calcule mal) : refusé.
        assertSame(cpu, Models.choose(java.util.Arrays.asList(cpu, trial("q8", "nnapi", 100, 0.95))));
        // Échec (NNAPI absent…) : ignoré.
        assertSame(cpu, Models.choose(java.util.Arrays.asList(cpu, trial("q8", "nnapi", -1, 0))));
        // La version habituelle a échoué : le premier qui marche.
        Models.Trial fp32 = trial("fp32", "cpu", 900, 1);
        assertSame(fp32, Models.choose(java.util.Arrays.asList(trial("q8", "cpu", -1, 0), fp32)));
        // Rien ne marche.
        assertNull(Models.choose(java.util.Arrays.asList(trial("q8", "cpu", -1, 0))));
        assertEquals("q8/nnapi 100 ms (vecteur différent : 0.950)", trial("q8", "nnapi", 100, 0.95).toString());
        assertEquals("q8/xnnpack échec", trial("q8", "xnnpack", -1, 0).toString());
    }

    @Test
    public void choixGarde() {
        java.util.Map<String, Long> dims = new java.util.LinkedHashMap<>();
        dims.put("batch_size", 1L);
        dims.put("height", 224L);
        Models.Choice c = new Models.Choice("fp32", "xnnpack", dims);
        assertEquals("fp32|xnnpack|batch_size=1,height=224", c.toString());
        Models.Choice back = Models.Choice.parse(c.toString());
        assertEquals("fp32", back.dtype);
        assertEquals("xnnpack", back.engine);
        assertEquals(dims, back.dims);
        assertEquals(0, Models.Choice.parse("q8|cpu|").dims.size());
        assertNull(Models.Choice.parse(null));
        assertNull(Models.Choice.parse("q8|gpu|"));
        assertNull(Models.Choice.parse("q8|cpu|height=x"));
        assertNull(Models.Choice.parse("illisible"));
    }

    @Test
    public void taillesFixees() {
        java.util.Map<String, Long> dims = Models.fixedDims(new String[] { "batch_size", "num_channels", "height", "width" }, new long[] { -1, -1, -1, -1 }, 224);
        assertEquals(java.util.Arrays.asList("batch_size", "num_channels", "height", "width"), new java.util.ArrayList<>(dims.keySet()));
        assertEquals(java.util.Arrays.asList(1L, 3L, 224L, 224L), new java.util.ArrayList<>(dims.values()));
        // Dimensions déjà fixées ou sans nom : rien à faire.
        assertEquals(java.util.Collections.singletonMap("batch_size", 1L), Models.fixedDims(new String[] { "batch_size", "", "", "" }, new long[] { -1, 3, 256, 256 }, 256));
    }

    @Test
    public void imageEtRessemblance() {
        byte[] a = Models.testImage(256);
        assertEquals(256 * 256 * 3, a.length);
        assertArrayEquals(a, Models.testImage(256));
        java.util.Set<Byte> blues = new java.util.HashSet<>();
        for (int i = 2; i < a.length; i += 3) blues.add(a[i]);
        assertTrue("image variée", blues.size() > 50);
        assertEquals(1, Models.cosine(new float[] { 3, 4 }, new float[] { 6, 8 }), 1e-9);
        assertEquals(0, Models.cosine(new float[] { 1, 0 }, new float[] { 0, 1 }), 1e-9);
        assertEquals(0, Models.cosine(new float[] { 0, 0 }, new float[] { 1, 1 }), 1e-9);
        assertEquals(0, Models.cosine(new float[] { 1 }, new float[] { 1, 1 }), 1e-9);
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

    // ── 0.13.3 : téléchargement repris, journal des essais ───────────────────────────────────────────────────────

    /** Un petit serveur local qui sert `body` ; `ranges` : répond aux demandes de suite (`Range`) comme Hugging Face. */
    private static final class Server implements AutoCloseable {
        final java.net.ServerSocket socket;
        final java.util.List<String> asked = new java.util.concurrent.CopyOnWriteArrayList<>();
        final Thread thread;

        Server(byte[] body, boolean ranges) throws Exception {
            socket = new java.net.ServerSocket(0, 10, java.net.InetAddress.getByName("127.0.0.1"));
            thread = new Thread(() -> {
                while (!socket.isClosed()) {
                    try (java.net.Socket client = socket.accept()) {
                        java.io.BufferedReader in = new java.io.BufferedReader(new java.io.InputStreamReader(client.getInputStream(), "ISO-8859-1"));
                        String range = null;
                        for (String line = in.readLine(); line != null && !line.isEmpty(); line = in.readLine()) {
                            if (line.toLowerCase(java.util.Locale.ROOT).startsWith("range:")) range = line.substring(6).trim();
                        }
                        asked.add(range == null ? "tout" : range);
                        long from = 0;
                        if (ranges && range != null && range.startsWith("bytes=")) from = Long.parseLong(range.substring(6, range.indexOf('-')));
                        java.io.OutputStream out = client.getOutputStream();
                        if (from > 0 && from >= body.length) {
                            out.write("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes("ISO-8859-1"));
                            out.flush();
                            continue;
                        }
                        String head = (from > 0 ? "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes " + from + "-" + (body.length - 1) + "/" + body.length + "\r\n" : "HTTP/1.1 200 OK\r\n")
                            + "Content-Length: " + (body.length - from) + "\r\nConnection: close\r\n\r\n";
                        out.write(head.getBytes("ISO-8859-1"));
                        out.write(body, (int) from, (int) (body.length - from));
                        out.flush();
                    } catch (IOException e) {
                        // Client parti (« Arrêter ») ou serveur fermé.
                    }
                }
            });
            thread.setDaemon(true);
            thread.start();
        }

        String url() {
            return "http://127.0.0.1:" + socket.getLocalPort() + "/model.onnx";
        }

        @Override
        public void close() throws Exception {
            socket.close();
            thread.join(2000);
        }
    }

    private static byte[] body(int n) {
        byte[] b = new byte[n];
        for (int i = 0; i < n; i++) b[i] = (byte) (i * 31 + 7);
        return b;
    }

    @Test
    public void telechargementReprisOuIlSEtaitArrete() throws Exception {
        byte[] full = body(3_000_000);
        File dir = Files.createTempDirectory("reprise").toFile();
        // 1,2 Mo déjà là (« Arrêter », réseau coupé) : seule la suite est demandée.
        try (FileOutputStream out = new FileOutputStream(new File(dir, "m.onnx.part"))) {
            out.write(full, 0, 1_200_000);
        }
        try (Server s = new Server(full, true)) {
            java.util.List<Long> loaded = new java.util.ArrayList<>();
            long[] total = { 0 };
            File got = Models.download(dir, "m.onnx", s.url(), (l, t, cached) -> {
                loaded.add(l);
                total[0] = t;
            }, () -> false);
            assertArrayEquals(full, Files.readAllBytes(got.toPath()));
            assertEquals(java.util.Collections.singletonList("bytes=1200000-"), s.asked);
            // La barre repart de 1,2 Mo, pas de zéro, sur le bon total.
            assertEquals(Long.valueOf(1_200_000), loaded.get(0));
            assertEquals(3_000_000, total[0]);
            assertTrue(!new File(dir, "m.onnx.part").exists());
        }
    }

    @Test
    public void serveurSansRepriseOnRepartDeZero() throws Exception {
        byte[] full = body(2_000_000);
        File dir = Files.createTempDirectory("sans-reprise").toFile();
        try (FileOutputStream out = new FileOutputStream(new File(dir, "m.onnx.part"))) {
            out.write(new byte[500_000]);
        }
        try (Server s = new Server(full, false)) {
            File got = Models.download(dir, "m.onnx", s.url(), (l, t, c) -> {}, () -> false);
            assertArrayEquals(full, Files.readAllBytes(got.toPath()));
        }
    }

    @Test
    public void morceauPlusLongQueLeFichierEfface() throws Exception {
        byte[] full = body(1_000_000);
        File dir = Files.createTempDirectory("trop-long").toFile();
        try (FileOutputStream out = new FileOutputStream(new File(dir, "m.onnx.part"))) {
            out.write(new byte[1_500_000]);
        }
        try (Server s = new Server(full, true)) {
            File got = Models.download(dir, "m.onnx", s.url(), (l, t, c) -> {}, () -> false);
            assertArrayEquals(full, Files.readAllBytes(got.toPath()));
            assertEquals(java.util.Arrays.asList("bytes=1500000-", "tout"), s.asked);
        }
    }

    @Test
    public void arreterGardeLeMorceauTelecharge() throws Exception {
        byte[] full = body(3_000_000);
        File dir = Files.createTempDirectory("arret").toFile();
        try (Server s = new Server(full, true)) {
            long[] seen = { 0 };
            assertThrows(java.util.concurrent.CancellationException.class, () ->
                Models.download(dir, "m.onnx", s.url(), (l, t, c) -> seen[0] = l, () -> seen[0] >= 1_000_000));
            File part = new File(dir, "m.onnx.part");
            long kept = part.length();
            assertTrue("morceau gardé", kept >= 1_000_000 && kept < full.length);
            assertTrue(!new File(dir, "m.onnx").exists());
            File got = Models.download(dir, "m.onnx", s.url(), (l, t, c) -> {}, () -> false);
            assertArrayEquals(full, Files.readAllBytes(got.toPath()));
            assertEquals(java.util.Arrays.asList("tout", "bytes=" + kept + "-"), s.asked);
        }
    }

    @Test
    public void debutDUneReponsePartielle() {
        assertEquals(100, Models.rangeStart("bytes 100-999/1000"));
        assertEquals(0, Models.rangeStart("bytes 0-9/10"));
        assertEquals(-1, Models.rangeStart(null));
        assertEquals(-1, Models.rangeStart("items 1-2/3"));
        assertEquals(-1, Models.rangeStart("bytes x-9/10"));
    }

    @Test
    public void journalDesEssais() {
        Models.TrialLog log = new Models.TrialLog();
        log.add(trial("q8", "cpu", 438.5, 1));
        log.add(trial("q8", "xnnpack", Models.FAILED, 0));
        log.references.put("q8", new float[] { 0.6f, -0.8f });
        log.pending = "q8/nnapi";
        Models.TrialLog back = Models.TrialLog.parse(log.encode());
        assertEquals("q8/nnapi", back.pending);
        assertEquals(2, back.trials.size());
        assertEquals(438.5, back.get("q8", "cpu").ms, 0);
        assertEquals(1, back.get("q8", "cpu").cosine, 0);
        assertEquals(Models.FAILED, back.get("q8", "xnnpack").ms, 0);
        assertArrayEquals(new float[] { 0.6f, -0.8f }, back.references.get("q8"), 0f);
        // L'appli s'est arrêtée pendant l'essai de la puce d'IA : il compte comme un échec, on ne le refait pas.
        back.abandonPending();
        assertNull(back.pending);
        assertEquals(Models.BLOCKED, back.get("q8", "nnapi").ms, 0);
        assertEquals("q8/nnapi interrompu", back.get("q8", "nnapi").toString());
        // Le processeur seul (la référence) ne bloque pas : refait.
        Models.TrialLog cpu = new Models.TrialLog();
        cpu.pending = "fp32/cpu";
        cpu.abandonPending();
        assertNull(cpu.get("fp32", "cpu"));
        // Une version à refaire entièrement.
        back.forget("q8");
        assertEquals(0, back.trials.size());
        assertNull(back.references.get("q8"));
        // Rien, ou illisible : journal vide.
        assertEquals(0, Models.TrialLog.parse(null).trials.size());
        assertEquals(0, Models.TrialLog.parse("p=\nt=q8/cpu/x/1").trials.size());
        assertNull(Models.TrialLog.parse("p=").pending);
        assertEquals("q8/nnapi trop long", trial("q8", "nnapi", Models.TOO_LONG, 0).toString());
    }

    @Test
    public void essaisDansLOrdre() {
        // Le processeur seul d'abord (la référence), la puce d'IA en dernier (seule à pouvoir bloquer).
        assertEquals("cpu", Models.ENGINES[0]);
        assertEquals("nnapi", Models.ENGINES[Models.ENGINES.length - 1]);
        assertTrue(Models.TRIAL_LIMIT_MS >= 30_000);
    }
}
