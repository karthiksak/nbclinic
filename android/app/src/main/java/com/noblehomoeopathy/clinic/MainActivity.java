package com.noblehomoeopathy.clinic;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {

    private WebView activePrintWebView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            EdgeToEdge.enable(this);
        } catch (Throwable ignored) {}

        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView webView = this.bridge.getWebView();
                webView.setVerticalScrollBarEnabled(false);
                webView.setHorizontalScrollBarEnabled(false);
                webView.addJavascriptInterface(new AndroidJsBridge(), "NHCAndroidBridge");
                webView.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        try {
                            Uri url = request != null ? request.getUrl() : null;
                            if (handleExternalOrIntentUrl(url)) {
                                return true;
                            }
                        } catch (Throwable ignored) {}
                        return super.shouldOverrideUrlLoading(view, request);
                    }

                    @Override
                    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                        // Recover gracefully if Android kills the WebView renderer process under low memory
                        if (!isFinishing() && !isDestroyed()) {
                            new Handler(Looper.getMainLooper()).post(() -> {
                                try {
                                    recreate();
                                } catch (Throwable ignored) {}
                            });
                        }
                        return true;
                    }
                });
                handleShortcutIntent(getIntent());
                String initialRoute = getIntent() != null ? getIntent().getStringExtra("nhc_route") : null;
                if (initialRoute == null || initialRoute.trim().isEmpty()) {
                    webView.post(() -> {
                        try {
                            if (!isFinishing() && !isDestroyed()) {
                                webView.loadUrl("https://localhost/tracker/");
                            }
                        } catch (Throwable ignored) {}
                    });
                }
            }
        } catch (Throwable ignored) {}
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShortcutIntent(intent);
    }

    @Override
    public void onDestroy() {
        try {
            if (activePrintWebView != null) {
                activePrintWebView.destroy();
                activePrintWebView = null;
            }
        } catch (Throwable ignored) {}
        super.onDestroy();
    }

    private void handleShortcutIntent(Intent intent) {
        try {
            if (intent == null || this.bridge == null || this.bridge.getWebView() == null) return;
            String route = intent.getStringExtra("nhc_route");
            if (route != null && route.startsWith("/") && route.length() < 256) {
                WebView webView = this.bridge.getWebView();
                webView.postDelayed(() -> {
                    try {
                        if (!isFinishing() && !isDestroyed()) {
                            webView.loadUrl("https://localhost" + route);
                        }
                    } catch (Throwable ignored) {}
                }, 150);
            }
        } catch (Throwable ignored) {}
    }

    private boolean handleExternalOrIntentUrl(Uri url) {
        if (url == null) return false;
        String scheme = url.getScheme() != null ? url.getScheme().toLowerCase() : "";
        String host = url.getHost() != null ? url.getHost().toLowerCase() : "";
        String rawUrl = url.toString();

        // Keep local Capacitor assets and Razorpay web checkout inside WebView
        if ("localhost".equals(host)) return false;
        if (("https".equals(scheme) || "http".equals(scheme)) &&
                (host.endsWith("razorpay.com") || host.endsWith("noblehomeo.vercel.app") || host.endsWith("noblehomoeopathy.com"))) {
            return false;
        }

        // Handle Android intent:// URIs (used by Razorpay UPI app switches)
        if ("intent".equals(scheme)) {
            try {
                Intent intent = Intent.parseUri(rawUrl, Intent.URI_INTENT_SCHEME);
                if (intent != null) {
                    if (intent.getPackage() != null || intent.resolveActivity(getPackageManager()) != null) {
                        startActivity(intent);
                        return true;
                    }
                    String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                    if (fallbackUrl != null) {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl)));
                        return true;
                    }
                }
            } catch (Exception e) {
                Toast.makeText(MainActivity.this, "No compatible payment app installed.", Toast.LENGTH_SHORT).show();
                return true;
            }
        }

        boolean isCustomScheme = "upi".equals(scheme) || "tez".equals(scheme) || "phonepe".equals(scheme) ||
                "paytmmp".equals(scheme) || "whatsapp".equals(scheme) || "tel".equals(scheme) ||
                "mailto".equals(scheme) || "geo".equals(scheme);

        boolean isExternalActionHost = host.contains("wa.me") || host.contains("whatsapp.com") ||
                host.contains("docs.google.com") || host.contains("maps.google.com") ||
                host.contains("g.page") || host.contains("analytics.google.com") ||
                host.contains("lookerstudio.google.com") ||
                ("www.google.com".equals(host) && url.getPath() != null && url.getPath().startsWith("/maps"));

        if (isCustomScheme || isExternalActionHost) {
            try {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW, url);
                startActivity(viewIntent);
            } catch (Throwable ex) {
                Toast.makeText(MainActivity.this, "Required app is not installed on this device.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        return false;
    }

    public class AndroidJsBridge {
        @JavascriptInterface
        public void printHtml(final String htmlContent, final String jobName) {
            new Handler(Looper.getMainLooper()).post(() -> doWebViewPrint(htmlContent, jobName));
        }

        @JavascriptInterface
        public void openExternalUrl(final String url) {
            if (url == null || url.trim().isEmpty()) return;
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    if (!isFinishing() && !isDestroyed()) {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    }
                } catch (Throwable ex) {
                    Toast.makeText(MainActivity.this, "Cannot open link on this device.", Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    private void doWebViewPrint(String htmlContent, String jobName) {
        if (htmlContent == null || isFinishing() || isDestroyed()) return;
        try {
            if (activePrintWebView != null) {
                try { activePrintWebView.destroy(); } catch (Throwable ignored) {}
                activePrintWebView = null;
            }
            WebView printView = new WebView(MainActivity.this);
            printView.getSettings().setJavaScriptEnabled(false);
            printView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    if (isFinishing() || isDestroyed()) return;
                    try {
                        PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                        if (printManager == null) {
                            Toast.makeText(MainActivity.this, "Print service unavailable.", Toast.LENGTH_SHORT).show();
                            return;
                        }
                        String safeJob = (jobName != null && !jobName.trim().isEmpty())
                                ? jobName.trim()
                                : "Noble_Homoeopathy_Guide";
                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(safeJob);
                        PrintAttributes attrs = new PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .build();
                        printManager.print(safeJob, adapter, attrs);
                    } catch (Throwable err) {
                        Toast.makeText(MainActivity.this, "Unable to open print preview.", Toast.LENGTH_SHORT).show();
                    }
                }
            });
            activePrintWebView = printView;
            printView.loadDataWithBaseURL("about:blank", htmlContent, "text/html", "UTF-8", null);
        } catch (Throwable t) {
            Toast.makeText(MainActivity.this, "Print unavailable on this device.", Toast.LENGTH_SHORT).show();
        }
    }
}
