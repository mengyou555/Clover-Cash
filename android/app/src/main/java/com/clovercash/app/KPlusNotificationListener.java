package com.clovercash.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Keeps K PLUS, MAKE by KBank and SCB EASY notifications (money in / out) in a small queue, even while the app
 * is closed. The app reads the queue when it opens (NotificationReaderPlugin) and records incoming
 * money. Every other app's notifications are ignored. (The class keeps its K PLUS name because
 * renaming it would make Android drop the notification access the user already granted.)
 */
public class KPlusNotificationListener extends NotificationListenerService {
    private static final String TAG = "KPlusNotificationListener";
    static final String KPLUS = "com.kasikorn.retail.mbanking.wap";
    static final String MAKE = "com.kasikornbank.makebykbank";
    static final String SCB = "com.scb.phone";
    static final String PREFS = "kplus-notifications";
    static final String KEY = "queue";
    private static final int MAX = 200;
    /** Told right after a notification is queued, while the app is running. */
    static volatile Runnable onQueued;
    /** Announced already, oldest first. */
    private final Set<String> spoken = new LinkedHashSet<>();

    /** On getting access (or reconnecting): pick up the bank notifications already in the shade. */
    @Override
    public void onListenerConnected() {
        MoneyInVoice.prepare(this);
        try {
            StatusBarNotification[] active = getActiveNotifications();
            if (active != null) for (StatusBarNotification sbn : active) handle(sbn, false);
        } catch (Exception e) {
            Log.e(TAG, "Failed to read active notifications", e);
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        handle(sbn, true);
    }

    /** arriving: just posted, not one found already in the shade (those are never spoken). */
    private void handle(StatusBarNotification sbn, boolean arriving) {
        if (sbn == null) return;
        String app = sbn.getPackageName();
        if (!KPLUS.equals(app) && !MAKE.equals(app) && !SCB.equals(app)) return;
        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;
        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        if (title == null || title.length() == 0) title = extras.getCharSequence(Notification.EXTRA_TITLE_BIG);
        CharSequence big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence text = big != null && big.length() > 0 ? big : extras.getCharSequence(Notification.EXTRA_TEXT);
        if (text == null || text.length() == 0) {
            CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null && lines.length > 0) {
                StringBuilder combined = new StringBuilder();
                for (CharSequence line : lines) {
                    if (line == null) continue;
                    if (combined.length() > 0) combined.append('\n');
                    combined.append(line);
                }
                text = combined.length() > 0 ? combined : null;
            }
        }
        if (text == null) return;
        // Use Android's stable notification key, not postTime. K PLUS may update a notification
        // and repost it at a later timestamp; postTime would otherwise create a false second item.
        String id = sbn.getKey() != null ? sbn.getKey() : app + "@notification-" + sbn.getId();
        if (SCB.equals(app)) {
            if ((sbn.getNotification().flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            // Not known whether SCB reuses one key for every notification: a second payment must not
            // look like the first one, so its own time and text count too.
            id += "@" + sbn.getNotification().when + "@" + Integer.toHexString((title + "\n" + text).hashCode());
        }
        if (arriving) announce(sbn, id, title == null ? "" : title.toString(), text.toString());
        try {
            JSONObject item = new JSONObject();
            item.put("id", id);
            item.put("app", app);
            item.put("time", sbn.getPostTime());
            item.put("title", title == null ? "" : title.toString());
            item.put("text", text.toString());
            append(this, item);
            Runnable listener = onQueued;
            if (listener != null) listener.run();
        } catch (Exception e) {
            Log.e(TAG, "Failed to queue bank notification", e);
        }
    }

    /** Says the amount aloud when money came in and the user turned that on. */
    private void announce(StatusBarNotification sbn, String id, String title, String text) {
        try {
            if (!MoneyInVoice.isOn(this)) return;
            // The summary of a group repeats what its notifications already said.
            if ((sbn.getNotification().flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            long satang = MoneyIn.satang(sbn.getPackageName(), title, text);
            if (satang <= 0) return;
            // Banks update and re-post the same notification: say it once.
            String seen = id + '\n' + title + '\n' + text;
            if (!spoken.add(seen)) return;
            if (spoken.size() > MAX) spoken.remove(spoken.iterator().next());
            if (getCurrentInterruptionFilter() > INTERRUPTION_FILTER_ALL || !MoneyInVoice.allowedNow(this)) return;
            // Right away, even over the bank's own sound: waiting for it makes the announcement feel late.
            MoneyInVoice.speak(this, MoneyIn.phrase(satang), 0, null);
        } catch (Exception e) {
            Log.e(TAG, "Failed to announce money in", e);
        }
    }

    static synchronized void append(Context ctx, JSONObject item) throws Exception {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray queue = new JSONArray(prefs.getString(KEY, "[]"));
        // The same notification can be re-posted (updated): keep it once.
        for (int i = 0; i < queue.length(); i++) {
            if (queue.getJSONObject(i).optString("id").equals(item.optString("id"))) return;
        }
        queue.put(item);
        while (queue.length() > MAX) queue.remove(0);
        prefs.edit().putString(KEY, queue.toString()).apply();
    }

    /** Returns queued notifications; each one is removed after the app processes it. */
    static synchronized JSONArray take(Context ctx) throws Exception {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return new JSONArray(prefs.getString(KEY, "[]"));
    }

    /** Removes only notifications the app processed successfully. */
    static synchronized void acknowledge(Context ctx, JSONArray ids) throws Exception {
        Set<String> acknowledged = new HashSet<>();
        for (int i = 0; i < ids.length(); i++) {
            String id = ids.optString(i);
            if (!id.isEmpty()) acknowledged.add(id);
        }
        if (acknowledged.isEmpty()) return;

        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray queue = new JSONArray(prefs.getString(KEY, "[]"));
        JSONArray remaining = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject item = queue.getJSONObject(i);
            if (!acknowledged.contains(item.optString("id"))) remaining.put(item);
        }
        prefs.edit().putString(KEY, remaining.toString()).apply();
    }
}
