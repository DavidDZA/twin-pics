package io.github.daviddza.twinpics;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** Mises à jour de l'interface : téléchargement, adoption, retour en arrière. */
public class WebVersionsTest {

    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    /** Un site : ses fichiers, et ce qui lui a été demandé. */
    private static class Site implements WebVersions.Source {

        final Map<String, String> files = new TreeMap<>();
        final List<String> asked = new ArrayList<>();
        String broken;

        Site(long build, int shell, String... pairs) throws Exception {
            StringBuilder list = new StringBuilder();
            for (int i = 0; i < pairs.length; i += 2) {
                files.put(pairs[i], pairs[i + 1]);
                if (i > 0) list.append(',');
                list.append("{\"path\":\"").append(pairs[i]).append("\",\"sha256\":\"").append(sha(pairs[i + 1])).append("\",\"size\":1}");
            }
            files.put("phone.json", "{\"version\":\"0." + build + "\",\"build\":" + build + ",\"shell\":" + shell + ",\"files\":[" + list + "]}");
        }

        @Override
        public ByteArrayInputStream open(String path) throws IOException {
            asked.add(path);
            if (path.equals(broken)) throw new IOException("réseau coupé");
            String text = files.get(path);
            if (text == null) throw new FileNotFoundException(path);
            return new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String sha(String text) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8))) s.append(String.format("%02x", b));
        return s.toString();
    }

    private Site app;

    @Before
    public void app() throws Exception {
        app = site(100, "un");
    }

    private static Site site(long build, String page) throws Exception {
        return new Site(build, 1, "index.html", page, "assets/moteur.wasm", "gros");
    }

    /** L'appli rouverte : tout est relu du dossier. */
    private WebVersions open() throws IOException {
        return new WebVersions(tmp.getRoot(), app);
    }

    private static String page(File folder) throws IOException {
        return new String(Files.readAllBytes(new File(folder, "index.html").toPath()), StandardCharsets.UTF_8);
    }

    /** Télécharge une version, rouvre l'appli et confirme. */
    private void install(Site site) throws IOException {
        assertEquals(WebVersions.Found.READY, open().check(site));
        WebVersions v = open();
        v.start();
        v.confirm();
    }

    @Test
    public void premiereOuvertureInterfaceLivree() throws Exception {
        WebVersions v = open();
        assertNull(v.start());
        assertTrue(v.confirmed());
        assertFalse(v.ready());
        assertEquals(WebVersions.Found.NOTHING, v.check(site(100, "un")));
    }

    @Test
    public void nouvelleVersionAuLancementSuivant() throws Exception {
        Site site = site(200, "deux");
        WebVersions v = open();
        assertNull(v.start());
        assertEquals(WebVersions.Found.READY, v.check(site));
        // Le gros fichier, inchangé, n'est pas retéléchargé.
        assertFalse(site.asked.contains("assets/moteur.wasm"));
        assertTrue(v.ready());

        v = open();
        File folder = v.start();
        assertEquals("deux", page(folder));
        assertEquals("gros", new String(Files.readAllBytes(new File(folder, "assets/moteur.wasm").toPath()), StandardCharsets.UTF_8));
        assertFalse(v.confirmed());
        v.confirm();
        assertEquals("deux", page(open().start()));
        assertEquals(WebVersions.Found.NOTHING, open().check(site));
    }

    @Test
    public void toutDeSuite() throws Exception {
        WebVersions v = open();
        v.start();
        v.check(site(200, "deux"));
        assertEquals("deux", page(v.apply()));
        assertFalse(v.ready());
    }

    @Test
    public void pageQuiNeSOuvrePas() throws Exception {
        install(site(200, "deux"));
        WebVersions v = open();
        v.start();
        v.check(site(300, "cassée"));
        assertEquals("cassée", page(v.apply()));
        assertEquals("deux", page(v.rollback()));
        // Plus proposée ; la suivante, si.
        assertEquals(WebVersions.Found.NOTHING, v.check(site(300, "cassée")));
        assertEquals("deux", page(open().start()));
        assertEquals(WebVersions.Found.READY, v.check(site(400, "réparée")));
    }

    @Test
    public void appliQuiPlanteAvantDeConfirmer() throws Exception {
        open().check(site(200, "cassée"));
        assertEquals("cassée", page(open().start()));
        assertEquals("cassée", page(open().start()));
        assertNull(open().start());
        assertNull(open().start());
    }

    @Test
    public void versionConfirmeeGardee() throws Exception {
        install(site(200, "deux"));
        for (int i = 0; i < 4; i++) assertEquals("deux", page(open().start()));
        WebVersions v = open();
        v.start();
        assertEquals("deux", page(v.rollback()));
    }

    @Test
    public void telechargementCoupePuisRepris() throws Exception {
        Site site = new Site(200, 1, "a.js", "a", "index.html", "deux", "z.js", "z");
        site.broken = "z.js";
        WebVersions v = open();
        v.start();
        try {
            v.check(site);
            fail("réseau coupé attendu");
        } catch (IOException e) {
            assertFalse(v.ready());
        }
        assertNull(open().start());
        site.broken = null;
        site.asked.clear();
        assertEquals(WebVersions.Found.READY, open().check(site));
        // Au plus ce qui manquait (l'ordre des fichiers n'est pas fixé), toujours « z.js ».
        assertTrue(site.asked.contains("z.js"));
        assertEquals("deux", page(open().start()));
    }

    @Test
    public void siteEnCoursDePublication() throws Exception {
        Site site = site(200, "deux");
        site.files.put("index.html", "trois");
        WebVersions v = open();
        v.start();
        try {
            v.check(site);
            fail("fichier différent de la liste");
        } catch (IOException e) {
            assertFalse(v.ready());
        }
        site.files.put("index.html", "deux");
        assertEquals(WebVersions.Found.READY, v.check(site));
    }

    @Test
    public void nouvelleAppliPlusRecente() throws Exception {
        install(site(200, "deux"));
        app = site(300, "trois");
        assertNull(open().start());
        assertEquals(WebVersions.Found.NOTHING, open().check(site(200, "deux")));
        // L'ancien dossier est effacé.
        assertFalse(new File(tmp.getRoot(), "200").exists());
    }

    @Test
    public void besoinDUneAppliPlusRecente() throws Exception {
        WebVersions v = open();
        v.start();
        assertEquals(WebVersions.Found.NEEDS_STORE, v.check(new Site(200, 2, "index.html", "deux")));
        assertFalse(v.ready());
    }

    @Test
    public void memesFichiersRienAFaire() throws Exception {
        WebVersions v = open();
        v.start();
        assertEquals(WebVersions.Found.NOTHING, v.check(site(200, "un")));
    }

    @Test
    public void dossierAbime() throws Exception {
        install(site(200, "deux"));
        assertTrue(new File(tmp.getRoot(), "200/index.html").delete());
        assertNull(open().start());
        Files.write(new File(tmp.getRoot(), "state.json").toPath(), "abc".getBytes(StandardCharsets.UTF_8));
        assertNull(open().start());
    }

    @Test
    public void cheminsDangereuxRefuses() throws Exception {
        for (String path : new String[] { "../x", "/x", "a/../../x", "c:x" }) {
            try {
                open().check(new Site(200, 1, "index.html", "deux", path, "x"));
                fail(path);
            } catch (IOException e) {
                assertTrue(e.getMessage().contains("chemin refusé"));
            }
        }
    }
}
