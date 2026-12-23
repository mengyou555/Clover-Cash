package com.clovercash.app;

import android.content.ComponentName;
import android.content.Intent;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

/** Gives the app the K PLUS, MAKE and SCB notifications queued by KPlusNotificationListener. */
@CapacitorPlugin(name = "NotificationReader")
public class NotificationReaderPlugin extends Plugin {
    /** Lets the open app record the money right away instead of at its next periodic check. */
    private final Runnable queued = () -> notifyListeners("queued", new JSObject());

    @Override
    public void load() {
        KPlusNotificationListener.onQueued = queued;
    }

    @Override
    protected void handleOnDestroy() {
        // A restarted activity may already have put its own listener here.
        if (KPlusNotificationListener.onQueued == queued) KPlusNotificationListener.onQueued = null;
    }

    private boolean enabled() {
        String flat = Settings.Secure.getString(getContext().getContentResolver(), "enabled_notification_listeners");
        ComponentName me = new ComponentName(getContext(), KPlusNotificationListener.class);
        return flat != null && flat.contains(me.flattenToString());
    }

    @PluginMethod
    public void checkAccess(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", enabled());
        call.resolve(ret);
    }

    /** Opens Android's "Notification access" page, where the user switches Clover Cash on. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void getSpeak(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("on", MoneyInVoice.isOn(getContext()));
        call.resolve(ret);
    }

    /** Turning it on speaks an example; "on" stays false when the phone has no Thai voice. */
    @PluginMethod
    public void setSpeak(PluginCall call) {
        if (!Boolean.TRUE.equals(call.getBoolean("on"))) {
            MoneyInVoice.setOn(getContext(), false);
            getSpeak(call);
            return;
        }
        MoneyInVoice.speak(getContext(), MoneyIn.phrase(8500), 0, ok -> {
            MoneyInVoice.setOn(getContext(), ok);
            getSpeak(call);
        });
    }

    @PluginMethod
    public void take(PluginCall call) {
        try {
            JSONArray queue = KPlusNotificationListener.take(getContext());
            JSObject ret = new JSObject();
            ret.put("items", new JSArray(queue.toString()));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("reading notifications failed", e);
        }
    }

    @PluginMethod
    public void acknowledge(PluginCall call) {
        try {
            JSArray ids = call.getArray("ids");
            if (ids == null) {
                call.reject("notification ids are required");
                return;
            }
            KPlusNotificationListener.acknowledge(getContext(), ids);
            call.resolve();
        } catch (Exception e) {
            call.reject("acknowledging notifications failed", e);
        }
    }
}
