package com.clovercash.app;

import android.content.Context;
import android.util.Log;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

final class RecurringBackgroundWork {
    private static final String TAG = "RecurringBackground";
    private static final String WORK_NAME = "recurring-entry-catch-up";
    private static final String BASE_URL = "baseUrl";

    private RecurringBackgroundWork() {}

    static void schedule(Context context, String baseUrl) {
        if (baseUrl == null || baseUrl.trim().isEmpty()) {
            Log.e(TAG, "Cannot schedule recurring work without the app's local URL.");
            return;
        }

        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
            RecurringBackgroundWorker.class, 15, TimeUnit.MINUTES
        ).setInputData(new androidx.work.Data.Builder().putString(BASE_URL, baseUrl).build()).build();

        try {
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request
            );
        } catch (IllegalStateException error) {
            Log.e(TAG, "Could not schedule recurring background work.", error);
        }
    }

    static String baseUrlKey() {
        return BASE_URL;
    }
}
