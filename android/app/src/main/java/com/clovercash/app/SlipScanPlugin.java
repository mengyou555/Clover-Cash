package com.clovercash.app;

import android.Manifest;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Auto-import of slips: lists photos added to the gallery since a moment, copied into the cache so
 * the WebView's slip reader can read them on the device. Needs photo access (asked from Settings).
 */
@CapacitorPlugin(
    name = "SlipScan",
    permissions = {
        @Permission(alias = "photos", strings = { Manifest.permission.READ_MEDIA_IMAGES }),
        @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
    }
)
public class SlipScanPlugin extends Plugin {

    private String alias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "photos" : "storage";
    }

    @PluginMethod
    public void checkAccess(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState(alias()) == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (getPermissionState(alias()) == PermissionState.GRANTED) {
            checkAccess(call);
            return;
        }
        requestPermissionForAlias(alias(), call, "accessResult");
    }

    @PermissionCallback
    private void accessResult(PluginCall call) {
        checkAccess(call);
    }

    /** Photos added after `since` (epoch ms), oldest first, at most `limit`; each copied to the cache. */
    @PluginMethod
    public void listSince(PluginCall call) {
        if (getPermissionState(alias()) != PermissionState.GRANTED) {
            call.reject("no photo access");
            return;
        }
        long since = call.getLong("since", 0L);
        int limit = call.getInt("limit", 20);
        JSArray items = new JSArray();
        File dir = new File(getContext().getCacheDir(), "slip-scan");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        dir.mkdirs();
        Uri collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        String[] cols = { MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_ADDED, MediaStore.Images.Media.MIME_TYPE, MediaStore.Images.Media.SIZE };
        // A bank app inserts the photo before it finishes writing it: leave pending/empty ones for the next scan.
        String where = MediaStore.Images.Media.DATE_ADDED + " > ? AND " + MediaStore.Images.Media.SIZE + " > 0"
            + (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? " AND " + MediaStore.Images.Media.IS_PENDING + " = 0" : "");
        try (Cursor c = getContext().getContentResolver().query(collection, cols,
                where, new String[] { String.valueOf(since / 1000) },
                MediaStore.Images.Media.DATE_ADDED + " ASC")) {
            while (c != null && c.moveToNext() && items.length() < limit) {
                long id = c.getLong(0);
                long added = c.getLong(1) * 1000;
                Uri uri = ContentUris.withAppendedId(collection, id);
                File file = new File(dir, "img-" + id);
                try (InputStream in = getContext().getContentResolver().openInputStream(uri);
                     OutputStream out = new FileOutputStream(file)) {
                    if (in == null) continue;
                    byte[] buf = new byte[64 * 1024];
                    for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                }
                JSObject item = new JSObject();
                item.put("path", file.getAbsolutePath());
                item.put("added", added);
                item.put("mimeType", c.getString(2));
                items.put(item);
            }
        } catch (Exception e) {
            Logger.error("SlipScan", "listing photos failed", e);
            call.reject("listing photos failed", e);
            return;
        }
        JSObject ret = new JSObject();
        ret.put("items", items);
        call.resolve(ret);
    }
}
