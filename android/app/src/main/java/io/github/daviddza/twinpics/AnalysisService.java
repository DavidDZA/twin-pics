package io.github.daviddza.twinpics;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;

/**
 * Analyse en arrière-plan (0.13.2) : un service au premier plan, le temps d'une analyse. Il garde l'appli en vie écran
 * éteint ou dans une autre appli (sans lui, Android fige ou ferme une appli en arrière-plan en quelques secondes ou
 * minutes) et le processeur éveillé (verrou partiel : l'écran, lui, peut s'éteindre). Sa notification montre où en est
 * l'analyse ; un toucher rouvre l'appli. L'analyse elle-même reste dans la page (WebView) et le moteur natif.
 *
 * Type « traitement de médias » (Android 15 et plus), « synchronisation de données » avant : tous deux limités à 6 h par
 * jour par Android 15 (`onTimeout` : le service s'arrête, l'analyse continue tant qu'Android la laisse faire). Textes
 * fournis par la page (dans la langue de l'appli).
 */
public class AnalysisService extends Service {

    static final String CHANNEL = "analyse";
    static final int ID = 1;
    static final int DONE_ID = 2;

    private static String channelName = "";
    private static String title = "";
    private static String text = "";
    private static int done;
    private static int total;
    /** Le service en marche (après `startForeground`), null sinon. */
    private static AnalysisService running;
    /** Arrêt demandé avant que le service n'ait démarré : il s'arrête dès `startForeground` (sinon Android plante). */
    private static boolean stopRequested;

    private PowerManager.WakeLock lock;

    static synchronized void start(Context context, String channel, String newTitle, String newText) {
        channelName = channel;
        title = newTitle;
        text = newText;
        done = 0;
        total = 0;
        stopRequested = false;
        context.startForegroundService(new Intent(context, AnalysisService.class));
    }

    static synchronized void progress(Context context, String newText, int newDone, int newTotal) {
        text = newText;
        done = newDone;
        total = newTotal;
        if (running != null) context.getSystemService(NotificationManager.class).notify(ID, running.build());
    }

    static synchronized void stop() {
        if (running != null) running.finish();
        else stopRequested = true;
    }

    /** « Analyse terminée » : une notification à part, qui reste (le toucher rouvre l'appli). */
    static void finished(Context context, String doneTitle, String doneText) {
        channel(context);
        Notification n = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(doneTitle)
            .setContentText(doneText)
            .setContentIntent(openApp(context))
            .setAutoCancel(true)
            .build();
        context.getSystemService(NotificationManager.class).notify(DONE_ID, n);
    }

    static void clearFinished(Context context) {
        context.getSystemService(NotificationManager.class).cancel(DONE_ID);
    }

    private static void channel(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        // Importance basse : ni son ni vibration, rien qui saute à l'écran.
        NotificationChannel c = new NotificationChannel(CHANNEL, channelName.isEmpty() ? "Twin Pics" : channelName, NotificationManager.IMPORTANCE_LOW);
        nm.createNotificationChannel(c);
    }

    private static PendingIntent openApp(Context context) {
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification build() {
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setProgress(Math.max(total, 0), Math.min(done, Math.max(total, 0)), total <= 0)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(openApp(this))
            .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        synchronized (AnalysisService.class) {
            channel(this);
            Notification n = build();
            if (Build.VERSION.SDK_INT >= 35) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING);
            else startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            if (lock == null) {
                lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "twinpics:analyse");
                lock.setReferenceCounted(false);
                // 10 h au plus : jamais un verrou oublié.
                lock.acquire(10 * 60 * 60 * 1000L);
            }
            running = this;
            if (stopRequested) finish();
        }
        return START_NOT_STICKY;
    }

    private void finish() {
        running = null;
        stopRequested = false;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /** Android 15 : 6 h de service au premier plan par jour au plus. */
    @Override
    public void onTimeout(int startId, int fgsType) {
        synchronized (AnalysisService.class) {
            finish();
        }
    }

    @Override
    public void onDestroy() {
        synchronized (AnalysisService.class) {
            if (running == this) running = null;
        }
        if (lock != null && lock.isHeld()) lock.release();
        lock = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
