package com.clovercash.app;

import android.content.Intent;
import android.net.Uri;

import androidx.core.content.IntentCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * "Share → Me2" for slip images (e.g. from a bank app). The manifest routes ACTION_SEND image/*
 * to MainActivity; this plugin remembers the shared image, and the web app asks for it with
 * take() (on start, and on the "slipShared" event while running). The image is copied into the
 * app's cache so the WebView can load it, and is read only on the device.
 */
@CapacitorPlugin(name = "SlipShare")
public class SlipSharePlugin extends Plugin {

    private Uri pendingUri;
    private String pendingType;

    @Override
    public void load() {
        capture(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (capture(intent)) notifyListeners("slipShared", new JSObject());
    }

    /** Takes a shared image out of the intent, so a restart or rotation doesn't share it again. */
    private boolean capture(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        String type = intent.getType();
        Uri uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        if (type == null || !type.startsWith("image/") || uri == null) return false;
        pendingUri = uri;
        pendingType = type;
        intent.setAction(Intent.ACTION_MAIN);
        intent.removeExtra(Intent.EXTRA_STREAM);
        return true;
    }

    /** The pending shared image as a file path in the cache ({} when there is none). Runs off the UI thread. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject ret = new JSObject();
        Uri uri = pendingUri;
        String type = pendingType;
        pendingUri = null;
        pendingType = null;
        if (uri == null) {
            call.resolve(ret);
            return;
        }
        try {
            File dir = new File(getContext().getCacheDir(), "shared-slips");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            if (!dir.exists() && !dir.mkdirs()) throw new Exception("cannot create cache dir");
            File file = new File(dir, "slip-" + System.currentTimeMillis());
            try (InputStream in = getContext().getContentResolver().openInputStream(uri);
                 OutputStream out = new FileOutputStream(file)) {
                if (in == null) throw new Exception("cannot open shared image");
                byte[] buf = new byte[64 * 1024];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            }
            ret.put("path", file.getAbsolutePath());
            ret.put("mimeType", type);
            call.resolve(ret);
        } catch (Exception e) {
            Logger.error("SlipShare", "could not read shared image", e);
            call.reject("could not read the shared image", e);
        }
    }
}
