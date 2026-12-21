package io.github.daviddza.twinpics;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Les versions de l'interface gardées sur le téléphone (0.15, docs/ARCHITECTURE.md § 2.4) : celle livrée dans l'appli, et
 * celles téléchargées depuis le site. Code pur (ni Android ni réseau), essayé par WebVersionsTest ; WebUpdatePlugin s'en sert.
 *
 * Dans `dir` : un dossier complet par version, nommé par son numéro (`build`), `<build>.part` pendant le
 * téléchargement, et `state.json`. Une version n'est utilisée qu'entière et vérifiée (SHA-256 de chaque fichier), et
 * n'est adoptée que lorsque la page a confirmé qu'elle marche ; sinon la précédente revient, et elle n'est plus proposée.
 */
final class WebVersions {

    /** Fichiers d'une version, par leur chemin : le site, ou ceux livrés dans l'appli. */
    interface Source {
        InputStream open(String path) throws IOException;
    }

    /** Ce que donne une recherche de nouvelle version. */
    enum Found { NOTHING, READY, NEEDS_STORE }

    /** Liste des fichiers d'une version (scripts/phone-manifest.mjs). */
    static final String MANIFEST = "phone.json";
    private static final String STATE = "state.json";
    private static final String PART = ".part";
    /** Ouvertures sans confirmation de la page avant de revenir à la version précédente. */
    private static final int MAX_TRIES = 2;
    private static final int MAX_BAD = 10;

    static final class Release {

        final long build;
        final String version;
        /** Fonctions natives dont la page a besoin (`androidShell` de package.json). */
        final int shell;
        /** Chemin → SHA-256. */
        final Map<String, String> files = new HashMap<>();
        final String json;

        Release(String json) throws IOException {
            this.json = json;
            try {
                JSONObject o = new JSONObject(json);
                build = o.getLong("build");
                version = o.getString("version");
                shell = o.getInt("shell");
                JSONArray list = o.getJSONArray("files");
                for (int i = 0; i < list.length(); i++) {
                    JSONObject f = list.getJSONObject(i);
                    String path = f.getString("path");
                    if (path.isEmpty() || path.startsWith("/") || path.contains("..") || path.contains("\\") || path.contains(":")) {
                        throw new IOException("chemin refusé : " + path);
                    }
                    files.put(path, f.getString("sha256"));
                }
            } catch (JSONException e) {
                throw new IOException("liste des fichiers illisible : " + e.getMessage());
            }
            if (build <= 0 || !files.containsKey("index.html")) throw new IOException("liste des fichiers incomplète");
        }
    }

    /** 0 : pas de version ; `current` à 0 : celle livrée dans l'appli. */
    private static final class State {

        long current;
        long previous;
        long next;
        boolean confirmed = true;
        int tries;
        final List<Long> bad = new ArrayList<>();
    }

    private final File dir;
    private final Release embedded;
    private final Source embeddedFiles;
    private State state;

    WebVersions(File dir, Source embeddedFiles) throws IOException {
        this.dir = dir;
        this.embeddedFiles = embeddedFiles;
        try (InputStream in = embeddedFiles.open(MANIFEST)) {
            embedded = new Release(readText(in));
        }
        state = readState();
    }

    /** À l'ouverture de l'appli : le dossier à afficher (null : l'interface livrée dans l'appli). */
    synchronized File start() {
        if (state.next != 0) {
            activateNext();
        } else if (!state.confirmed) {
            if (state.tries >= MAX_TRIES) giveUp();
            else state.tries++;
        }
        // Nouvelle appli installée depuis (elle livre une interface plus récente), ou dossier abîmé.
        if (state.current != 0 && !usable(state.current)) backToEmbedded();
        clean();
        save();
        return folder();
    }

    /** La page marche : la version est adoptée. */
    synchronized void confirm() {
        if (state.confirmed) return;
        state.confirmed = true;
        state.tries = 0;
        save();
    }

    synchronized boolean confirmed() {
        return state.confirmed;
    }

    /** La page ne s'ouvre pas : retour à la version précédente. Rend le dossier à afficher. */
    synchronized File rollback() {
        if (!state.confirmed) {
            giveUp();
            save();
        }
        return folder();
    }

    /** Passe tout de suite à la version prête, s'il y en a une. Rend le dossier à afficher. */
    synchronized File apply() {
        if (state.next != 0) {
            activateNext();
            save();
        }
        return folder();
    }

    synchronized boolean ready() {
        return state.next != 0;
    }

    /** Version affichée. */
    synchronized Release running() {
        if (state.current == 0) return embedded;
        try {
            return manifest(state.current);
        } catch (IOException e) {
            return embedded;
        }
    }

    /**
     * Cherche une version plus récente et la télécharge. Les fichiers inchangés sont copiés du téléphone, un téléchargement
     * coupé reprend aux fichiers manquants. Une erreur (réseau, site en cours de publication) : rien ne change.
     */
    Found check(Source site) throws IOException {
        Release release;
        try (InputStream in = site.open(MANIFEST)) {
            release = new Release(readText(in));
        }
        Release running = running();
        synchronized (this) {
            if (release.build <= running.build || state.bad.contains(release.build) || release.files.equals(running.files)) {
                return state.next != 0 ? Found.READY : Found.NOTHING;
            }
            if (release.shell > embedded.shell) return Found.NEEDS_STORE;
            if (state.next == release.build) return Found.READY;
        }
        File part = new File(dir, release.build + PART);
        for (File f : list(dir)) if (f.getName().endsWith(PART) && !f.equals(part)) delete(f);
        for (Map.Entry<String, String> f : release.files.entrySet()) fetch(f.getKey(), f.getValue(), part, running, site);
        write(new File(part, MANIFEST), release.json);
        synchronized (this) {
            File done = new File(dir, String.valueOf(release.build));
            delete(done);
            Files.move(part.toPath(), done.toPath());
            long old = state.next;
            state.next = release.build;
            save();
            if (old != 0) delete(new File(dir, String.valueOf(old)));
        }
        return Found.READY;
    }

    private void fetch(String path, String sha, File part, Release running, Source site) throws IOException {
        File out = new File(part, path);
        if (out.isFile() && sha.equals(sha256(out))) return;
        if (sha.equals(running.files.get(path))) {
            try (InputStream in = openRunning(running, path)) {
                if (sha.equals(copy(in, out))) return;
            } catch (IOException e) {
                // Copie impossible : le site prend le relais.
            }
        }
        try (InputStream in = site.open(path)) {
            if (sha.equals(copy(in, out))) return;
        }
        delete(out);
        throw new IOException("fichier différent de la liste : " + path);
    }

    private InputStream openRunning(Release running, String path) throws IOException {
        if (running == embedded) return embeddedFiles.open(path);
        return new FileInputStream(new File(new File(dir, String.valueOf(running.build)), path));
    }

    private void activateNext() {
        long next = state.next;
        state.next = 0;
        if (!usable(next)) return;
        // Une version jamais confirmée ne sert pas de secours : on garde celle d'avant.
        if (state.confirmed) state.previous = state.current;
        state.current = next;
        state.confirmed = false;
        state.tries = 1;
    }

    private void giveUp() {
        state.bad.add(state.current);
        if (state.bad.size() > MAX_BAD) state.bad.remove(0);
        state.current = state.previous != 0 && usable(state.previous) ? state.previous : 0;
        state.previous = 0;
        state.confirmed = true;
        state.tries = 0;
    }

    private void backToEmbedded() {
        state.current = 0;
        state.previous = 0;
        state.confirmed = true;
        state.tries = 0;
    }

    /** Entière, et plus récente que l'interface livrée dans l'appli. */
    private boolean usable(long build) {
        File f = new File(dir, String.valueOf(build));
        return build > embedded.build && new File(f, "index.html").isFile() && new File(f, MANIFEST).isFile();
    }

    private File folder() {
        return state.current == 0 ? null : new File(dir, String.valueOf(state.current));
    }

    private Release manifest(long build) throws IOException {
        try (InputStream in = new FileInputStream(new File(new File(dir, String.valueOf(build)), MANIFEST))) {
            return new Release(readText(in));
        }
    }

    /** Efface les versions qui ne servent plus ; un téléchargement commencé est gardé, pour le reprendre. */
    private void clean() {
        for (File f : list(dir)) {
            String name = f.getName();
            if (name.equals(STATE) || name.endsWith(PART)) continue;
            if (!name.equals(String.valueOf(state.current)) && !name.equals(String.valueOf(state.previous))) delete(f);
        }
    }

    private State readState() {
        State s = new State();
        try (InputStream in = new FileInputStream(new File(dir, STATE))) {
            JSONObject o = new JSONObject(readText(in));
            s.current = o.getLong("current");
            s.previous = o.getLong("previous");
            s.next = o.getLong("next");
            s.confirmed = o.getBoolean("confirmed");
            s.tries = o.getInt("tries");
            JSONArray bad = o.getJSONArray("bad");
            for (int i = 0; i < bad.length(); i++) s.bad.add(bad.getLong(i));
            return s;
        } catch (IOException | JSONException e) {
            // Première ouverture, ou état illisible : l'interface livrée dans l'appli.
            return new State();
        }
    }

    private void save() {
        try {
            JSONObject o = new JSONObject();
            o.put("current", state.current);
            o.put("previous", state.previous);
            o.put("next", state.next);
            o.put("confirmed", state.confirmed);
            o.put("tries", state.tries);
            o.put("bad", new JSONArray(state.bad));
            File tmp = new File(dir, STATE + PART);
            write(tmp, o.toString());
            Files.move(tmp.toPath(), new File(dir, STATE).toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException | JSONException e) {
            // Pas de place : la version affichée reste bonne pour cette fois.
        }
    }

    private static File[] list(File dir) {
        File[] files = dir.listFiles();
        return files == null ? new File[0] : files;
    }

    private static void delete(File f) {
        for (File child : list(f)) delete(child);
        f.delete();
    }

    private static String readText(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        pump(in, out, null);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private static void write(File f, String text) throws IOException {
        f.getParentFile().mkdirs();
        try (OutputStream out = new FileOutputStream(f)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    /** Copie un fichier et rend son SHA-256. */
    private static String copy(InputStream in, File to) throws IOException {
        to.getParentFile().mkdirs();
        MessageDigest digest = digest();
        try (OutputStream out = new FileOutputStream(to)) {
            pump(in, out, digest);
        }
        return hex(digest);
    }

    private static String sha256(File f) throws IOException {
        MessageDigest digest = digest();
        try (InputStream in = new FileInputStream(f)) {
            pump(in, null, digest);
        }
        return hex(digest);
    }

    private static void pump(InputStream in, OutputStream out, MessageDigest digest) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        for (int n; (n = in.read(buffer)) != -1; ) {
            if (out != null) out.write(buffer, 0, n);
            if (digest != null) digest.update(buffer, 0, n);
        }
    }

    private static MessageDigest digest() throws IOException {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    private static String hex(MessageDigest digest) {
        StringBuilder s = new StringBuilder();
        for (byte b : digest.digest()) s.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return s.toString();
    }
}
