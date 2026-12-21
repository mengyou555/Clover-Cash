package com.clovercash.app;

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
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public final class RecurringBackgroundService extends Service {
    static final String EXTRA_BASE_URL = "baseUrl";
    private static final String TAG = "RecurringBackground";
    private static final String CHANNEL_ID = "recurring-background";
    private static final String PREFS = "recurring-background";
    private static final String PREF_BASE_URL = "baseUrl";
    private static final int NOTIFICATION_ID = 3001;
    private static final long INTERVAL_MILLIS = 30_000;

    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private String baseUrl;
    private boolean running;
    private boolean checkInProgress;
    private PowerManager.WakeLock wakeLock;

    static void start(Context context, String baseUrl) {
        Intent intent = new Intent(context, RecurringBackgroundService.class);
        intent.putExtra(EXTRA_BASE_URL, baseUrl);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ContextCompat.startForegroundService(context, intent);
        } else {
            context.startService(intent);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "com.clovercash.app:RecurringBackground");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String requestedUrl = intent.getStringExtra(EXTRA_BASE_URL);
            if (requestedUrl != null && !requestedUrl.trim().isEmpty()) {
                baseUrl = requestedUrl;
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(PREF_BASE_URL, baseUrl).apply();
            }
        }
        if (baseUrl == null) baseUrl = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_BASE_URL, null);
        if (baseUrl == null || baseUrl.trim().isEmpty()) {
            Log.e(TAG, "Background service has no local app URL.");
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        if (!running) {
            running = true;
            checkRecurringEntries();
        }
        return START_STICKY;
    }

    private void checkRecurringEntries() {
        if (!running || checkInProgress) return;
        checkInProgress = true;
        RecurringWebViewTask.run(this, baseUrl, (success, message) -> {
            checkInProgress = false;
            if (!success) Log.e(TAG, "Background recurring check failed: " + message);
            if (running) handler.postDelayed(this::checkRecurringEntries, INTERVAL_MILLIS);
        });
    }

    private Notification buildNotification() {
        Intent launchIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent contentIntent = launchIntent == null ? null : PendingIntent.getActivity(
            this, 0, launchIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_me2)
            .setContentTitle("Clover Cash")
            .setContentText("รายการประจำทำงานในเบื้องหลัง")
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true);
        if (contentIntent != null) builder.setContentIntent(contentIntent);
        return builder.build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID, "รายการประจำ", NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("สถานะการบันทึกรายการประจำในเบื้องหลัง");
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(channel);
    }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacksAndMessages(null);
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
