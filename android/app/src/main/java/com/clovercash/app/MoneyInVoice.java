package com.clovercash.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Speaks "เงินเข้า 85 บาท" with the phone's own Thai voice. The voice engine is started when needed and
 * let go when it has been quiet for a while, unless announcements are on: then it stays ready, because
 * starting it is the slowest part. All state is used on the main thread only.
 */
final class MoneyInVoice {
    interface Started {
        /** ok is false when the phone has no usable Thai voice. */
        void result(boolean ok);
    }

    private static final String TAG = "MoneyInVoice";
    private static final String KEY = "speakMoneyIn";
    private static final long IDLE_MS = 60_000;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final AudioAttributes AUDIO = new AudioAttributes.Builder()
        // Media volume, and music is only turned down while speaking.
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build();

    private static final class Item {
        final String text;
        final Started started;
        boolean retried;

        Item(String text, Started started) {
            this.text = text;
            this.started = started;
        }
    }

    private static final List<Item> waiting = new ArrayList<>();
    private static TextToSpeech tts;
    private static boolean ready;
    private static int speaking;
    private static int utterance;
    private static AudioFocusRequest focus;

    private MoneyInVoice() {}

    static boolean isOn(Context ctx) {
        return ctx.getSharedPreferences(KPlusNotificationListener.PREFS, Context.MODE_PRIVATE).getBoolean(KEY, false);
    }

    static void setOn(Context ctx, boolean on) {
        ctx.getSharedPreferences(KPlusNotificationListener.PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY, on).apply();
        if (!on) MAIN.postDelayed(SHUTDOWN, IDLE_MS);
    }

    /** Has the voice engine ready before any money comes in, when announcements are on. */
    static void prepare(Context context) {
        Context ctx = context.getApplicationContext();
        if (isOn(ctx)) MAIN.post(() -> {
            if (tts == null) start(ctx);
        });
    }

    /** Quiet when the phone is on silent or vibrate, and during calls. */
    static boolean allowedNow(Context ctx) {
        AudioManager audio = ctx.getSystemService(AudioManager.class);
        return audio.getRingerMode() == AudioManager.RINGER_MODE_NORMAL && audio.getMode() == AudioManager.MODE_NORMAL;
    }

    static void speak(Context context, String text, long delayMs, Started started) {
        Context ctx = context.getApplicationContext();
        // Keeps the phone awake through the delay and the voice engine's start; released by the timeout.
        ctx.getSystemService(PowerManager.class)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "clovercash:money-in").acquire(15_000);
        MAIN.postDelayed(() -> {
            waiting.add(new Item(text, started));
            MAIN.removeCallbacks(SHUTDOWN);
            if (ready) drain(ctx);
            else if (tts == null) start(ctx);
        }, delayMs);
    }

    private static void start(Context ctx) {
        long began = SystemClock.elapsedRealtime();
        tts = new TextToSpeech(ctx, status -> MAIN.post(() -> {
            if (tts == null) return;
            if (status != TextToSpeech.SUCCESS || tts.setLanguage(new Locale("th", "TH")) < TextToSpeech.LANG_AVAILABLE) {
                Log.w(TAG, "No Thai voice (status " + status + ")");
                failWaiting();
                SHUTDOWN.run();
                return;
            }
            tts.setAudioAttributes(AUDIO);
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { MAIN.post(() -> finished(ctx)); }
                @Override public void onError(String id) {
                    Log.w(TAG, "Speaking failed");
                    MAIN.post(() -> finished(ctx));
                }
            });
            ready = true;
            Log.i(TAG, "Voice ready after " + (SystemClock.elapsedRealtime() - began) + " ms");
            drain(ctx);
        }));
    }

    private static void drain(Context ctx) {
        List<Item> items = new ArrayList<>(waiting);
        waiting.clear();
        for (Item item : items) {
            if (speaking == 0) takeFocus(ctx);
            boolean ok = tts.speak(item.text, TextToSpeech.QUEUE_ADD, null, "money-in-" + utterance++) == TextToSpeech.SUCCESS;
            if (ok) speaking++;
            else {
                // The engine went away (e.g. it was updated or stopped to save memory).
                dropFocus(ctx);
                shutdown();
                if (!item.retried) {
                    // Say it, and the rest, with a new one.
                    item.retried = true;
                    waiting.addAll(items.subList(items.indexOf(item), items.size()));
                    start(ctx);
                    return;
                }
            }
            if (item.started != null) item.started.result(ok);
            if (tts == null) {
                // Not spoken; the rest would fail the same way.
                for (Item rest : items.subList(items.indexOf(item) + 1, items.size())) {
                    if (rest.started != null) rest.started.result(false);
                }
                return;
            }
        }
    }

    private static void finished(Context ctx) {
        if (speaking > 0) speaking--;
        if (speaking > 0) return;
        dropFocus(ctx);
        MAIN.removeCallbacks(SHUTDOWN);
        if (!isOn(ctx)) MAIN.postDelayed(SHUTDOWN, IDLE_MS);
    }

    private static void failWaiting() {
        List<Item> items = new ArrayList<>(waiting);
        waiting.clear();
        for (Item item : items) if (item.started != null) item.started.result(false);
    }

    private static final Runnable SHUTDOWN = MoneyInVoice::shutdown;

    private static void shutdown() {
        if (tts != null) tts.shutdown();
        tts = null;
        ready = false;
        speaking = 0;
    }

    private static void takeFocus(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(AUDIO).build();
        ctx.getSystemService(AudioManager.class).requestAudioFocus(focus);
    }

    private static void dropFocus(Context ctx) {
        if (focus == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        ctx.getSystemService(AudioManager.class).abandonAudioFocusRequest(focus);
        focus = null;
    }
}
