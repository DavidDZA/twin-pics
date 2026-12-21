package io.github.daviddza.twinpics;

import ai.onnxruntime.NodeInfo;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OnnxValue;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtLoggingLevel;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.TensorInfo;
import ai.onnxruntime.providers.NNAPIFlags;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.locks.ReentrantLock;
import org.json.JSONException;

/**
 * Le moteur natif des modèles (0.13) : ONNX Runtime pour Android, hors de la WebView, qui ne calcule que sur un cœur par
 * modèle (pas d'isolation cross-origin ; docs/ARCHITECTURE.md § 3.6). Ici, plusieurs cœurs (`Models.threads`).
 *
 * Pour l'interface (`src/analysis/nativeModel.ts`) : `load` télécharge le modèle la première fois (événements `progress`) et le
 * prépare ; `embed` calcule le vecteur d'une photo (carré RVB de 256 px, en base64) ; `release` libère un modèle et
 * coupe son téléchargement. Chaque modèle a sa file : une photo à la fois, calculée sur plusieurs cœurs.
 *
 * 0.13.2 : la première fois, le téléphone essaie plusieurs façons de calculer chaque modèle (`tune`) et garde la plus
 * rapide qui donne le même vecteur que le processeur seul.
 */
@CapacitorPlugin(name = "Models")
public class ModelsPlugin extends Plugin {

    /** Change quand les façons essayées changent : le téléphone refait alors ses essais. */
    private static final String TUNING = "tuning-1-";
    /** Journal des essais pas encore finis (`Models.TrialLog`, 0.13.3) ; effacé quand le choix est fait. */
    private static final String TRIALS = "trials-1-";

    private static final class Engine {
        final Models.Spec spec;
        final String engine;
        final OrtSession session;
        final String input;
        final int threads;
        final ExecutorService queue = Executors.newSingleThreadExecutor();

        Engine(Models.Spec spec, File file, String engine, Map<String, Long> dims) throws OrtException {
            this.spec = spec;
            this.engine = engine;
            this.threads = environment();
            OrtSession.SessionOptions options = new OrtSession.SessionOptions();
            // Les fils de calcul communs aux deux modèles (`environment`).
            options.disablePerSessionThreads();
            options.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            for (Map.Entry<String, Long> d : dims.entrySet()) options.setSymbolicDimensionValue(d.getKey(), d.getValue());
            if ("xnnpack".equals(engine)) {
                Map<String, String> xnn = new LinkedHashMap<>();
                xnn.put("intra_op_num_threads", String.valueOf(threads));
                options.addXnnpack(xnn);
            } else if ("nnapi".equals(engine)) {
                // Puce d'IA ou graphique seulement (pas le calcul de secours de NNAPI sur le processeur, très lent) ;
                // demi-précision permise (vérifiée par `Models.SAME`).
                options.addNnapi(EnumSet.of(NNAPIFlags.USE_FP16, NNAPIFlags.CPU_DISABLED));
            }
            OrtSession s = OrtEnvironment.getEnvironment().createSession(file.getPath(), options);
            session = s;
            input = s.getInputNames().iterator().next();
            try {
                // Premier passage à vide (comme dans la page) : le premier calcul prépare tout, il est bien plus long ;
                // sans lui, la première photo fausserait le temps par photo affiché.
                byte[] gray = new byte[Models.SIDE * Models.SIDE * 3];
                Arrays.fill(gray, (byte) 128);
                embed(gray, Models.SIDE);
            } catch (OrtException | RuntimeException e) {
                closeNow();
                throw e;
            }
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

        void closeNow() {
            try {
                session.close();
            } catch (OrtException ignored) {
                // Déjà fermée.
            }
            queue.shutdown();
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

    /** Un essai à la fois (les deux modèles se chargent ensemble) : sinon chacun ralentirait les mesures de l'autre. */
    private static final ReentrantLock TUNE_LOCK = new ReentrantLock();

    private final Map<String, Engine> engines = new ConcurrentHashMap<>();
    private final Map<String, AtomicBoolean> stops = new ConcurrentHashMap<>();
    /**
     * Téléchargements et préparation : hors du fil des modules de Capacitor (la galerie y répond). Un fil par chargement
     * (0.13.3) : avant, deux fils en tout, et un chargement relancé après « Arrêter » attendait derrière l'ancien, qui
     * finissait son essai (« Préparation du modèle » sans fin).
     */
    private final ExecutorService loader = Executors.newCachedThreadPool();

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("models", Context.MODE_PRIVATE);
    }

    private File modelsDir() {
        return new File(getContext().getFilesDir(), "models");
    }

    /** Progression des téléchargements d'un modèle, ses versions mises bout à bout. */
    private final class Bytes {
        final String kind;
        long before;
        long expected;
        boolean cached = true;

        Bytes(String kind, Models.Spec[] specs) {
            this.kind = kind;
            for (Models.Spec s : specs) expected += s.bytes;
        }

        File download(Models.Spec spec, AtomicBoolean stop) throws Exception {
            long start = before;
            File file = Models.download(modelsDir(), spec, (loaded, total, wasCached) -> {
                cached &= wasCached;
                JSObject e = new JSObject();
                e.put("kind", kind);
                e.put("loaded", start + loaded);
                e.put("total", Math.max(expected, start + total));
                e.put("cached", cached);
                notifyListeners("progress", e);
            }, stop::get);
            before = start + file.length();
            expected = Math.max(expected - spec.bytes + file.length(), before);
            return file;
        }
    }

    /** Ce que `load` a préparé : le modèle, et ce que le téléphone a essayé. */
    private static final class Loaded {
        final Engine engine;
        final String report;

        Loaded(Engine engine, String report) {
            this.engine = engine;
            this.report = report;
        }
    }

    /** Le choix gardé, s'il marche encore (fichier là, session créée) ; sinon null, et les essais sont refaits. */
    private Loaded saved(String kind, AtomicBoolean stop) {
        Models.Choice choice = Models.Choice.parse(prefs().getString(TUNING + kind, null));
        if (choice == null) return null;
        Models.Spec spec = Models.spec(kind, choice.dtype);
        if (spec == null) return null;
        try {
            File file = new Bytes(kind, new Models.Spec[] { spec }).download(spec, stop);
            return new Loaded(new Engine(spec, file, choice.engine, choice.dims), "choix gardé : " + spec.dtype + "/" + choice.engine);
        } catch (Throwable t) {
            if (stop.get()) throw new IllegalStateException("arrêté");
            return null;
        }
    }

    /** Étape des essais, pour la page (« Essais de vitesse du téléphone : 3 / 9 », 0.13.3). */
    private void tuneProgress(String kind, int done, int total) {
        JSObject e = new JSObject();
        e.put("kind", kind);
        e.put("step", "tune");
        e.put("done", done);
        e.put("total", total);
        notifyListeners("progress", e);
    }

    /** Ce qu'un essai a donné : son résultat, la session ouverte (null si échec), le vecteur de l'image d'essai. */
    private static final class Run {
        final Models.Trial trial;
        final Engine engine;
        final float[] vector;

        Run(Models.Trial trial, Engine engine, float[] vector) {
            this.trial = trial;
            this.engine = engine;
            this.vector = vector;
        }
    }

    /**
     * Un essai : préparer le modèle d'une façon, un passage à vide, 3 calculs chronométrés (temps médian). Au plus
     * `Models.TRIAL_LIMIT_MS` (0.13.3) : au-delà, il est abandonné (« trop long ») ; le calcul en cours finit à part et
     * ferme sa session tout seul (on ne peut pas couper ONNX Runtime pendant qu'il prépare un modèle).
     */
    private static Run trial(Models.Spec spec, File file, String engine, Map<String, Long> dims, byte[] image, float[] reference) {
        Object lock = new Object();
        boolean[] abandoned = { false };
        Run[] out = { null };
        ExecutorService one = Executors.newSingleThreadExecutor();
        Future<?> f = one.submit(() -> {
            Run r;
            Engine e = null;
            try {
                e = new Engine(spec, file, engine, dims);
                float[] v = e.embed(image, Models.SIDE);
                double[] ms = new double[3];
                for (int i = 0; i < ms.length; i++) {
                    long t0 = System.nanoTime();
                    v = e.embed(image, Models.SIDE);
                    ms[i] = (System.nanoTime() - t0) / 1e6;
                }
                Arrays.sort(ms);
                double cos = reference != null ? Models.cosine(v, reference) : "cpu".equals(engine) ? 1 : 0;
                r = new Run(new Models.Trial(spec.dtype, engine, ms[1], cos), e, v);
            } catch (Throwable t) {
                if (e != null) e.closeNow();
                r = new Run(new Models.Trial(spec.dtype, engine, Models.FAILED, 0), null, null);
            }
            synchronized (lock) {
                if (abandoned[0]) {
                    if (r.engine != null) r.engine.closeNow();
                } else {
                    out[0] = r;
                }
            }
        });
        one.shutdown();
        try {
            f.get(Models.TRIAL_LIMIT_MS, TimeUnit.MILLISECONDS);
        } catch (TimeoutException | InterruptedException | ExecutionException ignored) {
            // Trop long (ou fil interrompu) : abandonné, sauf s'il vient juste de finir.
        }
        synchronized (lock) {
            if (out[0] != null) return out[0];
            abandoned[0] = true;
        }
        return new Run(new Models.Trial(spec.dtype, engine, Models.TOO_LONG, 0), null, null);
    }

    /** Attend la fin des essais d'un autre modèle (ou d'un chargement arrêté qui finit son essai) ; « Arrêter » coupe. */
    private static void lockTune(AtomicBoolean stop) throws InterruptedException {
        while (!TUNE_LOCK.tryLock(500, TimeUnit.MILLISECONDS)) {
            if (stop.get()) throw new IllegalStateException("arrêté");
        }
    }

    private Models.TrialLog trialLog(String kind) {
        return Models.TrialLog.parse(prefs().getString(TRIALS + kind, null));
    }

    /** Écrit tout de suite (`commit`) : l'appli peut s'arrêter net pendant l'essai qui suit. */
    private void saveLog(String kind, Models.TrialLog log) {
        prefs().edit().putString(TRIALS + kind, log.encode()).commit();
    }

    /**
     * Les essais (une fois par téléphone) : chaque version du modèle (`Models.variants`), avec chaque façon de calculer
     * (`Models.ENGINES`), sur l'image d'essai ; vecteur comparé à celui du processeur seul (même version). Le meilleur est
     * gardé (`Models.choose`) ; une version qui n'a pas gagné est effacée du téléphone.
     *
     * 0.13.3 : la page voit l'avancée (`tuneProgress`) ; chaque essai fini est noté (`Models.TrialLog`) : après
     * « Arrêter » ou une appli fermée, les essais reprennent où ils en étaient ; un essai resté en cours (appli plantée
     * pendant qu'une puce d'IA préparait le modèle) ou trop long n'est pas refait.
     */
    private Loaded tune(String kind, AtomicBoolean stop) throws Exception {
        Models.Spec[] specs = Models.variants(kind);
        Bytes bytes = new Bytes(kind, specs);
        Map<Models.Spec, File> files = new LinkedHashMap<>();
        List<Models.Trial> missing = new ArrayList<>();
        for (Models.Spec spec : specs) {
            try {
                files.put(spec, bytes.download(spec, stop));
            } catch (Exception e) {
                // Une version de plus introuvable (réseau coupé) : on essaie celles qu'on a.
                if (stop.get() || files.isEmpty()) throw e;
                missing.add(new Models.Trial(spec.dtype, "téléchargement", Models.FAILED, 0));
            }
        }
        int total = files.size() * Models.ENGINES.length;
        tuneProgress(kind, 0, total);
        lockTune(stop);
        Run best = null;
        try {
            Models.TrialLog log = trialLog(kind);
            log.abandonPending();
            saveLog(kind, log);
            byte[] image = Models.testImage(Models.SIDE);
            List<Models.Trial> trials = new ArrayList<>();
            Map<Models.Spec, Map<String, Long>> allDims = new LinkedHashMap<>();
            int done = 0;
            for (Map.Entry<Models.Spec, File> f : files.entrySet()) {
                Models.Spec spec = f.getKey();
                Map<String, Long> dims = dims(spec, f.getValue());
                allDims.put(spec, dims);
                for (String engine : Models.ENGINES) {
                    if (stop.get()) throw new IllegalStateException("arrêté");
                    Models.Trial known = log.get(spec.dtype, engine);
                    if (known == null) {
                        log.pending = spec.dtype + "/" + engine;
                        saveLog(kind, log);
                        Run run = trial(spec, f.getValue(), engine, dims, image, log.references.get(spec.dtype));
                        known = run.trial;
                        if ("cpu".equals(engine) && run.vector != null) log.references.put(spec.dtype, run.vector);
                        log.pending = null;
                        log.add(known);
                        saveLog(kind, log);
                        if (run.engine != null) {
                            // On garde ouverte la session du meilleur jusqu'ici : pas besoin de la refaire à la fin.
                            List<Models.Trial> sofar = new ArrayList<>(trials);
                            sofar.add(known);
                            if (Models.choose(sofar) == known) {
                                if (best != null) best.engine.closeNow();
                                best = run;
                            } else {
                                run.engine.closeNow();
                            }
                        }
                    }
                    trials.add(known);
                    tuneProgress(kind, ++done, total);
                }
                Models.Trial cpu = log.get(spec.dtype, "cpu");
                if (cpu != null && !cpu.ok()) {
                    // Le processeur seul n'arrive pas à ouvrir ce fichier : abîmé ? Effacé, il sera retéléchargé et
                    // réessayé la prochaine fois.
                    f.getValue().delete();
                    log.forget(spec.dtype);
                    saveLog(kind, log);
                }
            }
            Models.Trial chosen = Models.choose(trials);
            if (chosen == null) {
                List<Models.Trial> all = new ArrayList<>(trials);
                all.addAll(missing);
                throw new IllegalStateException("aucune façon de calculer n'a marché : " + all);
            }
            Models.Spec chosenSpec = Models.spec(kind, chosen.dtype);
            Engine engine;
            if (best != null && best.trial == chosen) {
                engine = best.engine;
                best = null;
            } else {
                // Choisi lors d'essais d'avant un arrêt : sa session est à refaire.
                if (best != null) {
                    best.engine.closeNow();
                    best = null;
                }
                engine = new Engine(chosenSpec, files.get(chosenSpec), chosen.engine, allDims.get(chosenSpec));
            }
            for (Map.Entry<Models.Spec, File> f : files.entrySet()) {
                if (f.getKey() != chosenSpec) f.getValue().delete();
            }
            prefs().edit()
                .putString(TUNING + kind, new Models.Choice(chosen.dtype, chosen.engine, allDims.get(chosenSpec)).toString())
                .remove(TRIALS + kind)
                .apply();
            StringBuilder report = new StringBuilder();
            List<Models.Trial> all = new ArrayList<>(trials);
            all.addAll(missing);
            for (Models.Trial t : all) report.append(report.length() > 0 ? " ; " : "").append(t);
            return new Loaded(engine, report + " → " + chosen.dtype + "/" + chosen.engine);
        } catch (Exception e) {
            if (best != null) best.engine.closeNow();
            throw e;
        } finally {
            TUNE_LOCK.unlock();
        }
    }

    /** Les tailles des entrées du modèle à fixer (`Models.fixedDims`), lues dans une session sans calcul. */
    private static Map<String, Long> dims(Models.Spec spec, File file) {
        try (
            OrtSession.SessionOptions options = new OrtSession.SessionOptions();
            OrtSession s = OrtEnvironment.getEnvironment().createSession(file.getPath(), options)
        ) {
            NodeInfo in = s.getInputInfo().values().iterator().next();
            TensorInfo info = (TensorInfo) in.getInfo();
            return Models.fixedDims(info.getDimensionNames(), info.getShape(), spec.crop);
        } catch (Throwable t) {
            return Collections.emptyMap();
        }
    }

    @PluginMethod
    public void load(PluginCall call) {
        String kind = call.getString("kind");
        if (Models.spec(kind) == null) {
            call.reject("modèle inconnu : " + kind);
            return;
        }
        AtomicBoolean stop = new AtomicBoolean(false);
        stops.put(kind, stop);
        loader.execute(() -> {
            try {
                environment();
                Loaded loaded = saved(kind, stop);
                if (loaded == null) loaded = tune(kind, stop);
                Engine engine = loaded.engine;
                if (stop.get()) {
                    engine.closeNow();
                    throw new IllegalStateException("arrêté");
                }
                Engine old = engines.put(kind, engine);
                if (old != null) old.close();
                if (stop.get()) {
                    engines.remove(kind, engine);
                    engine.close();
                    throw new IllegalStateException("arrêté");
                }
                JSObject out = new JSObject();
                out.put("threads", engine.threads);
                out.put("dtype", engine.spec.dtype);
                out.put("engine", engine.engine);
                out.put("report", loaded.report);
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
