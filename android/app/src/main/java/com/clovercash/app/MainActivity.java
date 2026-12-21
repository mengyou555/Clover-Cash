package com.clovercash.app;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.WebViewListener;

import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;

// Implements the social-login marker interface: the plugin only allows extra scopes (Drive
// appdata, for backups) once the Google authorization result is forwarded below.
public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {
    private boolean rendererRecoveryScheduled;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App-local plugins must be registered before the bridge starts.
        registerPlugin(NotificationSoundPlugin.class);
        registerPlugin(SlipSharePlugin.class);
        registerPlugin(SlipScanPlugin.class);
        registerPlugin(NotificationReaderPlugin.class);
        registerPlugin(RecurringBackgroundPlugin.class);
        super.onCreate(savedInstanceState);
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                if (!rendererRecoveryScheduled) {
                    rendererRecoveryScheduled = true;
                    new Handler(Looper.getMainLooper()).post(() -> {
                        Intent restart = new Intent(getIntent());
                        restart.setClass(MainActivity.this, MainActivity.class);
                        restart.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                        finish();
                        startActivity(restart);
                    });
                }
                return true;
            }
        });
        RecurringBackgroundWork.schedule(getApplicationContext(), getBridge().getLocalUrl());
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN || requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) return;
        PluginHandle handle = getBridge().getPlugin("SocialLogin");
        if (handle != null && handle.getInstance() instanceof SocialLoginPlugin) {
            ((SocialLoginPlugin) handle.getInstance()).handleGoogleLoginIntent(requestCode, data);
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}
}
