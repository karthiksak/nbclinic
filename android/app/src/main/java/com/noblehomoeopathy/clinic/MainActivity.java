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
import android.speech.RecognizerIntent;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.ArrayList;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private WebView activePrintWebView;
    private String pendingSpeechTargetId = "";
    private ActivityResultLauncher<Intent> speechLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        speechLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                String targetId = pendingSpeechTargetId != null ? pendingSpeechTargetId : "";
                pendingSpeechTargetId = "";
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                    String spoken = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                    dispatchJsCallback("window.__nhcOnVoiceResult", targetId, spoken);
                } else {
                    dispatchJsCallback("window.__nhcOnVoiceResult", targetId, "");
                }
            }
        );
        super.onCreate(savedInstanceState);
        try {
            EdgeToEdge.enable(this);
        } catch (Throwable ignored) {}

        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView webView = this.bridge.getWebView();
                webView.setBackgroundColor(0xFFF4F8FC);
                webView.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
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

        @JavascriptInterface
        public void shareText(final String title, final String text) {
            if (text == null || text.trim().isEmpty()) return;
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                    if (title != null && !title.trim().isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                    }
                    startActivity(Intent.createChooser(sendIntent, title != null ? title : "Share"));
                } catch (Throwable ex) {
                    Toast.makeText(MainActivity.this, "No sharing app available.", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void startVoiceDictation(final String targetId) {
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    if (isFinishing() || isDestroyed()) return;
                    pendingSpeechTargetId = targetId != null ? targetId : "";
                    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
                    intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak clinical notes...");
                    speechLauncher.launch(intent);
                } catch (ActivityNotFoundException ex) {
                    Toast.makeText(MainActivity.this, "Voice typing service unavailable on this device.", Toast.LENGTH_SHORT).show();
                    dispatchJsCallback("window.__nhcOnVoiceResult", targetId != null ? targetId : "", "__UNAVAILABLE__");
                } catch (Throwable ex) {
                    dispatchJsCallback("window.__nhcOnVoiceResult", targetId != null ? targetId : "", "");
                }
            });
        }

        @JavascriptInterface
        public boolean canUseBiometric() {
            try {
                BiometricManager bm = BiometricManager.from(MainActivity.this);
                int authenticators = BiometricManager.Authenticators.BIOMETRIC_WEAK
                        | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
                return bm.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public void authenticateBiometric(final String title, final String subtitle) {
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    if (isFinishing() || isDestroyed()) return;
                    BiometricPrompt.AuthenticationCallback cb = new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            dispatchJsCallback("window.__nhcOnBiometricResult", "true", "Unlocked");
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            dispatchJsCallback("window.__nhcOnBiometricResult", "false", errString.toString());
                        }

                        @Override
                        public void onAuthenticationFailed() {
                            // Prompt stays open for retry
                        }
                    };
                    BiometricPrompt prompt = new BiometricPrompt(
                            MainActivity.this,
                            ContextCompat.getMainExecutor(MainActivity.this),
                            cb
                    );
                    BiometricPrompt.PromptInfo.Builder infoBuilder = new BiometricPrompt.PromptInfo.Builder()
                            .setTitle(title != null && !title.isEmpty() ? title : "Unlock Noble Clinical OS")
                            .setSubtitle(subtitle != null && !subtitle.isEmpty() ? subtitle : "Verify identity to open Doctor Portal")
                            .setAllowedAuthenticators(
                                BiometricManager.Authenticators.BIOMETRIC_WEAK
                                | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                            );
                    prompt.authenticate(infoBuilder.build());
                } catch (Throwable ex) {
                    dispatchJsCallback("window.__nhcOnBiometricResult", "false", "Biometric lock unavailable on this device.");
                }
            });
        }

        @JavascriptInterface
        public void haptic(final String style) {
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    if (MainActivity.this.bridge == null || MainActivity.this.bridge.getWebView() == null) return;
                    WebView webView = MainActivity.this.bridge.getWebView();
                    String s = style != null ? style.toLowerCase() : "light";
                    int flag = HapticFeedbackConstants.KEYBOARD_TAP;
                    if ("error".equals(s) && Build.VERSION.SDK_INT >= 30) {
                        flag = HapticFeedbackConstants.REJECT;
                    } else if ("success".equals(s) && Build.VERSION.SDK_INT >= 30) {
                        flag = HapticFeedbackConstants.CONFIRM;
                    } else if ("medium".equals(s) || "heavy".equals(s)) {
                        flag = HapticFeedbackConstants.CONTEXT_CLICK;
                    }
                    webView.performHapticFeedback(flag);
                } catch (Throwable ignored) {}
            });
        }
    }

    private void dispatchJsCallback(final String fnName, final String arg1, final String arg2) {
        try {
            if (this.bridge == null || this.bridge.getWebView() == null) return;
            final WebView webView = this.bridge.getWebView();
            final String js = "if (typeof " + fnName + " === 'function') { "
                    + fnName + "(" + JSONObject.quote(arg1 != null ? arg1 : "") + ", "
                    + JSONObject.quote(arg2 != null ? arg2 : "") + "); }";
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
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
