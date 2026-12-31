package com.fedwastafid.app;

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
import androidx.core.app.ServiceCompat;

/**
 * The page plays the sound; this only tells Android the app is in use while it does, with a quiet
 * notification: the station, a tap opens the app, and «وقّف».
 */
public class RadioService extends Service {

    static final String TITLE = "title";
    static final String TEXT = "text";
    static final String STOP = "stop";
    private static final String BY_HAND = "com.fedwastafid.app.RADIO_STOP";
    private static final String CHANNEL = "radio";
    private static final int ID = 4001;
    /** Nobody listens longer than this without touching the phone. */
    private static final long LONGEST_MS = 12 * 60 * 60 * 1000L;

    private PowerManager.WakeLock awake;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || BY_HAND.equals(intent.getAction())) {
            if (intent != null) RadioPlugin.stoppedByHand();
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            ServiceCompat.startForeground(
                this,
                ID,
                notification(intent),
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0
            );
        } catch (RuntimeException e) {
            // Android refused (the app had just left the screen): never crash for the radio.
            stopSelf();
            return START_NOT_STICKY;
        }
        if (awake == null) {
            PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
            awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fedwastafid:radio");
            awake.setReferenceCounted(false);
        }
        awake.acquire(LONGEST_MS);
        return START_NOT_STICKY;
    }

    /** Swiped away from the recent apps: the page is gone, and its sound with it. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (awake != null && awake.isHeld()) awake.release();
        super.onDestroy();
    }

    private android.app.Notification notification(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL,
                getString(R.string.radio_channel),
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open = PendingIntent.getActivity(
            this,
            0,
            new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            flags
        );
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, RadioService.class).setAction(BY_HAND), flags);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setColor(getColor(R.color.fw_notification))
            .setContentTitle(intent.getStringExtra(TITLE))
            .setContentText(intent.getStringExtra(TEXT))
            .setContentIntent(open)
            .addAction(0, intent.getStringExtra(STOP), stop)
            .setOngoing(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }
}
