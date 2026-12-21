package io.github.daviddza.twinpics;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * L'interface mise à jour depuis le site (0.15, docs/ARCHITECTURE.md § 2.4) : à l'ouverture et au retour dans l'appli, la
 * nouvelle version du site est téléchargée, puis utilisée au lancement suivant, ou tout de suite (« Mettre à jour »).
 * L'adresse de la page (https://localhost) ne change pas : l'analyse, le tri et les stats restent.
 */
@CapacitorPlugin(name = "WebUpdate")
public class WebUpdatePlugin extends Plugin {

    /** Page pas encore confirmée au bout de ce temps, appli à l'écran : retour à la version précédente. */
    private static final long CONFIRM_MS = 30_000;
    private static final long CHECK_EVERY_MS = 60_000;
    /** Essais (appli de débogage seulement) : adresse d'un faux site. */
    private static final String TEST_SITE = "web-update";

    private static WebVersions versions;
    private static String testSite;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private boolean resumed = true;
    private boolean needsStore;
    private long lastCheck;

    /** Le dossier à afficher à l'ouverture ; null : l'interface livrée dans l'appli. */
    static File start(Activity activity) {
        if (debuggable(activity)) testSite = activity.getIntent().getStringExtra(TEST_SITE);
        try {
            if (versions == null) {
                Context app = activity.getApplicationContext();
                File dir = new File(app.getFilesDir(), "web");
                dir.mkdirs();
                versions = new WebVersions(dir, path -> app.getAssets().open("public/" + path));
            }
            return versions.start();
        } catch (IOException e) {
            Logger.error("Interface livrée dans l'appli sans liste de fichiers", e);
            return null;
        }
    }

    private static boolean debuggable(Context context) {
        return (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    @Override
    public void load() {
        watch();
        check();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (debuggable(getContext()) && intent.hasExtra(TEST_SITE)) testSite = intent.getStringExtra(TEST_SITE);
    }

    @Override
    protected void handleOnResume() {
        resumed = true;
        check();
    }

    @Override
    protected void handleOnPause() {
        resumed = false;
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacksAndMessages(null);
        worker.shutdown();
    }

    /** `ready` : une version est prête ; `store` : la nouvelle a besoin d'une appli plus récente (Play Store). */
    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    private JSObject status() {
        JSObject out = new JSObject();
        out.put("ready", versions != null && versions.ready());
        out.put("store", needsStore);
        return out;
    }

    /** La page s'est ouverte et lit sa base. */
    @PluginMethod
    public void confirm(PluginCall call) {
        if (versions != null) versions.confirm();
        call.resolve();
    }

    @PluginMethod
    public void apply(PluginCall call) {
        call.resolve();
        if (versions == null || !versions.ready()) return;
        show(versions.apply());
        watch();
    }

    private void show(File folder) {
        if (folder == null) bridge.setServerAssetPath("public");
        else bridge.setServerBasePath(folder.getPath());
    }

    private void watch() {
        main.removeCallbacksAndMessages(null);
        if (versions == null || versions.confirmed()) return;
        main.postDelayed(() -> {
            if (versions.confirmed()) return;
            // Page cachée : Android a pu la ralentir, on ne juge pas.
            if (resumed) show(versions.rollback());
            else watch();
        }, CONFIRM_MS);
    }

    private String site() {
        return debuggable(getContext()) ? testSite : getConfig().getString("site");
    }

    private void check() {
        String site = site();
        long now = System.currentTimeMillis();
        if (versions == null || site == null || Math.abs(now - lastCheck) < CHECK_EVERY_MS) return;
        lastCheck = now;
        worker.execute(() -> {
            try {
                WebVersions.Found found = versions.check(path -> open(site + path + "?t=" + now));
                needsStore = found == WebVersions.Found.NEEDS_STORE;
                if (found != WebVersions.Found.NOTHING) notifyListeners("change", status());
            } catch (IOException | RuntimeException e) {
                // Pas de réseau, site en cours de publication : la prochaine ouverture réessaie.
                Logger.warn("Mise à jour de l'interface : " + e);
            }
        });
    }

    private static InputStream open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15_000);
        c.setReadTimeout(30_000);
        c.setUseCaches(false);
        if (c.getResponseCode() != 200) {
            c.disconnect();
            throw new IOException("réponse " + c.getResponseCode() + " : " + url);
        }
        return c.getInputStream();
    }
}
