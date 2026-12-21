package com.clovercash.app;

import android.content.Intent;
import android.util.Log;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "RecurringBackground")
public final class RecurringBackgroundPlugin extends Plugin {
    @PluginMethod
    public void setEnabled(PluginCall call) {
        Boolean enabledValue = call.getBoolean("enabled");
        if (enabledValue == null) {
            call.reject("Missing enabled flag.");
            return;
        }
        boolean enabled = enabledValue;
        if (enabled) {
            String baseUrl = getBridge().getLocalUrl();
            if (baseUrl == null || baseUrl.trim().isEmpty()) {
                call.reject("Cannot start recurring service without the app URL.");
                return;
            }
            try {
                RecurringBackgroundService.start(getContext(), baseUrl);
            } catch (IllegalStateException | SecurityException error) {
                Log.e("RecurringBackground", "Could not start background service.", error);
                call.reject("Could not start recurring background service.", error);
                return;
            }
        } else {
            getContext().stopService(new Intent(getContext(), RecurringBackgroundService.class));
        }
        call.resolve();
    }
}
