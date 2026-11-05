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

/** Gives the app the K PLUS notifications queued by KPlusNotificationListener. */
@CapacitorPlugin(name = "NotificationReader")
public class NotificationReaderPlugin extends Plugin {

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
}
