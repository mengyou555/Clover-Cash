package com.clovercash.app;

import android.content.Context;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public final class RecurringBackgroundWorker extends Worker {
    private static final String TAG = "RecurringBackground";
    private static final long TASK_TIMEOUT_SECONDS = 50;

    public RecurringBackgroundWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    @NonNull
    @Override
    public Result doWork() {
        String baseUrl = getInputData().getString(RecurringBackgroundWork.baseUrlKey());
        if (baseUrl == null || baseUrl.trim().isEmpty()) {
            Log.e(TAG, "Recurring worker received no app URL.");
            return Result.failure();
        }

        CountDownLatch finished = new CountDownLatch(1);
        AtomicBoolean succeeded = new AtomicBoolean();
        RecurringWebViewTask.run(getApplicationContext(), baseUrl, (success, message) -> {
            succeeded.set(success);
            if (!success) Log.e(TAG, "Background recurring check failed: " + message);
            finished.countDown();
        });

        try {
            if (!finished.await(TASK_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                Log.e(TAG, "Timed out waiting for background recurring work.");
                return Result.retry();
            }
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return Result.retry();
        }

        return succeeded.get() ? Result.success() : Result.retry();
    }
}
