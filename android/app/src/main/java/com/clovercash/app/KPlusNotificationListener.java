package com.clovercash.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Keeps K PLUS notifications (money in / out) in a small queue, even while the app is closed. The
 * app reads the queue when it opens (NotificationReaderPlugin) and records incoming money. Only
 * K PLUS is looked at; every other app's notifications are ignored.
 */
public class KPlusNotificationListener extends NotificationListenerService {
    static final String KPLUS = "com.kasikorn.retail.mbanking.wap";
    static final String PREFS = "kplus-notifications";
    static final String KEY = "queue";
    private static final int MAX = 200;

    /** On getting access (or reconnecting): pick up the K PLUS notifications already in the shade. */
    @Override
    public void onListenerConnected() {
        try {
            StatusBarNotification[] active = getActiveNotifications();
            if (active != null) for (StatusBarNotification sbn : active) onNotificationPosted(sbn);
        } catch (Exception ignored) {
            // Nothing to pick up.
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || !KPLUS.equals(sbn.getPackageName())) return;
        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;
        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence text = big != null ? big : extras.getCharSequence(Notification.EXTRA_TEXT);
        if (text == null) return;
        try {
            JSONObject item = new JSONObject();
            item.put("id", sbn.getKey() + "@" + sbn.getPostTime());
            item.put("time", sbn.getPostTime());
            item.put("title", title == null ? "" : title.toString());
            item.put("text", text.toString());
            append(this, item);
        } catch (Exception ignored) {
            // A notification we can't read is skipped.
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

    /** Returns the queued notifications and empties the queue. */
    static synchronized JSONArray take(Context ctx) throws Exception {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray queue = new JSONArray(prefs.getString(KEY, "[]"));
        prefs.edit().putString(KEY, "[]").apply();
        return queue;
    }
}
