package com.nexus11.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.net.URI;

public class MainActivity extends Activity {
    private static final String PREFS_NAME = "nexus11_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String DEFAULT_SERVER_URL = "https://nexus11-six.vercel.app";
    private static final String ACTION_CHANGE_SERVER = "com.nexus11.app.CHANGE_SERVER";

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_MIC_PERMISSION = 1002;

    private FrameLayout rootLayout;
    private LinearLayout webContainer;
    private WebView webView;
    private ProgressBar progressBar;
    private ScrollView setupScreen;
    private EditText urlInput;
    private TextView setupError;
    private LinearLayout errorScreen;
    private TextView errorDetail;

    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingWebPermission;
    private String configuredUrl = "";
    private String configuredOrigin = "";
    private boolean pageFailed = false;
    private long lastBackPress = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.BLACK);

        buildWebContainer();
        buildSetupScreen();
        buildErrorScreen();

        rootLayout.addView(webContainer, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        rootLayout.addView(errorScreen, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        rootLayout.addView(setupScreen, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(rootLayout);

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        configuredUrl = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);
        if (configuredUrl == null || configuredUrl.trim().isEmpty()) {
            configuredUrl = DEFAULT_SERVER_URL;
        }
        configuredOrigin = extractOrigin(configuredUrl);

        if (isChangeServerIntent(getIntent()) || configuredUrl.isEmpty() || configuredOrigin.isEmpty()) {
            showSetupScreen();
        } else {
            loadConfiguredServer();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (isChangeServerIntent(intent)) {
            showSetupScreen();
        }
    }

    private boolean isChangeServerIntent(Intent intent) {
        return intent != null && ACTION_CHANGE_SERVER.equals(intent.getAction());
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void buildWebContainer() {
        webContainer = new LinearLayout(this);
        webContainer.setOrientation(LinearLayout.VERTICAL);
        webContainer.setBackgroundColor(Color.BLACK);

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        LinearLayout.LayoutParams pbParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2));
        webContainer.addView(progressBar, pbParams);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setDisplayZoomControls(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return true;
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                if ("https".equals(scheme) && isSameOrigin(uri.toString())) {
                    return false;
                }
                openExternal(uri);
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                pageFailed = false;
                progressBar.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setVisibility(View.GONE);
                if (!pageFailed) {
                    showWebScreen();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    pageFailed = true;
                    String msg = error != null && error.getDescription() != null
                            ? error.getDescription().toString()
                            : "Could not reach server.";
                    showErrorScreen(msg);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setProgress(newProgress);
                progressBar.setVisibility(newProgress < 100 ? View.VISIBLE : View.GONE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams fileChooserParams) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker found.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (request == null || request.getOrigin() == null) return;
                String reqOrigin = extractOrigin(request.getOrigin().toString());
                if (!reqOrigin.equalsIgnoreCase(configuredOrigin)) {
                    request.deny();
                    return;
                }
                boolean wantsAudio = false;
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                        wantsAudio = true;
                    }
                }
                if (!wantsAudio) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    if (pendingWebPermission != null) {
                        pendingWebPermission.deny();
                    }
                    pendingWebPermission = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC_PERMISSION);
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                if (url != null) {
                    openExternal(Uri.parse(url));
                }
            }
        });

        LinearLayout.LayoutParams wvParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        webContainer.addView(webView, wvParams);
    }

    private void buildSetupScreen() {
        setupScreen = new ScrollView(this);
        setupScreen.setFillViewport(true);
        setupScreen.setBackgroundColor(Color.BLACK);

        LinearLayout inner = new LinearLayout(this);
        inner.setOrientation(LinearLayout.VERTICAL);
        inner.setGravity(Gravity.CENTER_VERTICAL);
        inner.setPadding(dp(24), dp(36), dp(24), dp(36));

        TextView brand = new TextView(this);
        brand.setText("NEXUS 11");
        brand.setTextColor(Color.WHITE);
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        brand.setLetterSpacing(0.12f);
        inner.addView(brand);

        TextView subtitle = new TextView(this);
        subtitle.setText("Connect this APK to your deployed HTTPS NEXUS 11 server.");
        subtitle.setTextColor(Color.parseColor("#A3A3A3"));
        subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        subtitle.setPadding(0, dp(8), 0, dp(24));
        inner.addView(subtitle);

        TextView label = new TextView(this);
        label.setText("SERVER URL (HTTPS)");
        label.setTextColor(Color.parseColor("#D4D4D4"));
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        label.setLetterSpacing(0.08f);
        label.setPadding(0, 0, 0, dp(8));
        inner.addView(label);

        urlInput = new EditText(this);
        urlInput.setHint("https://your-nexus11-domain.com");
        urlInput.setHintTextColor(Color.parseColor("#737373"));
        urlInput.setTextColor(Color.WHITE);
        urlInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        urlInput.setSingleLine(true);
        urlInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        urlInput.setImeOptions(EditorInfo.IME_ACTION_GO);
        urlInput.setPadding(dp(14), dp(14), dp(14), dp(14));
        urlInput.setBackground(borderedBox(Color.parseColor("#111111"), Color.parseColor("#404040"), dp(8)));
        urlInput.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_GO) {
                onConnectClicked();
                return true;
            }
            return false;
        });
        inner.addView(urlInput, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        setupError = new TextView(this);
        setupError.setTextColor(Color.parseColor("#E5E5E5"));
        setupError.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        setupError.setPadding(0, dp(10), 0, 0);
        setupError.setVisibility(View.GONE);
        inner.addView(setupError);

        Button connectBtn = new Button(this);
        connectBtn.setText("Connect");
        connectBtn.setAllCaps(false);
        connectBtn.setTextColor(Color.BLACK);
        connectBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        connectBtn.setTypeface(Typeface.DEFAULT_BOLD);
        connectBtn.setBackground(borderedBox(Color.WHITE, Color.WHITE, dp(8)));
        connectBtn.setOnClickListener(v -> onConnectClicked());
        LinearLayout.LayoutParams btnParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        btnParams.topMargin = dp(18);
        inner.addView(connectBtn, btnParams);

        if (configuredUrl != null && !configuredUrl.isEmpty()) {
            urlInput.setText(configuredUrl);
        }

        View divider = new View(this);
        divider.setBackgroundColor(Color.parseColor("#262626"));
        LinearLayout.LayoutParams divParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(1));
        divParams.topMargin = dp(28);
        divParams.bottomMargin = dp(16);
        inner.addView(divider, divParams);

        TextView note = new TextView(this);
        note.setText("No API keys, secrets, or mock data are included in this APK.\n\n"
                + "Cloudflare R2 stores your files, while the NEXUS 11 server requires HTTPS "
                + "plus Supabase auth/database configuration for login and synced data.\n\n"
                + "Tip: Long-press the NEXUS 11 app icon to reopen Server URL settings anytime.");
        note.setTextColor(Color.parseColor("#8A8A8A"));
        note.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        note.setLineSpacing(dp(2), 1.0f);
        inner.addView(note);

        setupScreen.addView(inner);
    }

    private void buildErrorScreen() {
        errorScreen = new LinearLayout(this);
        errorScreen.setOrientation(LinearLayout.VERTICAL);
        errorScreen.setGravity(Gravity.CENTER_VERTICAL);
        errorScreen.setBackgroundColor(Color.BLACK);
        errorScreen.setPadding(dp(24), dp(36), dp(24), dp(36));

        TextView title = new TextView(this);
        title.setText("Connection unavailable");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        errorScreen.addView(title);

        errorDetail = new TextView(this);
        errorDetail.setText("Check your internet connection and server URL.");
        errorDetail.setTextColor(Color.parseColor("#A3A3A3"));
        errorDetail.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        errorDetail.setPadding(0, dp(10), 0, dp(24));
        errorScreen.addView(errorDetail);

        Button retryBtn = new Button(this);
        retryBtn.setText("Retry");
        retryBtn.setAllCaps(false);
        retryBtn.setTextColor(Color.BLACK);
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        retryBtn.setBackground(borderedBox(Color.WHITE, Color.WHITE, dp(8)));
        retryBtn.setOnClickListener(v -> loadConfiguredServer());
        errorScreen.addView(retryBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));

        Button changeBtn = new Button(this);
        changeBtn.setText("Change Server URL");
        changeBtn.setAllCaps(false);
        changeBtn.setTextColor(Color.WHITE);
        changeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        changeBtn.setBackground(borderedBox(Color.parseColor("#111111"), Color.parseColor("#404040"), dp(8)));
        changeBtn.setOnClickListener(v -> showSetupScreen());
        LinearLayout.LayoutParams changeParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        changeParams.topMargin = dp(12);
        errorScreen.addView(changeBtn, changeParams);
    }

    private void onConnectClicked() {
        String raw = urlInput.getText().toString().trim();
        if (raw.endsWith("/")) {
            raw = raw.substring(0, raw.length() - 1);
        }
        String origin = extractOrigin(raw);
        if (!raw.toLowerCase().startsWith("https://") || origin.isEmpty()) {
            setupError.setText("Please enter a valid HTTPS URL (example: https://nexus11.example.com).");
            setupError.setVisibility(View.VISIBLE);
            return;
        }
        setupError.setVisibility(View.GONE);
        configuredUrl = raw;
        configuredOrigin = origin;

        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_SERVER_URL, configuredUrl)
                .apply();

        loadConfiguredServer();
    }

    private void loadConfiguredServer() {
        pageFailed = false;
        showWebScreen();
        webView.loadUrl(configuredUrl);
    }

    private void showSetupScreen() {
        if (urlInput != null && !configuredUrl.isEmpty()) {
            urlInput.setText(configuredUrl);
        }
        setupScreen.setVisibility(View.VISIBLE);
        errorScreen.setVisibility(View.GONE);
        webContainer.setVisibility(View.GONE);
    }

    private void showWebScreen() {
        setupScreen.setVisibility(View.GONE);
        errorScreen.setVisibility(View.GONE);
        webContainer.setVisibility(View.VISIBLE);
    }

    private void showErrorScreen(String message) {
        errorDetail.setText(message + "\n\nServer: " + configuredUrl);
        setupScreen.setVisibility(View.GONE);
        webContainer.setVisibility(View.GONE);
        errorScreen.setVisibility(View.VISIBLE);
    }

    private String extractOrigin(String url) {
        if (url == null || url.isEmpty()) return "";
        try {
            URI uri = new URI(url);
            if (uri.getScheme() == null || uri.getHost() == null) return "";
            int port = uri.getPort();
            String origin = uri.getScheme().toLowerCase() + "://" + uri.getHost().toLowerCase();
            if (port != -1) origin += ":" + port;
            return origin;
        } catch (Exception e) {
            return "";
        }
    }

    private boolean isSameOrigin(String url) {
        return !configuredOrigin.isEmpty() && configuredOrigin.equalsIgnoreCase(extractOrigin(url));
    }

    private void openExternal(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Cannot open link.", Toast.LENGTH_SHORT).show();
        }
    }

    private GradientDrawable borderedBox(int fill, int stroke, int radiusPx) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(fill);
        gd.setStroke(dp(1), stroke);
        gd.setCornerRadius(radiusPx);
        return gd;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (fileCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                fileCallback.onReceiveValue(results);
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_MIC_PERMISSION && pendingWebPermission != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                pendingWebPermission.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            } else {
                pendingWebPermission.deny();
            }
            pendingWebPermission = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    public void onBackPressed() {
        if (setupScreen.getVisibility() == View.VISIBLE && !configuredUrl.isEmpty()) {
            showWebScreen();
            return;
        }
        if (webContainer.getVisibility() == View.VISIBLE && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPress < 2000) {
            super.onBackPressed();
        } else {
            lastBackPress = now;
            Toast.makeText(this, "Press back again to exit", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
