package com.fedwastafid.app;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;

/**
 * Keeps the broadcast of the screen alive while the host is in a game or another app, with a
 * notification that stops it. Android lets the screen be taken only while this is running.
 */
public class ScreenService extends Service {

    static final String ALLOWED = "allowed";
    static final String TITLE = "title";
    static final String TEXT = "text";
    static final String STOP = "stop";
    private static final String BY_HAND = "com.fedwastafid.app.SCREEN_STOP";
    private static final String CHANNEL = "screen";
    private static final int ID = 4002;
    /** Longer than any broadcast. */
    private static final long LONGEST_MS = 6 * 60 * 60 * 1000L;

    private static ScreenService current;

    private final Handler main = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock awake;
    private MediaProjection projection;
    private ScreenCapture capture;
    /** The page asked for the end itself: nothing to tell it. */
    private boolean told;

    private final MediaProjection.Callback watcher = new MediaProjection.Callback() {
        @Override
        public void onStop() {
            stopSelf();
        }

        @Override
        public void onCapturedContentResize(int width, int height) {
            if (capture != null) capture.resize(width, height);
        }
    };

    static void quiet() {
        if (current != null) current.told = true;
    }

    static void refresh() {
        ScreenService service = current;
        if (service != null && service.capture != null) service.capture.wholePicture();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        current = this;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || BY_HAND.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        told = false;
        boolean mayRecord = ScreenPlugin.mayRecord(this);
        try {
            int type = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            // The host's own voice from behind a game.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && mayRecord) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            // And the host's face over it.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && ScreenPlugin.mayFilm(this)) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
            ServiceCompat.startForeground(this, ID, notification(intent), type);

            release();
            Intent allowed = IntentCompat.getParcelableExtra(intent, ALLOWED, Intent.class);
            MediaProjectionManager manager = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            projection = allowed == null ? null : manager.getMediaProjection(Activity.RESULT_OK, allowed);
            if (projection == null) throw new IllegalStateException("no screen");
            projection.registerCallback(watcher, main);
            capture = new ScreenCapture(this, projection, this::stopSelf);
            capture.start();
            ScreenPlugin.started(mayRecord && capture.startSound());
        } catch (Exception e) {
            // A phone that refuses must not take the app down with it.
            told = true;
            ScreenPlugin.failed();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (awake == null) {
            PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
            awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fedwastafid:screen");
            awake.setReferenceCounted(false);
        }
        awake.acquire(LONGEST_MS);
        return START_NOT_STICKY;
    }

    /** Before Android 14 nobody else says that the phone was turned. */
    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (Build.VERSION.SDK_INT < 34 && capture != null) capture.turned();
    }

    /** Swiped away from the recent apps: the page is gone, and the broadcast with it. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        release();
        if (awake != null && awake.isHeld()) awake.release();
        if (!told) ScreenPlugin.send("stopped", new JSObject());
        if (current == this) current = null;
        super.onDestroy();
    }

    private void release() {
        if (capture != null) capture.stop();
        capture = null;
        if (projection != null) {
            projection.unregisterCallback(watcher);
            projection.stop();
        }
        projection = null;
    }

    private android.app.Notification notification(Intent intent) {
        NotificationChannel channel = new NotificationChannel(
            CHANNEL,
            getString(R.string.screen_channel),
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open = PendingIntent.getActivity(
            this,
            2,
            new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            flags
        );
        PendingIntent stop = PendingIntent.getService(this, 3, new Intent(this, ScreenService.class).setAction(BY_HAND), flags);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setColor(getColor(R.color.fw_notification))
            .setContentTitle(intent.getStringExtra(TITLE))
            .setContentText(intent.getStringExtra(TEXT))
            .setContentIntent(open)
            .addAction(0, intent.getStringExtra(STOP), stop)
            .setOngoing(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }
}
