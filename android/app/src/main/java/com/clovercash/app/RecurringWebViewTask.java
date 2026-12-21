package com.clovercash.app;

import android.content.Context;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

final class RecurringWebViewTask {
    private static final String TAG = "RecurringBackground";
    private static final long TIMEOUT_MILLIS = 45_000;

    interface Callback {
        void complete(boolean success, String message);
    }

    private RecurringWebViewTask() {}

    static void run(Context context, String baseUrl, Callback callback) {
        Uri appUri = baseUrl == null ? null : Uri.parse(baseUrl);
        if (appUri == null || !"https".equals(appUri.getScheme()) || appUri.getHost() == null) {
            callback.complete(false, "Invalid local app URL.");
            return;
        }

        String rootUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        Handler mainHandler = new Handler(Looper.getMainLooper());
        AtomicBoolean started = new AtomicBoolean();
        CompletionState completion = new CompletionState(mainHandler, callback);
        completion.timeout = () -> completion.finish(false, "Timed out waiting for recurring entries to be saved.");

        mainHandler.post(() -> {
            try {
                if (completion.completed.get()) return;
                WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                    .setDomain(appUri.getHost())
                    .addPathHandler("/public/", path -> assetResponse(context.getAssets(), path))
                    .build();

                WebView webView = new WebView(context);
                completion.workerView.set(webView);
                webView.getSettings().setJavaScriptEnabled(true);
                webView.getSettings().setDomStorageEnabled(true);
                webView.addJavascriptInterface(new CompletionBridge(mainHandler, completion), "RecurringWorkerBridge");
                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                        return assetLoader.shouldInterceptRequest(request.getUrl());
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (url.startsWith(rootUrl + "/public/recurring-worker.html") && started.compareAndSet(false, true)) {
                            view.evaluateJavascript("window.runRecurringWorker()", null);
                        }
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                        if (request.isForMainFrame()) {
                            Log.e(TAG, "Could not load the recurring worker page: " + error.getDescription());
                            completion.finish(false, error.getDescription().toString());
                        }
                    }

                    @Override
                    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                        Log.e(TAG, "Recurring worker WebView renderer stopped.");
                        completion.finish(false, "Worker WebView renderer stopped.");
                        return true;
                    }
                });
                mainHandler.postDelayed(completion.timeout, TIMEOUT_MILLIS);
                webView.loadUrl(rootUrl + "/public/recurring-worker.html");
            } catch (RuntimeException error) {
                Log.e(TAG, "Could not start the recurring worker WebView.", error);
                completion.finish(false, error.getMessage() == null ? error.toString() : error.getMessage());
            }
        });
    }

    private static WebResourceResponse assetResponse(AssetManager assets, String path) {
        if (path == null || path.contains("..") || path.contains("\\")) return null;
        try {
            InputStream stream = assets.open("public/" + path);
            String extension = MimeTypeMap.getFileExtensionFromUrl(path);
            String mimeType = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
            return new WebResourceResponse(mimeType == null ? "application/octet-stream" : mimeType, "UTF-8", stream);
        } catch (IOException error) {
            Log.e(TAG, "Could not load background asset: " + path, error);
            return null;
        }
    }

    public static final class CompletionBridge {
        private final Handler mainHandler;
        private final CompletionState completion;

        private CompletionBridge(Handler mainHandler, CompletionState completion) {
            this.mainHandler = mainHandler;
            this.completion = completion;
        }

        @JavascriptInterface
        public void complete(boolean success, String message) {
            mainHandler.post(() -> completion.finish(success, message));
        }
    }

    private static final class CompletionState {
        private final Handler mainHandler;
        private final Callback callback;
        private final AtomicBoolean completed = new AtomicBoolean();
        private final AtomicReference<WebView> workerView = new AtomicReference<>();
        private Runnable timeout;

        private CompletionState(Handler mainHandler, Callback callback) {
            this.mainHandler = mainHandler;
            this.callback = callback;
        }

        private void finish(boolean success, String message) {
            if (!completed.compareAndSet(false, true)) return;
            mainHandler.removeCallbacks(timeout);
            WebView webView = workerView.getAndSet(null);
            if (webView != null) {
                webView.stopLoading();
                webView.destroy();
            }
            callback.complete(success, message);
        }
    }
}
