package io.github.daviddza.twinpics;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OnnxValue;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtLoggingLevel;
import ai.onnxruntime.OrtSession;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.nio.FloatBuffer;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONException;

/**
 * Le moteur natif des modèles (0.13) : ONNX Runtime pour Android, hors de la WebView, qui ne calcule que sur un cœur par
 * modèle (pas d'isolation cross-origin ; docs/ARCHITECTURE.md § 3.6). Ici, plusieurs cœurs par modèle (`Models.threads`).
 *
 * Pour l'interface (`src/lib/nativeModel.ts`) : `load` télécharge le modèle la première fois (événements `progress`) et le
 * prépare ; `embed` calcule le vecteur d'une photo (carré RVB de 256 px, en base64) ; `release` libère un modèle et
 * coupe son téléchargement. Chaque modèle a sa file : une photo à la fois, calculée sur plusieurs cœurs.
 */
@CapacitorPlugin(name = "Models")
public class ModelsPlugin extends Plugin {

    private static final class Engine {
        final Models.Spec spec;
        final OrtSession session;
        final String input;
        final int threads;
        final ExecutorService queue = Executors.newSingleThreadExecutor();

        Engine(Models.Spec spec, File file) throws OrtException {
            this.spec = spec;
            this.threads = environment();
            OrtSession.SessionOptions options = new OrtSession.SessionOptions();
            // Les fils de calcul communs aux deux modèles (`environment`).
            options.disablePerSessionThreads();
            options.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            session = OrtEnvironment.getEnvironment().createSession(file.getPath(), options);
            input = session.getInputNames().iterator().next();
            // Premier passage à vide (comme dans la page) : le premier calcul prépare tout, il est bien plus long ; sans
            // lui, la première photo fausserait le temps par photo affiché.
            byte[] gray = new byte[Models.SIDE * Models.SIDE * 3];
            java.util.Arrays.fill(gray, (byte) 128);
            embed(gray, Models.SIDE);
        }

        float[] embed(byte[] rgb, int side) throws OrtException {
            float[] pixels = Models.tensor(spec, rgb, side);
            long[] shape = { 1, 3, spec.crop, spec.crop };
            OrtEnvironment env = OrtEnvironment.getEnvironment();
            try (
                OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(pixels), shape);
                OrtSession.Result result = session.run(Collections.singletonMap(input, tensor))
            ) {
                OnnxValue out = result.get(spec.output).orElse(result.get(0));
                return Models.vector(((OnnxTensor) out).getFloatBuffer(), spec.dim);
            }
        }

        /** Après le calcul en cours (la session ne doit jamais être fermée pendant un calcul). */
        void close() {
            try {
                queue.execute(() -> {
                    try {
                        session.close();
                    } catch (OrtException ignored) {
                        // Déjà fermée.
                    }
                });
            } catch (RejectedExecutionException ignored) {
                // Déjà fermé.
            }
            queue.shutdown();
        }
    }

    private static int sharedThreads;

    /**
     * ONNX Runtime, une fois pour toute l'appli : un seul groupe de fils de calcul pour les deux modèles (0.13.1), sur
     * les cœurs choisis par `Models.threads`. Avant, chaque modèle avait le sien (la moitié des cœurs) : sur un téléphone
     * à 8 cœurs, 8 fils, dont 4 sur les cœurs lents, et des fils qui tournaient à vide en attendant du travail, au
     * détriment de l'autre modèle. Ici, pas d'attente active (`setGlobalSpinControl(false)`).
     */
    private static synchronized int environment() throws OrtException {
        if (sharedThreads == 0) {
            int cores = Runtime.getRuntime().availableProcessors();
            int threads = Models.threads(Models.speeds(new File("/sys/devices/system/cpu"), cores));
            try (OrtEnvironment.ThreadingOptions options = new OrtEnvironment.ThreadingOptions()) {
                options.setGlobalIntraOpNumThreads(threads);
                options.setGlobalInterOpNumThreads(1);
                options.setGlobalSpinControl(false);
                OrtEnvironment.getEnvironment(OrtLoggingLevel.ORT_LOGGING_LEVEL_WARNING, "twin-pics", options);
            }
            sharedThreads = threads;
        }
        return sharedThreads;
    }

    private final Map<String, Engine> engines = new ConcurrentHashMap<>();
    private final Map<String, AtomicBoolean> stops = new ConcurrentHashMap<>();
    /** Téléchargements et préparation : hors du fil des modules de Capacitor (la galerie y répond). */
    private final ExecutorService loader = Executors.newFixedThreadPool(2);

    @PluginMethod
    public void load(PluginCall call) {
        String kind = call.getString("kind");
        Models.Spec spec = Models.spec(kind);
        if (spec == null) {
            call.reject("modèle inconnu : " + kind);
            return;
        }
        AtomicBoolean stop = new AtomicBoolean(false);
        stops.put(kind, stop);
        loader.execute(() -> {
            try {
                File file = Models.download(new File(getContext().getFilesDir(), "models"), spec, (loaded, total, cached) -> {
                    JSObject e = new JSObject();
                    e.put("kind", kind);
                    e.put("loaded", loaded);
                    e.put("total", total);
                    e.put("cached", cached);
                    notifyListeners("progress", e);
                }, stop::get);
                if (stop.get()) throw new IllegalStateException("arrêté");
                Engine engine = new Engine(spec, file);
                Engine old = engines.put(kind, engine);
                if (old != null) old.close();
                if (stop.get()) {
                    engines.remove(kind, engine);
                    engine.close();
                    throw new IllegalStateException("arrêté");
                }
                JSObject out = new JSObject();
                out.put("threads", engine.threads);
                call.resolve(out);
            } catch (Throwable t) {
                call.reject(String.valueOf(t.getMessage() != null ? t.getMessage() : t));
            }
        });
    }

    @PluginMethod
    public void embed(PluginCall call) {
        Engine engine = engines.get(call.getString("kind", ""));
        String data = call.getString("data");
        int side = call.getInt("side", Models.SIDE);
        if (engine == null || data == null) {
            call.reject("modèle pas prêt");
            return;
        }
        try {
            engine.queue.execute(() -> {
                try {
                    long start = System.nanoTime();
                    float[] v = engine.embed(Base64.decode(data, Base64.DEFAULT), side);
                    double ms = (System.nanoTime() - start) / 1e6;
                    JSArray vector = new JSArray();
                    for (float x : v) vector.put((double) x);
                    JSObject out = new JSObject();
                    out.put("vector", vector);
                    out.put("ms", ms);
                    call.resolve(out);
                } catch (OrtException | RuntimeException | JSONException e) {
                    call.reject(String.valueOf(e.getMessage()));
                }
            });
        } catch (RejectedExecutionException e) {
            call.reject("modèle libéré");
        }
    }

    @PluginMethod
    public void release(PluginCall call) {
        String kind = call.getString("kind");
        AtomicBoolean stop = stops.remove(kind);
        if (stop != null) stop.set(true);
        Engine engine = engines.remove(kind);
        if (engine != null) engine.close();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        for (AtomicBoolean stop : stops.values()) stop.set(true);
        for (Engine engine : engines.values()) engine.close();
        engines.clear();
        loader.shutdownNow();
    }
}
