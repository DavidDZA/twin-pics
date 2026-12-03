package io.github.daviddza.twinpics;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.view.WindowManager;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.json.JSONException;

/** La galerie, pour l'interface (src/platform/android.ts). Une seule question d'Android à la fois. */
@CapacitorPlugin(name = "Gallery")
public class GalleryPlugin extends Plugin {

    private ActivityResultLauncher<String[]> askAccess;
    private ActivityResultLauncher<IntentSenderRequest> askTrash;
    private PluginCall accessCall;
    private PluginCall trashCall;
    private JSArray missing = new JSArray();

    @Override
    public void load() {
        askAccess = bridge.registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), results -> {
            PluginCall call = accessCall;
            accessCall = null;
            if (call != null) call.resolve(accessResult());
        });
        askTrash = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call = trashCall;
            trashCall = null;
            if (call != null) call.resolve(trashResult(result.getResultCode() != Activity.RESULT_OK));
        });
    }

    private JSObject accessResult() {
        JSObject out = new JSObject();
        out.put("access", Gallery.access(getContext()));
        return out;
    }

    private JSObject trashResult(boolean cancelled) {
        JSObject out = new JSObject();
        out.put("cancelled", cancelled);
        out.put("missing", missing);
        return out;
    }

    @PluginMethod
    public void access(PluginCall call) {
        call.resolve(accessResult());
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (accessCall != null) {
                call.reject("busy");
                return;
            }
            accessCall = call;
            askAccess.launch(Gallery.permissions());
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSArray photos = new JSArray();
        try {
            for (Gallery.Photo p : Gallery.list(getContext())) {
                JSObject o = new JSObject();
                o.put("id", p.id);
                o.put("path", p.path);
                o.put("size", p.size);
                o.put("lastModified", p.lastModified);
                photos.put(o);
            }
        } catch (RuntimeException e) {
            call.reject(String.valueOf(e.getMessage()));
            return;
        }
        JSObject out = new JSObject();
        out.put("photos", photos);
        call.resolve(out);
    }

    /** Met des photos à la corbeille du téléphone (trashed) ou les en sort : Android demande confirmation. */
    @PluginMethod
    public void trash(PluginCall call) {
        boolean trashed = Boolean.TRUE.equals(call.getBoolean("trashed", true));
        List<Long> ids = new ArrayList<>();
        JSArray gone = new JSArray();
        try {
            JSArray asked = call.getArray("ids", new JSArray());
            for (int i = 0; i < asked.length(); i++) ids.add(asked.getLong(i));
            if (trashed) {
                Set<Long> here = Gallery.existing(getContext(), ids);
                for (Long id : ids) if (!here.contains(id)) gone.put(id.longValue());
                ids.removeIf(id -> !here.contains(id));
            }
        } catch (JSONException | RuntimeException e) {
            call.reject(String.valueOf(e.getMessage()));
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (trashCall != null) {
                call.reject("busy");
                return;
            }
            missing = gone;
            if (ids.isEmpty()) {
                call.resolve(trashResult(false));
                return;
            }
            try {
                trashCall = call;
                askTrash.launch(new IntentSenderRequest.Builder(Gallery.trashRequest(getContext(), ids, trashed).getIntentSender()).build());
            } catch (RuntimeException e) {
                trashCall = null;
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    /** Écran allumé pendant l'analyse : éteint, Android mettrait la page en pause. */
    /** L'appli est à l'écran (sinon, « Analyse terminée » s'affiche en notification). */
    private boolean resumed = true;
    /** La notification a déjà été demandée (Android 13 et plus) : une fois suffit. */
    private static final String ASKED_NOTIFICATIONS = "notifications-asked";

    @Override
    protected void handleOnResume() {
        resumed = true;
        AnalysisService.clearFinished(getContext());
    }

    @Override
    protected void handleOnPause() {
        resumed = false;
    }

    /**
     * Début d'une analyse (0.13.2) : service au premier plan et sa notification (`AnalysisService`) ; l'analyse continue
     * écran éteint ou dans une autre appli. Android 13 et plus : la permission des notifications est demandée une fois
     * (refusée : le service marche quand même, sa notification est seulement cachée). Service refusé par Android :
     * l'écran reste allumé, comme avant la 0.13.2.
     */
    @PluginMethod
    public void backgroundStart(PluginCall call) {
        Activity activity = getActivity();
        if (Build.VERSION.SDK_INT >= 33
            && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            SharedPreferences prefs = getContext().getSharedPreferences("gallery", Context.MODE_PRIVATE);
            if (!prefs.getBoolean(ASKED_NOTIFICATIONS, false)) {
                prefs.edit().putBoolean(ASKED_NOTIFICATIONS, true).apply();
                ActivityCompat.requestPermissions(activity, new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7);
            }
        }
        try {
            AnalysisService.start(getContext(), call.getString("channel", ""), call.getString("title", ""), call.getString("text", ""));
        } catch (RuntimeException e) {
            activity.runOnUiThread(() -> activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
        }
        call.resolve();
    }

    @PluginMethod
    public void backgroundProgress(PluginCall call) {
        AnalysisService.progress(getContext(), call.getString("text", ""), call.getInt("done", 0), call.getInt("total", 0));
        call.resolve();
    }

    /** Fin de l'analyse : service arrêté ; « Analyse terminée » (`title`, `text`) si l'appli n'est pas à l'écran. */
    @PluginMethod
    public void backgroundStop(PluginCall call) {
        AnalysisService.stop();
        Activity activity = getActivity();
        activity.runOnUiThread(() -> activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
        String title = call.getString("title");
        if (title != null && !resumed) AnalysisService.finished(getContext(), title, call.getString("text", ""));
        call.resolve();
    }

    /** Les réglages d'Android pour l'appli (autorisation refusée : Android ne la redemande plus). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Uri uri = Uri.fromParts("package", getContext().getPackageName(), null);
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri));
        call.resolve();
    }
}
