package com.clovercash.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Lets the rider use any audio file from the phone as the notification sound.
 *
 * Capacitor's LocalNotifications only accepts sounds bundled into the APK, and Android fixes a
 * channel's sound when the channel is created. So this plugin:
 *  1. stores the picked file where the system can play it (the Notifications sound library via
 *     MediaStore on Android 10+, or a FileProvider URI granted to System UI on older versions),
 *  2. replaces Me2's custom-sound channel with a new one using that sound,
 *  3. returns the channel id for LocalNotifications to post on.
 */
@CapacitorPlugin(name = "NotificationSound")
public class NotificationSoundPlugin extends Plugin {

    private static final String CHANNEL_PREFIX = "me2-sound-";
    private static final String MEDIA_DIR = Environment.DIRECTORY_NOTIFICATIONS + "/Me2/";

    @PluginMethod
    public void install(PluginCall call) {
        String data = call.getString("data");
        String fileName = safeName(call.getString("fileName", "sound"));
        String mimeType = call.getString("mimeType", "audio/mpeg");
        String channelName = call.getString("channelName", "Me2");
        if (data == null || data.isEmpty()) {
            call.reject("missing audio data");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.reject("notification channels need Android 8+");
            return;
        }
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            Uri uri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? saveToMediaStore(bytes, fileName, mimeType)
                : saveToPrivateFile(bytes, fileName);

            NotificationManager nm = getContext().getSystemService(NotificationManager.class);
            deleteCustomChannels(nm);
            String channelId = CHANNEL_PREFIX + System.currentTimeMillis();
            NotificationChannel channel = new NotificationChannel(channelId, channelName, NotificationManager.IMPORTANCE_HIGH);
            channel.setSound(uri, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            channel.enableVibration(true);
            nm.createNotificationChannel(channel);

            JSObject ret = new JSObject();
            ret.put("channelId", channelId);
            ret.put("uri", uri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("could not install sound: " + e.getMessage(), e);
        }
    }

    /** Back to the default sound: removes the custom channel and stored file. */
    @PluginMethod
    public void reset(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            deleteCustomChannels(getContext().getSystemService(NotificationManager.class));
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) deleteOurMedia(getContext().getContentResolver());
        call.resolve();
    }

    private Uri saveToMediaStore(byte[] bytes, String fileName, String mimeType) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        deleteOurMedia(resolver); // keep only the current sound
        ContentValues values = new ContentValues();
        values.put(MediaStore.Audio.Media.DISPLAY_NAME, fileName);
        values.put(MediaStore.Audio.Media.MIME_TYPE, mimeType);
        values.put(MediaStore.Audio.Media.RELATIVE_PATH, MEDIA_DIR);
        values.put(MediaStore.Audio.Media.IS_NOTIFICATION, 1);
        Uri uri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new Exception("MediaStore insert failed");
        try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) throw new Exception("cannot open output stream");
            out.write(bytes);
        }
        return uri;
    }

    private Uri saveToPrivateFile(byte[] bytes, String fileName) throws Exception {
        Context ctx = getContext();
        File dir = new File(ctx.getFilesDir(), "sounds");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("cannot create sounds dir");
        File file = new File(dir, fileName);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", file);
        ctx.grantUriPermission("com.android.systemui", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return uri;
    }

    private void deleteOurMedia(ContentResolver resolver) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        // Apps may delete the MediaStore items they created without any permission.
        resolver.delete(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            MediaStore.Audio.Media.RELATIVE_PATH + "=?", new String[] { MEDIA_DIR });
    }

    private void deleteCustomChannels(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        for (NotificationChannel c : nm.getNotificationChannels()) {
            if (c.getId().startsWith(CHANNEL_PREFIX)) nm.deleteNotificationChannel(c.getId());
        }
    }

    private static String safeName(String name) {
        String cleaned = name.replaceAll("[^A-Za-z0-9._-]", "_");
        return cleaned.isEmpty() ? "sound" : cleaned;
    }
}
