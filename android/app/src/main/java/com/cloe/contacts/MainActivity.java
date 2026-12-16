package com.cloe.contacts;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.role.RoleManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.ContentObserver;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.telephony.PhoneNumberUtils;
import android.telephony.SmsManager;
import android.window.SplashScreenView;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.Log;
import android.util.Base64;
import androidx.webkit.WebViewAssetLoader;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.provider.Telephony;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Arrays;
import java.nio.charset.StandardCharsets;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.security.KeyStore;
import java.util.concurrent.atomic.AtomicLong;
import javax.net.ssl.HttpsURLConnection;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.io.RandomAccessFile;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Future;
import java.util.Set;
import androidx.core.content.res.ResourcesCompat;

public final class MainActivity extends FragmentActivity {
    private static final String WEB_ASSET_BASE_URL = "https://appassets.androidplatform.net/assets/";
    private static final int SMS_PERMISSION_REQUEST = 8;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 9;
    private static final int SMS_ROLE_REQUEST = 10;
    private static final int CONTACTS_PERMISSION_REQUEST = 11;
    private static final int FILE_CHOOSER_REQUEST = 12;
    private static final String[] SMS_PERMISSIONS = {
            Manifest.permission.READ_SMS,
            Manifest.permission.RECEIVE_SMS,
            Manifest.permission.SEND_SMS
    };
    private static final String NOTIFICATION_CHANNEL_ID = "incoming_sms_v5";
    private static final String SMS_CACHE_PREFERENCES = "sms_conversation_cache_v1";
    private static final String SMS_CACHE_KEY = "conversations";
    private static final String SMS_CACHE_ENCRYPTED_PREFIX = "enc:v1:";
    private static final String SMS_CACHE_KEY_ALIAS = "cloe_sms_cache_encryption_v1";
    private static final int SMS_CACHE_IV_LENGTH_BYTES = 12;
    private static final String APP_LOCK_PREFERENCES = "app_lock_preferences_v1";
    private static final String APP_LOCK_ENABLED_KEY = "enabled";
    private static final String APP_LOCK_FIRST_PROMPT_KEY = "first_prompt_shown";
    private static final long MAX_RELATED_APP_APK_BYTES = 512L * 1024L * 1024L;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private WebViewAssetLoader webViewAssetLoader;
    private OtaBundleManager otaBundleManager;
    private FrameLayout rootLayout;
    private View splashOverlay;
    private SplashScreenView systemSplashView;
    private boolean pageContentVisible;
    private boolean messagesPageLoaded;
    private boolean startupSetupInProgress = true;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService smsRefreshExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService relatedAppDownloadExecutor = Executors.newFixedThreadPool(4);
    private final ExecutorService relatedAppDownloadCoordinator = Executors.newSingleThreadExecutor();
    private final Set<HttpsURLConnection> activeRelatedAppConnections = ConcurrentHashMap.newKeySet();
    private final Object relatedAppDownloadLock = new Object();
    private final AtomicLong relatedAppDownloadGeneration = new AtomicLong();
    private final Object smsCacheLock = new Object();
    private String cachedSmsConversations;
    private String appThemeOverride;
    private boolean smsCacheRefreshInProgress;
    private ContentObserver smsObserver;
    private Runnable pendingSmsRefresh;
    private String pendingThreadId;
    private String pendingComposePhone;
    private String pendingComposeBody;
    private FrameLayout appLockOverlay;
    private boolean appLocked;
    private boolean chatLockOverlayVisible;
    private int chatLockPreviousStatusBarColor;
    private int chatLockPreviousNavigationBarColor;
    private int chatLockPreviousSystemUiVisibility;
    private boolean appLockPromptInProgress;
    private boolean appLockAutoPromptAttempted;
    private Boolean requestedAppLockState;
    private volatile String activeRelatedAppDownloadId;
    private volatile HttpsURLConnection activeRelatedAppConnection;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createNotificationChannel();
        clearNotificationsFromOlderVersion();
        capturePendingIntent(getIntent());
        loadCachedSmsConversations();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            getSplashScreen().setOnExitAnimationListener(splashView -> {
                if (pageContentVisible) {
                    splashView.remove();
                } else {
                    systemSplashView = splashView;
                    addSystemSplashLogo(splashView);
                    addSystemSplashBranding(splashView);
                }
            });
        }

        if (getActionBar() != null) getActionBar().hide();
        applySystemTheme();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.TRANSPARENT);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        webView.addJavascriptInterface(new MessagesBridge(), "AndroidMessages");
        otaBundleManager = new OtaBundleManager(this);
        WebViewAssetLoader.PathHandler packagedAssets = new WebViewAssetLoader.AssetsPathHandler(this);
        webViewAssetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", path -> {
                WebResourceResponse otaResponse = otaBundleManager.openAsset(path);
                return otaResponse != null ? otaResponse : packagedAssets.handle(path);
            })
                .build();
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                WebResourceResponse response = webViewAssetLoader.shouldInterceptRequest(uri);
                if (response != null
                        && "appassets.androidplatform.net".equals(uri.getHost())
                        && "/assets/www/index.html".equals(uri.getPath())) {
                    Map<String, String> headers = response.getResponseHeaders();
                    Map<String, String> securedHeaders = headers == null
                            ? new HashMap<>()
                            : new HashMap<>(headers);
                    securedHeaders.put("Content-Security-Policy",
                            "script-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
                    response.setResponseHeaders(securedHeaders);
                }
                return response;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openExternalLink(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openExternalLink(Uri.parse(url));
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                if (!isAppPage(url)) {
                    view.stopLoading();
                    openExternalLink(Uri.parse(url));
                }
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                if (isAppPage(url)) {
                    pageContentVisible = true;
                    runOnUiThread(MainActivity.this::hideSplash);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (isAppPage(url)) {
                    pageContentVisible = true;
                    runOnUiThread(MainActivity.this::hideSplash);
                    messagesPageLoaded = true;
                    view.evaluateJavascript("if (typeof refreshDeviceMessages === 'function') refreshDeviceMessages()", null);
                    openPendingThread();
                    openPendingCompose();
                }
                if (appLocked) {
                    view.evaluateJavascript("window.dispatchEvent(new Event('cloeapplockshow'))", null);
                }
            }
        });
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    startActivityForResult(fileChooserParams.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException exception) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.e("CloeWebView", consoleMessage.message() + " @ "
                        + consoleMessage.sourceId() + ':' + consoleMessage.lineNumber());
                return true;
            }
        });
        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.TRANSPARENT);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            splashOverlay = createSplashOverlay();
            rootLayout.addView(splashOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        appLocked = isAppLockEnabled();
        if (appLocked) showAppLockOverlay();
        setContentView(rootLayout);
        loadMessagesPage();
        checkForOtaUpdate();
    }

    private void checkForOtaUpdate() {
        if (otaBundleManager == null) return;
        otaBundleManager.checkForUpdate(() -> runOnUiThread(() -> {
            if (webView != null && messagesPageLoaded) {
                messagesPageLoaded = false;
                webView.reload();
            }
        }));
    }

    private void addSystemSplashBranding(SplashScreenView splashView) {
        TextView branding = new TextView(this);
        branding.setText("Paltech");
        branding.setSingleLine(true);
        branding.setIncludeFontPadding(false);
        branding.setTextColor(Color.parseColor(isSystemDarkMode() ? "#E6EDF3" : "#1D5E9D"));
        branding.setTextSize(12);
        branding.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        branding.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams brandingParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        brandingParams.bottomMargin = Math.round(52 * getResources().getDisplayMetrics().density);
        splashView.addView(branding, brandingParams);
    }

    private void addSystemSplashLogo(SplashScreenView splashView) {
        TextView logo = createCloeSplashLogo();
        splashView.addView(logo, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER));
    }

    private TextView createCloeSplashLogo() {
        TextView logo = new TextView(this);
        logo.setText("Cloe");
        logo.setIncludeFontPadding(false);
        logo.setTextColor(Color.WHITE);
        logo.setTextSize(60);
        Typeface calligraphicFont = ResourcesCompat.getFont(this, R.font.dancingscript);
        if (calligraphicFont != null) {
            logo.setTypeface(calligraphicFont, Typeface.NORMAL);
        }
        logo.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        logo.setGravity(Gravity.CENTER);
        logo.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
        logo.setAlpha(1f);
        logo.setShadowLayer(0f, 0f, 0f, Color.TRANSPARENT);
        return logo;
    }

    private View createSplashOverlay() {
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        int background = Color.parseColor("#111820");

        FrameLayout splash = new FrameLayout(this);
        splash.setBackgroundColor(background);
        TextView logo = createCloeSplashLogo();
        splash.addView(logo, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER));

            TextView branding = new TextView(this);
            branding.setText("Paltech");
            branding.setSingleLine(true);
            branding.setIncludeFontPadding(false);
            branding.setTextColor(Color.parseColor(dark ? "#E6EDF3" : "#1D5E9D"));
            branding.setTextSize(12);
            branding.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        branding.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams brandingParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        brandingParams.bottomMargin = Math.round(52 * getResources().getDisplayMetrics().density);
        splash.addView(branding, brandingParams);

        return splash;
    }

    private void hideSplash() {
        if (rootLayout == null) return;
        if (splashOverlay != null) {
            rootLayout.removeView(splashOverlay);
            splashOverlay = null;
        }
        if (systemSplashView != null) {
            systemSplashView.remove();
            systemSplashView = null;
        }
    }

    private void applySystemTheme() {
        boolean dark = isAppDarkMode();
        Window window = getWindow();
        View decorView = window.getDecorView();
        decorView.setBackgroundColor(Color.TRANSPARENT);
        window.setStatusBarColor(getAppCanvasColor());
        window.setNavigationBarColor(getAppCanvasColor());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        int flags = decorView.getSystemUiVisibility()
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
        int lightBarFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            lightBarFlags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decorView.setSystemUiVisibility(dark ? flags & ~lightBarFlags : flags | lightBarFlags);
    }

    private int getAppCanvasColor() {
        return Color.parseColor(isAppDarkMode() ? "#111820" : "#f5f7f8");
    }

    private void setChatLockOverlayVisible(boolean visible) {
        if (chatLockOverlayVisible == visible) return;
        chatLockOverlayVisible = visible;

        Window window = getWindow();
        View decorView = window.getDecorView();
        if (visible) {
            chatLockPreviousStatusBarColor = window.getStatusBarColor();
            chatLockPreviousNavigationBarColor = window.getNavigationBarColor();
            chatLockPreviousSystemUiVisibility = decorView.getSystemUiVisibility();

            int canvasColor = getAppCanvasColor();
            float visibleBackground = 0.1f;
            int dimmedColor = Color.rgb(
                    Math.round(Color.red(canvasColor) * visibleBackground),
                    Math.round(Color.green(canvasColor) * visibleBackground),
                    Math.round(Color.blue(canvasColor) * visibleBackground));
            window.setStatusBarColor(dimmedColor);
            window.setNavigationBarColor(dimmedColor);

            int lightBarFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                lightBarFlags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            decorView.setSystemUiVisibility(chatLockPreviousSystemUiVisibility & ~lightBarFlags);
            return;
        }

        window.setStatusBarColor(chatLockPreviousStatusBarColor);
        window.setNavigationBarColor(chatLockPreviousNavigationBarColor);
        decorView.setSystemUiVisibility(chatLockPreviousSystemUiVisibility);
    }

    private boolean isAppDarkMode() {
        if ("dark".equals(appThemeOverride)) return true;
        if ("light".equals(appThemeOverride)) return false;
        return isSystemDarkMode();
    }

    private boolean isSystemDarkMode() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private boolean openExternalLink(Uri uri) {
        if (isDevelopmentServerUrl(uri)) return false;
        if (isWebAssetLoaderUrl(uri)) return false;
        String scheme = uri.getScheme();
        if ("file".equals(scheme) && uri.getPath() != null
                && uri.getPath().startsWith("/android_asset/www/")) {
            return false;
        }
        if (scheme == null) return true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (android.content.ActivityNotFoundException ignored) {
            Log.w("Cloe", "No installed app can handle link: " + scheme);
        }
        return true;
    }

    private boolean isDevelopmentServerUrl(Uri uri) {
        return BuildConfig.DEBUG
                && "http".equals(uri.getScheme())
                && "127.0.0.1".equals(uri.getHost())
                && uri.getPort() == 5173;
    }

    private boolean isWebAssetLoaderUrl(Uri uri) {
        return "https".equals(uri.getScheme())
                && "appassets.androidplatform.net".equals(uri.getHost())
                && uri.getPath() != null
                && uri.getPath().startsWith("/assets/www/");
    }

    private boolean isAppPage(String url) {
        return url.equals(WEB_ASSET_BASE_URL + "www/index.html")
                || url.equals("file:///android_asset/www/index.html")
                || (BuildConfig.DEBUG && url.startsWith(BuildConfig.WEB_APP_URL));
    }

    private boolean hasSmsPermission() {
        return checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasAllSmsPermissions() {
        for (String permission : SMS_PERMISSIONS) {
            if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private void continueStartupSetup() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && !hasAllSmsPermissions()) {
            requestPermissions(SMS_PERMISSIONS, SMS_PERMISSION_REQUEST);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, CONTACTS_PERMISSION_REQUEST);
            return;
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION_REQUEST);
            return;
        }
        startupSetupInProgress = false;
        MessagesBridge bridge = new MessagesBridge();
        if (!bridge.isDefaultSmsApp()) {
            bridge.launchDefaultSmsRoleRequest();
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    NOTIFICATION_CHANNEL_ID, "Incoming messages", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Notifications for incoming text messages");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    private void clearNotificationsFromOlderVersion() {
        int currentVersion = BuildConfig.VERSION_CODE;
        android.content.SharedPreferences preferences = getSharedPreferences("notification_version", MODE_PRIVATE);
        if (preferences.getInt("version", 0) != currentVersion) {
            getSystemService(NotificationManager.class).cancelAll();
            preferences.edit().putInt("version", currentVersion).apply();
        }
    }

    private void openPendingThread() {
        if (pendingThreadId == null || !messagesPageLoaded || webView == null) return;
        String threadId = pendingThreadId;
        pendingThreadId = null;
        int notificationId = getIntent().getIntExtra("notification_id", 0);
        if (getIntent().getBooleanExtra("dismiss_notification", false)) {
            getSystemService(NotificationManager.class).cancel(notificationId);
        }
        webView.evaluateJavascript("if (typeof openThreadFromNotification === 'function') openThreadFromNotification("
                + JSONObject.quote(threadId) + ")", null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        capturePendingIntent(intent);
        openPendingThread();
        openPendingCompose();
    }

    private void capturePendingIntent(Intent intent) {
        pendingThreadId = intent.getStringExtra("open_thread");
        pendingComposePhone = null;
        pendingComposeBody = null;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            CharSequence sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (sharedText != null) pendingComposeBody = sharedText.toString();
            return;
        }
        Uri data = intent.getData();
        if (data != null && "cloe".equals(data.getScheme())
                && "login-callback".equals(data.getHost())) {
            if (webView != null) webView.loadUrl(data.toString());
            return;
        }
        if (data != null && (Intent.ACTION_SENDTO.equals(intent.getAction())
                || Intent.ACTION_VIEW.equals(intent.getAction()))) {
            pendingComposePhone = data.getSchemeSpecificPart();
        }
        String body = intent.getStringExtra("sms_body");
        if (body == null) {
            CharSequence sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (sharedText != null) body = sharedText.toString();
        }
        pendingComposeBody = body;
    }

    private void openPendingCompose() {
        if (!messagesPageLoaded || webView == null
                || (pendingComposePhone == null && pendingComposeBody == null)) return;
        String phone = pendingComposePhone;
        String body = pendingComposeBody;
        pendingComposePhone = null;
        pendingComposeBody = null;
        if (phone != null) {
            webView.evaluateJavascript("if (typeof openConversationForNumber === 'function') openConversationForNumber("
                    + JSONObject.quote(phone) + ", " + JSONObject.quote(body == null ? "" : body) + ")", null);
        } else {
            webView.evaluateJavascript("if (typeof openSharedMessage === 'function') openSharedMessage("
                    + JSONObject.quote(body) + ")", null);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST) {
            ValueCallback<Uri[]> callback = filePathCallback;
            filePathCallback = null;
            if (callback != null) {
                callback.onReceiveValue(resultCode == Activity.RESULT_OK && data != null
                        ? WebChromeClient.FileChooserParams.parseResult(resultCode, data)
                        : null);
            }
            return;
        }
        if (requestCode == SMS_ROLE_REQUEST && webView != null && messagesPageLoaded) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('smsrolechanged'))", null);
        }
    }

    private void loadMessagesPage() {
        if (webView != null && !messagesPageLoaded) {
            String pageUrl = BuildConfig.DEBUG && !BuildConfig.WEB_APP_URL.isEmpty()
                    ? BuildConfig.WEB_APP_URL
                    : WEB_ASSET_BASE_URL + "www/index.html";
            webView.loadUrl(pageUrl);
        }
    }

    private void notifyMessagesPage() {
        if (webView != null && messagesPageLoaded) {
            runOnUiThread(() -> {
                if (webView != null && messagesPageLoaded) {
                    webView.evaluateJavascript("window.dispatchEvent(new Event('smspermissionchanged'))", null);
                }
            });
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == SMS_PERMISSION_REQUEST) {
            notifyMessagesPage();
        } else if (requestCode == CONTACTS_PERMISSION_REQUEST) {
            synchronized (smsCacheLock) {
                cachedSmsConversations = null;
            }
            notifyMessagesPage();
        } else if (requestCode == NOTIFICATION_PERMISSION_REQUEST) {
            notifyMessagesPage();
        }
        if ((requestCode == SMS_PERMISSION_REQUEST || requestCode == CONTACTS_PERMISSION_REQUEST
                || requestCode == NOTIFICATION_PERMISSION_REQUEST) && startupSetupInProgress) {
            mainHandler.post(this::continueStartupSetup);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        checkForOtaUpdate();
        if (isAppLockEnabled() && appLocked && !appLockPromptInProgress
                && !appLockAutoPromptAttempted) {
            appLockAutoPromptAttempted = true;
            beginBiometricAuthentication(null);
        } else if (!isAppLockEnabled()) {
            appLocked = false;
            appLockAutoPromptAttempted = false;
            hideAppLockOverlay();
        }
        if (hasSmsPermission()) {
            registerSmsObserverIfNeeded();
        } else {
            unregisterSmsObserver();
            synchronized (smsCacheLock) {
                cachedSmsConversations = null;
            }
        }
        if (webView != null && messagesPageLoaded) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('systemthemechanged'))", null);
        }
        requestSmsCacheRefresh();
        notifyMessagesPage();
    }

    @Override
    protected void onStop() {
        if (isAppLockEnabled()) {
            appLocked = true;
            if (!appLockPromptInProgress) appLockAutoPromptAttempted = false;
            showAppLockOverlay();
        }
        super.onStop();
    }

    private boolean isAppLockEnabled() {
        return getSharedPreferences(APP_LOCK_PREFERENCES, MODE_PRIVATE)
                .getBoolean(APP_LOCK_ENABLED_KEY, false);
    }

    private String getRelatedAppDownloadUrl(String appId) {
        switch (appId == null ? "" : appId) {
            case "somalux":
                return "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Somalux/Somalux.apk";
            case "pokie":
                return "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/PlayPal/PlayPal.apk";
            case "joblink":
                return "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Joblink/Joblink.apk";
            case "luminar":
                return "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Luminar/Luminar.apk";
            case "staylink":
                return "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/StayLink/Staylink.apk";
            case "simless":
                return "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Simles/simless.apk";
            case "cloe-messages":
                return "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Cloe/Cloe.apk";
            default:
                return null;
        }
    }

    private String[] getRelatedAppPackageNames(String appId) {
        switch (appId == null ? "" : appId) {
            case "somalux": return new String[]{"com.somalux.app", "com.somalux"};
            case "pokie": return new String[]{"com.playerpal.app", "com.playerpal", "com.playpal"};
            case "joblink": return new String[]{"com.joblink.app", "com.joblink"};
            case "luminar": return new String[]{"com.luminar.app", "com.luminar"};
            case "staylink": return new String[]{"com.staylink.app", "com.staylink"};
            case "simless": return new String[]{"com.simles.contacts"};
            case "cloe-messages": return new String[]{"com.paltech.cloe"};
            case "cloe": return new String[]{"com.cloe.contacts"};
            default: return new String[0];
        }
    }

    private File getRelatedAppApkFile(String appId) {
        return new File(new File(getCacheDir(), "related-app-apks"), appId + ".apk");
    }

    private boolean isRelatedAppDownloaded(String appId) {
        File apkFile = getRelatedAppApkFile(appId);
        return apkFile.isFile() && isValidRelatedAppApk(appId, apkFile);
    }

    private boolean isValidRelatedAppApk(String appId, File apkFile) {
        if (getRelatedAppDownloadUrl(appId) == null || !apkFile.isFile() || apkFile.length() == 0) return false;
        android.content.pm.PackageInfo packageInfo = getPackageManager().getPackageArchiveInfo(
                apkFile.getAbsolutePath(), 0);
        if (packageInfo == null || packageInfo.packageName == null) return false;
        for (String packageName : getRelatedAppPackageNames(appId)) {
            if (packageName.equals(packageInfo.packageName)) return true;
        }
        return false;
    }

    private boolean startRelatedAppDownload(String appId) {
        String downloadUrl = getRelatedAppDownloadUrl(appId);
        if (downloadUrl == null || isRelatedAppDownloaded(appId)) return false;

        long requestGeneration;
        synchronized (relatedAppDownloadLock) {
            if (activeRelatedAppDownloadId != null) return false;
            activeRelatedAppDownloadId = appId;
            requestGeneration = relatedAppDownloadGeneration.incrementAndGet();
        }
        relatedAppDownloadExecutor.execute(() -> downloadRelatedApp(appId, downloadUrl, requestGeneration));
        return true;
    }

    private void downloadRelatedApp(String appId, String downloadUrl, long requestGeneration) {
        File appDirectory = new File(getCacheDir(), "related-app-apks");
        File partialFile = new File(appDirectory, appId + ".apk.part");
        File apkFile = getRelatedAppApkFile(appId);
        HttpsURLConnection connection = null;
        try {
            if (!appDirectory.isDirectory() && !appDirectory.mkdirs()) {
                throw new IllegalStateException("Could not prepare app download storage");
            }
            partialFile.delete();
            apkFile.delete();

            URL url = new URL(downloadUrl);
            if (!"https".equalsIgnoreCase(url.getProtocol())
                    || !"github.com".equalsIgnoreCase(url.getHost())) {
                throw new IllegalArgumentException("App download URL is not trusted");
            }
            connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(true);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(30000);
            connection.setRequestProperty("User-Agent", "Cloe-App-Catalog");
            synchronized (relatedAppDownloadLock) {
                if (requestGeneration != relatedAppDownloadGeneration.get()) return;
                activeRelatedAppConnection = connection;
            }

            int responseCode = connection.getResponseCode();
            if (responseCode < 200 || responseCode >= 300
                    || !"https".equalsIgnoreCase(connection.getURL().getProtocol())) {
                throw new IllegalStateException("App download failed (HTTP " + responseCode + ")");
            }
            long totalBytes = connection.getContentLengthLong();
            if (totalBytes > MAX_RELATED_APP_APK_BYTES) {
                throw new IllegalStateException("App download exceeds the size limit");
            }

            long downloadedBytes = 0;
            int lastProgress = -2;
            byte[] buffer = new byte[32768];
            try (InputStream input = new BufferedInputStream(connection.getInputStream());
                 FileOutputStream output = new FileOutputStream(partialFile)) {
                int bytesRead;
                while ((bytesRead = input.read(buffer)) != -1) {
                    if (requestGeneration != relatedAppDownloadGeneration.get()) {
                        throw new InterruptedException("Download cancelled");
                    }
                    downloadedBytes += bytesRead;
                    if (downloadedBytes > MAX_RELATED_APP_APK_BYTES) {
                        throw new IllegalStateException("App download exceeds the size limit");
                    }
                    output.write(buffer, 0, bytesRead);
                    int progress = totalBytes > 0
                            ? (int) Math.min(99, downloadedBytes * 100 / totalBytes)
                            : -1;
                    if (progress != lastProgress) {
                        postRelatedAppDownloadEvent("appdownloadprogress", appId, progress, null);
                        lastProgress = progress;
                    }
                }
            }

            if (requestGeneration != relatedAppDownloadGeneration.get()) {
                throw new InterruptedException("Download cancelled");
            }
            if (!isValidRelatedAppApk(appId, partialFile)) {
                throw new IllegalStateException("Downloaded file is not the expected app");
            }
            if (!partialFile.renameTo(apkFile)) {
                throw new IllegalStateException("Could not save the downloaded app");
            }
            postRelatedAppDownloadEvent("appdownloadcomplete", appId, 100, null);
            postRelatedAppDownloadEvent("appdownloadcomplete", appId, 100, null);
        } catch (Exception exception) {
            partialFile.delete();
            apkFile.delete();
            if (requestGeneration == relatedAppDownloadGeneration.get()) {
                postRelatedAppDownloadEvent("appdownloaderror", appId, -1,
                        exception.getMessage() == null ? "Download failed" : exception.getMessage());
            }
        } finally {
            if (connection != null) connection.disconnect();
            synchronized (relatedAppDownloadLock) {
                if (requestGeneration == relatedAppDownloadGeneration.get()) {
                    activeRelatedAppDownloadId = null;
                    activeRelatedAppConnection = null;
                }
            }
        }
    }

    private boolean cancelRelatedAppDownload(String appId) {
        synchronized (relatedAppDownloadLock) {
            if (!appId.equals(activeRelatedAppDownloadId)) return false;
            relatedAppDownloadGeneration.incrementAndGet();
            if (activeRelatedAppConnection != null) activeRelatedAppConnection.disconnect();
            activeRelatedAppConnection = null;
            activeRelatedAppDownloadId = null;
        }
        getRelatedAppApkFile(appId).delete();
        new File(getRelatedAppApkFile(appId).getParentFile(), appId + ".apk.part").delete();
        postRelatedAppDownloadEvent("appdownloadcancelled", appId, -1, null);
        return true;
    }

    private boolean installRelatedApp(String appId) {
        File apkFile = getRelatedAppApkFile(appId);
        if (!isRelatedAppDownloaded(appId)) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getPackageManager().canRequestPackageInstalls()) {
            Intent settingsIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName()));
            runOnUiThread(() -> {
                startActivity(settingsIntent);
                Toast.makeText(this, "Allow installs from Cloe, then tap Install again", Toast.LENGTH_LONG).show();
            });
            return false;
        }

        try {
            Uri apkUri = androidx.core.content.FileProvider.getUriForFile(
                    this, getPackageName() + ".fileprovider", apkFile);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            runOnUiThread(() -> startActivity(installIntent));
            return true;
        } catch (Exception exception) {
            Log.e("Cloe", "Could not open the app installer", exception);
            return false;
        }
    }

    private void postRelatedAppDownloadEvent(String eventName, String appId, int progress, String message) {
        JSONObject detail = new JSONObject();
        try {
            detail.put("appId", appId);
            detail.put("progress", progress);
            if (message != null) detail.put("message", message);
        } catch (JSONException ignored) {
            return;
        }
        String script = "window.dispatchEvent(new CustomEvent(" + JSONObject.quote(eventName)
                + ",{detail:" + detail + "}))";
        mainHandler.post(() -> {
            if (webView != null && messagesPageLoaded) webView.evaluateJavascript(script, null);
        });
    }

    private String getActiveRelatedAppDownloadId() {
        return activeRelatedAppDownloadId;
    }

    private void setAppLockEnabled(boolean enabled) {
        getSharedPreferences(APP_LOCK_PREFERENCES, MODE_PRIVATE)
                .edit().putBoolean(APP_LOCK_ENABLED_KEY, enabled).apply();
    }

    private void requestAppLockState(boolean enable) {
        if (enable == isAppLockEnabled()) {
            notifyAppLockStateChanged();
            return;
        }
        if (enable && BiometricManager.from(this)
                .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                != BiometricManager.BIOMETRIC_SUCCESS) {
            Toast.makeText(this, "Set up a strong biometric before enabling app lock", Toast.LENGTH_LONG).show();
            notifyAppLockStateChanged();
            return;
        }
        beginBiometricAuthentication(enable);
    }

    private void beginBiometricAuthentication(Boolean targetEnabled) {
        if (appLockPromptInProgress) return;
        appLockPromptInProgress = true;
        appLockAutoPromptAttempted = true;
        requestedAppLockState = targetEnabled;

        BiometricPrompt prompt = new BiometricPrompt(this, ContextCompat.getMainExecutor(this),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        appLockPromptInProgress = false;
                        if (requestedAppLockState != null) {
                            setAppLockEnabled(requestedAppLockState);
                        }
                        requestedAppLockState = null;
                        appLocked = false;
                        hideAppLockOverlay();
                        notifyAppLockStateChanged();
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, CharSequence errString) {
                        appLockPromptInProgress = false;
                        requestedAppLockState = null;
                        if (appLocked) showAppLockOverlay();
                        if (webView != null && messagesPageLoaded) {
                            webView.evaluateJavascript("window.dispatchEvent(new Event('cloeapplockauthfailed'))", null);
                        }
                        notifyAppLockStateChanged();
                    }
                });

        BiometricPrompt.PromptInfo.Builder promptInfo = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(targetEnabled == null ? "Unlock Cloe"
                        : targetEnabled ? "Enable app lock" : "Disable app lock")
                .setSubtitle("Authenticate to protect your messages")
                .setConfirmationRequired(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            promptInfo.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        } else {
            promptInfo.setDeviceCredentialAllowed(true);
        }
        prompt.authenticate(promptInfo.build());
    }

    private void showAppLockOverlay() {
        appLocked = true;
        if (webView != null && messagesPageLoaded) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('cloeapplockshow'))", null);
        }
    }

    private void hideAppLockOverlay() {
        appLocked = false;
        if (webView != null && messagesPageLoaded) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('cloeapplockhide'))", null);
        }
    }

    private void notifyAppLockStateChanged() {
        if (webView != null && messagesPageLoaded) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('applockstatechanged'))", null);
        }
    }

    private void notifyGoogleSignInError(String message) {
        if (webView == null) return;
        String script = "window.dispatchEvent(new CustomEvent('cloegoogleerror',{detail:" + JSONObject.quote(message) + "}))";
        webView.evaluateJavascript(script, null);
    }

    private final class MessagesBridge {
        @JavascriptInterface
        public boolean isRelatedAppInstalled(String packageName) {
            if (!isRelatedAppPackageAllowed(packageName)) return false;
            return getPackageManager().getLaunchIntentForPackage(packageName) != null;
        }

        @JavascriptInterface
        public boolean openRelatedApp(String packageName) {
            if (!isRelatedAppPackageAllowed(packageName)) return false;
            Intent launchIntent = getPackageManager().getLaunchIntentForPackage(packageName);
            if (launchIntent == null) return false;
            runOnUiThread(() -> {
                try {
                    startActivity(launchIntent);
                } catch (Exception exception) {
                    Log.w("Cloe", "Could not open related app " + packageName, exception);
                }
            });
            return true;
        }

        private boolean isRelatedAppPackageAllowed(String packageName) {
            return packageName != null && Arrays.asList(
                    "com.somalux.app", "com.somalux",
                    "com.playerpal.app", "com.playerpal", "com.playpal",
                    "com.joblink.app", "com.joblink",
                    "com.luminar.app", "com.luminar",
                    "com.staylink.app", "com.staylink",
                    "com.simles.contacts", "com.paltech.cloe",
                    "com.cloe.contacts").contains(packageName);
        }

        @JavascriptInterface
        public boolean isRelatedAppDownloaded(String appId) {
            return MainActivity.this.isRelatedAppDownloaded(appId);
        }

        @JavascriptInterface
        public String getActiveRelatedAppDownloadId() {
            return MainActivity.this.getActiveRelatedAppDownloadId();
        }

        @JavascriptInterface
        public boolean downloadRelatedApp(String appId) {
            return MainActivity.this.startRelatedAppDownload(appId);
        }

        @JavascriptInterface
        public boolean cancelRelatedAppDownload(String appId) {
            return MainActivity.this.cancelRelatedAppDownload(appId);
        }

        @JavascriptInterface
        public boolean installRelatedApp(String appId) {
            return MainActivity.this.installRelatedApp(appId);
        }

        @JavascriptInterface
        public boolean isAppLockEnabled() {
            return MainActivity.this.isAppLockEnabled();
        }

        @JavascriptInterface
        public boolean consumeFirstOpenAppLockPrompt() {
            android.content.SharedPreferences preferences = getSharedPreferences(APP_LOCK_PREFERENCES, MODE_PRIVATE);
            if (preferences.getBoolean(APP_LOCK_FIRST_PROMPT_KEY, false)) return false;
            preferences.edit().putBoolean(APP_LOCK_FIRST_PROMPT_KEY, true).apply();
            return !isAppLockEnabled();
        }

        @JavascriptInterface
        public void enableAppLock() {
            runOnUiThread(() -> requestAppLockState(true));
        }

        @JavascriptInterface
        public void disableAppLock() {
            runOnUiThread(() -> requestAppLockState(false));
        }

        @JavascriptInterface
        public boolean isSystemDarkMode() {
            return MainActivity.this.isSystemDarkMode();
        }

        @JavascriptInterface
        public void setAppTheme(String theme) {
            runOnUiThread(() -> {
                appThemeOverride = "light".equals(theme) || "dark".equals(theme) ? theme : null;
                applySystemTheme();
            });
        }

        @JavascriptInterface
        public boolean hasSmsPermission() {
            return MainActivity.this.hasSmsPermission();
        }

        @JavascriptInterface
        public boolean isDefaultSmsApp() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                RoleManager roleManager = getSystemService(RoleManager.class);
                return roleManager != null && roleManager.isRoleHeld(RoleManager.ROLE_SMS);
            }
            return getPackageName().equals(Telephony.Sms.getDefaultSmsPackage(MainActivity.this));
        }

        @JavascriptInterface
        public boolean requestDefaultSmsRole() {
            if (isDefaultSmsApp()) return true;
            return launchDefaultSmsRoleRequest();
        }

        private boolean launchDefaultSmsRoleRequest() {
            try {
                Intent intent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    RoleManager roleManager = getSystemService(RoleManager.class);
                    if (roleManager == null || !roleManager.isRoleAvailable(RoleManager.ROLE_SMS)) return false;
                    intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_SMS);
                } else {
                    intent = new Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT)
                            .putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, getPackageName());
                }
                Intent roleIntent = intent;
                runOnUiThread(() -> startActivityForResult(roleIntent, SMS_ROLE_REQUEST));
                return true;
            } catch (Exception exception) {
                Log.e("Cloe", "Could not request the default SMS role", exception);
                return false;
            }
        }

        @JavascriptInterface
        public String getSmsConversations() {
            if (!hasSmsPermission()) {
                synchronized (smsCacheLock) {
                    cachedSmsConversations = null;
                }
                return "[]";
            }
            registerSmsObserverIfNeeded();
            String conversations;
            synchronized (smsCacheLock) {
                conversations = cachedSmsConversations;
            }
            if (conversations == null) requestSmsCacheRefresh();
            return conversations == null ? "[]" : conversations;
        }

        @JavascriptInterface
        public void requestSmsPermission() {
            runOnUiThread(() -> {
                if (hasAllSmsPermissions()) {
                    notifyMessagesPage();
                } else {
                    requestPermissions(SMS_PERMISSIONS, SMS_PERMISSION_REQUEST);
                }
            });
        }

        @JavascriptInterface
        public boolean openSmsComposer(String phone, String body) {
            try {
                Intent intent = new Intent(Intent.ACTION_SENDTO, Uri.fromParts("sms", phone, null));
                intent.putExtra("sms_body", body);
                startActivity(intent);
                return true;
            } catch (Exception exception) {
                    Log.e("Cloe", "Could not open SMS composer", exception);
                return false;
            }
        }

        @JavascriptInterface
        public boolean addContact(String phone) {
            if (phone == null || phone.trim().isEmpty()) return false;
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(ContactsContract.Intents.Insert.ACTION);
                    intent.setType(ContactsContract.Contacts.CONTENT_TYPE);
                    intent.putExtra(ContactsContract.Intents.Insert.PHONE, phone);
                    intent.putExtra(ContactsContract.Intents.Insert.PHONE_TYPE,
                            ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE);
                    startActivity(intent);
                } catch (Exception exception) {
                    Log.e("Cloe", "Could not open the contact editor", exception);
                }
            });
            return true;
        }

        @JavascriptInterface
        public boolean openContact(String phone) {
            if (phone == null || phone.trim().isEmpty()) return false;
            Uri phoneLookupUri = Uri.withAppendedPath(
                    ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(phone));
            Uri contactUri;
            String[] columns = {
                    ContactsContract.PhoneLookup._ID,
                    ContactsContract.Contacts.LOOKUP_KEY
            };
            try (Cursor cursor = getContentResolver().query(phoneLookupUri, columns, null, null, null)) {
                if (cursor == null || !cursor.moveToFirst()) return false;
                contactUri = ContactsContract.Contacts.getLookupUri(
                        cursor.getLong(0), cursor.getString(1));
            } catch (Exception exception) {
                Log.e("Cloe", "Could not find contact details", exception);
                return false;
            }
            if (contactUri == null) return false;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, contactUri));
                } catch (Exception exception) {
                    Log.e("Cloe", "Could not open contact details", exception);
                }
            });
            return true;
        }

        @JavascriptInterface
        public String sendSms(String phone, String body) {
            if (!isDefaultSmsApp()) return "not_default";
            if (phone == null || phone.trim().isEmpty() || body == null || body.trim().isEmpty()) return "invalid";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    && checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(
                        new String[]{Manifest.permission.SEND_SMS}, SMS_PERMISSION_REQUEST));
                return "permission";
            }
            long messageId = -1;
            try {
                long threadId = Telephony.Threads.getOrCreateThreadId(MainActivity.this, phone);
                ContentValues values = new ContentValues();
                values.put(Telephony.Sms.ADDRESS, phone);
                values.put(Telephony.Sms.BODY, body);
                values.put(Telephony.Sms.DATE, System.currentTimeMillis());
                values.put(Telephony.Sms.READ, 1);
                values.put(Telephony.Sms.SEEN, 1);
                values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_QUEUED);
                values.put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_PENDING);
                values.put(Telephony.Sms.THREAD_ID, threadId);
                values.put(Telephony.Sms.CREATOR, getPackageName());
                Uri messageUri = getContentResolver().insert(Telephony.Sms.CONTENT_URI, values);
                if (messageUri == null) return "error";
                messageId = android.content.ContentUris.parseId(messageUri);

                SmsManager smsManager = SmsManager.getDefault();
                ArrayList<String> parts = smsManager.divideMessage(body);
                if (parts.size() == 1) {
                    smsManager.sendTextMessage(phone, null, body,
                            createSmsStatusPendingIntent(SmsStatusReceiver.ACTION_SMS_SENT, messageId, 0),
                            createSmsStatusPendingIntent(SmsStatusReceiver.ACTION_SMS_DELIVERED, messageId, 0));
                } else {
                    ArrayList<PendingIntent> sentIntents = new ArrayList<>();
                    ArrayList<PendingIntent> deliveryIntents = new ArrayList<>();
                    for (int index = 0; index < parts.size(); index++) {
                        sentIntents.add(createSmsStatusPendingIntent(SmsStatusReceiver.ACTION_SMS_SENT, messageId, index));
                        deliveryIntents.add(createSmsStatusPendingIntent(SmsStatusReceiver.ACTION_SMS_DELIVERED, messageId, index));
                    }
                    smsManager.sendMultipartTextMessage(phone, null, parts, sentIntents, deliveryIntents);
                }
                return "sent:" + threadId;
            } catch (SecurityException exception) {
                markSmsSendFailed(messageId);
                Log.w("Cloe", "SMS sending was denied", exception);
                return "permission";
            } catch (Exception exception) {
                markSmsSendFailed(messageId);
                Log.e("Cloe", "Could not send SMS", exception);
                return "error";
            }
        }

        private PendingIntent createSmsStatusPendingIntent(String action, long messageId, int partIndex) {
            Intent intent = new Intent(MainActivity.this, SmsStatusReceiver.class)
                    .setAction(action)
                    .setData(Uri.parse("cloe-sms://status/" + messageId + "/" + action + "/" + partIndex))
                    .putExtra(SmsStatusReceiver.EXTRA_MESSAGE_ID, messageId);
            int requestCode = (int) ((messageId + partIndex) & 0x7fffffff);
            return PendingIntent.getBroadcast(MainActivity.this, requestCode, intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }

        private void markSmsSendFailed(long messageId) {
            if (messageId <= 0) return;
            ContentValues values = new ContentValues();
            values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_FAILED);
            values.put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_NONE);
            getContentResolver().update(android.content.ContentUris.withAppendedId(Telephony.Sms.CONTENT_URI, messageId), values, null, null);
        }

        @JavascriptInterface
        public String deleteSmsMessages(String messageIds) {
            boolean hasPermission = hasSmsPermission();
            boolean isDefault = isDefaultSmsApp();
            Log.i("Cloe", "Delete requested; READ_SMS=" + hasPermission + ", defaultSmsApp=" + isDefault);
            if (!hasPermission) return "permission";
            if (!isDefault) return "not_default";
            try {
                JSONArray ids = new JSONArray(messageIds);
                int deletedCount = 0;
                for (int index = 0; index < ids.length(); index++) {
                    long id = ids.getLong(index);
                    if (id == 0) continue;
                    Uri collection = id < 0 ? Telephony.Mms.CONTENT_URI : Telephony.Sms.CONTENT_URI;
                    Uri messageUri = Uri.withAppendedPath(collection, Long.toString(Math.abs(id)));
                    int count = getContentResolver().delete(messageUri, null, null);
                    Log.i("Cloe", "SMS provider delete " + messageUri + " affected " + count + " rows");
                    deletedCount += count;
                }
                if (deletedCount > 0) {
                    notifyMessagesPage();
                }
                Log.i("Cloe", "SMS provider deleted " + deletedCount + " selected messages");
                return Integer.toString(deletedCount);
            } catch (SecurityException exception) {
                Log.w("Cloe", "SMS deletion was denied", exception);
                return "not_default";
            } catch (Exception exception) {
                Log.e("Chatme", "Could not delete device messages", exception);
                return "error";
            }
        }

        @JavascriptInterface
        public boolean copyText(String text) {
            if (text == null) return false;
            try {
                ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard == null) return false;
                clipboard.setPrimaryClip(ClipData.newPlainText("Cloe message", text));
                return true;
            } catch (Exception exception) {
                Log.e("Cloe", "Could not copy text", exception);
                return false;
            }
        }

        @JavascriptInterface
        public void unlockAppLock() {
            runOnUiThread(() -> beginBiometricAuthentication(null));
        }

        @JavascriptInterface
        public void setChatLockOverlayVisible(boolean visible) {
            runOnUiThread(() -> MainActivity.this.setChatLockOverlayVisible(visible));
        }

        @JavascriptInterface
        public void startGoogleSignIn() {
            runOnUiThread(() -> {
                if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isEmpty()) {
                    notifyGoogleSignInError("Google sign-in is not configured for this build.");
                    return;
                }
                try {
                    GetSignInWithGoogleOption signInOption =
                        new GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_WEB_CLIENT_ID).build();
                    GetCredentialRequest request = new GetCredentialRequest.Builder()
                        .addCredentialOption(signInOption)
                        .build();

                    CredentialManager credentialManager = CredentialManager.create(MainActivity.this);
                    requestGoogleCredential(credentialManager, request);
                } catch (Exception exception) {
                    notifyGoogleSignInError("Google account selection is unavailable.");
                    Log.w("Cloe", "Could not start Google Credential Manager", exception);
                }
            });
        }

        private void requestGoogleCredential(CredentialManager credentialManager, GetCredentialRequest request) {
            credentialManager.getCredentialAsync(
                    MainActivity.this,
                    request,
                    new CancellationSignal(),
                    ContextCompat.getMainExecutor(MainActivity.this),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse result) {
                            try {
                                if (!(result.getCredential() instanceof CustomCredential)) {
                                    notifyGoogleSignInError("Google did not return an account credential.");
                                    return;
                                }
                                CustomCredential customCredential = (CustomCredential) result.getCredential();
                                GoogleIdTokenCredential googleCredential =
                                        GoogleIdTokenCredential.createFrom(customCredential.getData());
                                String idToken = googleCredential.getIdToken();
                                String script = "window.receiveGoogleIdToken(" + JSONObject.quote(idToken) + ")";
                                if (webView != null) webView.evaluateJavascript(script, null);
                            } catch (Exception exception) {
                                notifyGoogleSignInError("Could not read the Google account.");
                                Log.w("Cloe", "Google Credential Manager result failed", exception);
                            }
                        }

                        @Override
                        public void onError(GetCredentialException exception) {
                            String errorType = exception.getClass().getSimpleName();
                            Log.w("Cloe", "Google Credential Manager failed: " + errorType, exception);

                            if (errorType.contains("Cancellation") || errorType.contains("Canceled")) {
                                notifyGoogleSignInError("Google sign-in was cancelled.");
                            } else if (errorType.contains("NoCredential") || errorType.contains("Interrupted")) {
                                notifyGoogleSignInError("Google account selection is unavailable on this device.");
                            } else {
                                notifyGoogleSignInError("We couldn't connect to Google. Please try again.");
                            }
                        }
                    });
        }

        @JavascriptInterface
        public void continueStartupSetup() {
            runOnUiThread(() -> {
                startupSetupInProgress = true;
                MainActivity.this.continueStartupSetup();
            });
        }

        @JavascriptInterface
        public void markAppReady() {
            runOnUiThread(() -> {
                pageContentVisible = true;
                hideSplash();
            });
        }
    }

    private JSONArray readSmsConversations() throws JSONException {
        Map<String, SmsConversation> conversations = new LinkedHashMap<>();
        int messageCount = 0;
        String[] columns = {
            Telephony.Sms._ID,
                Telephony.Sms.THREAD_ID,
                Telephony.Sms.ADDRESS,
                Telephony.Sms.BODY,
                Telephony.Sms.DATE,
                Telephony.Sms.TYPE,
                Telephony.Sms.READ,
                Telephony.Sms.STATUS
        };
        try (Cursor cursor = getContentResolver().query(Telephony.Sms.CONTENT_URI, columns,
                null, null, Telephony.Sms.DATE + " ASC")) {
            if (cursor == null) return new JSONArray();
            int messageIdColumn = cursor.getColumnIndexOrThrow(Telephony.Sms._ID);
            int threadColumn = cursor.getColumnIndexOrThrow(Telephony.Sms.THREAD_ID);
            int addressColumn = cursor.getColumnIndexOrThrow(Telephony.Sms.ADDRESS);
            int bodyColumn = cursor.getColumnIndexOrThrow(Telephony.Sms.BODY);
            int dateColumn = cursor.getColumnIndexOrThrow(Telephony.Sms.DATE);
            int typeColumn = cursor.getColumnIndexOrThrow(Telephony.Sms.TYPE);
            int readColumn = cursor.getColumnIndexOrThrow(Telephony.Sms.READ);
            int statusColumn = cursor.getColumnIndexOrThrow(Telephony.Sms.STATUS);
            while (cursor.moveToNext()) {
                String address = cursor.getString(addressColumn);
                if (address == null || address.trim().isEmpty()) continue;
                String threadId = cursor.getString(threadColumn);
                SmsConversation conversation = conversations.get(threadId);
                if (conversation == null) {
                    conversation = new SmsConversation(threadId, address);
                    conversations.put(threadId, conversation);
                }
                long timestamp = cursor.getLong(dateColumn);
                int type = cursor.getInt(typeColumn);
                boolean incoming = type == Telephony.Sms.MESSAGE_TYPE_INBOX;
                JSONObject message = new JSONObject();
                message.put("id", cursor.getLong(messageIdColumn));
                message.put("text", cursor.getString(bodyColumn) == null ? "" : cursor.getString(bodyColumn));
                message.put("incoming", incoming);
                if (!incoming) {
                    if (type == Telephony.Sms.MESSAGE_TYPE_QUEUED || type == Telephony.Sms.MESSAGE_TYPE_OUTBOX) {
                        message.put("status", "pending");
                    } else if (type == Telephony.Sms.MESSAGE_TYPE_SENT) {
                        message.put("status", cursor.getInt(statusColumn) == Telephony.Sms.STATUS_COMPLETE ? "delivered" : "sent");
                    }
                }
                message.put("time", timestamp);
                conversation.messages.add(message);
                messageCount++;
                conversation.latest = timestamp;
                if (incoming && cursor.getInt(readColumn) == 0) conversation.unread++;
            }
        }
        messageCount += appendMmsMessages(conversations);

        ArrayList<SmsConversation> sorted = new ArrayList<>(conversations.values());
        Collections.sort(sorted, Comparator.comparingLong((SmsConversation item) -> item.latest).reversed());
        JSONArray result = new JSONArray();
        for (SmsConversation conversation : sorted) {
            conversation.messages.sort(Comparator.comparingLong(message -> message.optLong("time")));
            JSONArray messages = new JSONArray();
            conversation.messages.forEach(messages::put);
            JSONObject item = new JSONObject();
            ContactMatch contact = findContact(conversation.address);
            item.put("id", conversation.threadId);
            item.put("name", contact.name);
            item.put("isContact", contact.saved);
            item.put("phone", conversation.address);
            item.put("canReply", PhoneNumberUtils.isWellFormedSmsAddress(conversation.address));
            item.put("unread", conversation.unread);
            item.put("messages", messages);
            result.put(item);
        }
        Log.i("Chatme", "Read " + messageCount + " device SMS messages in " + result.length() + " conversations");
        return result;
    }

    private ContactMatch findContact(String address) {
        if (address == null || address.trim().isEmpty()
                || checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            return new ContactMatch(address, false);
        }
        Uri lookupUri = Uri.withAppendedPath(
                ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(address));
        String[] columns = {ContactsContract.PhoneLookup.DISPLAY_NAME};
        try (Cursor cursor = getContentResolver().query(lookupUri, columns, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String displayName = cursor.getString(0);
                if (displayName != null && !displayName.trim().isEmpty()) {
                    return new ContactMatch(displayName, true);
                }
            }
        } catch (SecurityException exception) {
            Log.w("Chatme", "Contact lookup was denied", exception);
        }
        return new ContactMatch(address, false);
    }

    private int appendMmsMessages(Map<String, SmsConversation> conversations) throws JSONException {
        String[] columns = {"_id", "thread_id", "date", "read", "msg_box"};
        int messageCount = 0;
        try (Cursor cursor = getContentResolver().query(Telephony.Mms.CONTENT_URI, columns,
                null, null, "date ASC")) {
            if (cursor == null) return 0;
            int idColumn = cursor.getColumnIndexOrThrow("_id");
            int threadColumn = cursor.getColumnIndexOrThrow("thread_id");
            int dateColumn = cursor.getColumnIndexOrThrow("date");
            int readColumn = cursor.getColumnIndexOrThrow("read");
            int boxColumn = cursor.getColumnIndexOrThrow("msg_box");
            while (cursor.moveToNext()) {
                long id = cursor.getLong(idColumn);
                int messageBox = cursor.getInt(boxColumn);
                boolean incoming = messageBox == 1;
                String address = readMmsAddress(id, incoming ? 137 : 151);
                if (address == null || address.trim().isEmpty()) continue;
                String threadId = cursor.getString(threadColumn);
                SmsConversation conversation = conversations.get(threadId);
                if (conversation == null) {
                    conversation = new SmsConversation(threadId, address);
                    conversations.put(threadId, conversation);
                }
                long timestamp = cursor.getLong(dateColumn) * 1000L;
                JSONObject message = new JSONObject();
                message.put("id", -id);
                message.put("text", readMmsBody(id));
                message.put("incoming", incoming);
                message.put("time", timestamp);
                message.put("mms", true);
                conversation.messages.add(message);
                conversation.latest = Math.max(conversation.latest, timestamp);
                if (incoming && cursor.getInt(readColumn) == 0) conversation.unread++;
                messageCount++;
            }
        }
        return messageCount;
    }

    private String readMmsAddress(long messageId, int addressType) {
        String[] columns = {"address"};
        String selection = "msg_id = ? AND type = ?";
        String[] selectionArgs = {Long.toString(messageId), Integer.toString(addressType)};
        Uri addressUri = Uri.parse("content://mms/" + messageId + "/addr");
        try (Cursor cursor = getContentResolver().query(addressUri,
                columns, selection, selectionArgs, null)) {
            if (cursor != null && cursor.moveToFirst()) return cursor.getString(0);
        } catch (Exception exception) {
            Log.w("Chatme", "Could not read MMS sender", exception);
        }
        return null;
    }

    private String readMmsBody(long messageId) {
        String[] columns = {"ct", "text"};
        String selection = "mid = ?";
        String[] selectionArgs = {Long.toString(messageId)};
        StringBuilder text = new StringBuilder();
        boolean hasImage = false;
        boolean hasVideo = false;
        boolean hasAudio = false;
        try (Cursor cursor = getContentResolver().query(Telephony.Mms.Part.CONTENT_URI,
                columns, selection, selectionArgs, "seq ASC")) {
            if (cursor == null) return "MMS message";
            int typeColumn = cursor.getColumnIndexOrThrow("ct");
            int textColumn = cursor.getColumnIndexOrThrow("text");
            while (cursor.moveToNext()) {
                String contentType = cursor.getString(typeColumn);
                if ("text/plain".equals(contentType)) {
                    String partText = cursor.getString(textColumn);
                    if (partText != null && !partText.trim().isEmpty()) {
                        if (text.length() > 0) text.append("\n");
                        text.append(partText);
                    }
                } else if (contentType != null && contentType.startsWith("image/")) {
                    hasImage = true;
                } else if (contentType != null && contentType.startsWith("video/")) {
                    hasVideo = true;
                } else if (contentType != null && contentType.startsWith("audio/")) {
                    hasAudio = true;
                }
            }
        } catch (Exception exception) {
            Log.w("Chatme", "Could not read MMS body", exception);
        }
        if (hasImage) text.append(text.length() == 0 ? "Photo message" : "\nPhoto attached");
        if (hasVideo) text.append(text.length() == 0 ? "Video message" : "\nVideo attached");
        if (hasAudio) text.append(text.length() == 0 ? "Audio message" : "\nAudio attached");
        return text.length() == 0 ? "MMS message" : text.toString();
    }

    private synchronized void registerSmsObserverIfNeeded() {
        if (smsObserver != null || !hasSmsPermission()) return;
        smsObserver = new ContentObserver(mainHandler) {
            @Override
            public void onChange(boolean selfChange) {
                super.onChange(selfChange);
                scheduleSmsRefresh();
            }
        };
        getContentResolver().registerContentObserver(Telephony.Sms.CONTENT_URI, true, smsObserver);
        getContentResolver().registerContentObserver(Telephony.Mms.CONTENT_URI, true, smsObserver);
    }

    private synchronized void unregisterSmsObserver() {
        if (smsObserver == null) return;
        getContentResolver().unregisterContentObserver(smsObserver);
        getContentResolver().unregisterContentObserver(smsObserver);
        smsObserver = null;
    }

    private void scheduleSmsRefresh() {
        if (pendingSmsRefresh != null) mainHandler.removeCallbacks(pendingSmsRefresh);
        pendingSmsRefresh = () -> smsRefreshExecutor.execute(this::refreshSmsCacheInBackground);
        mainHandler.postDelayed(pendingSmsRefresh, 350);
    }

    private void requestSmsCacheRefresh() {
        synchronized (smsCacheLock) {
            if (smsCacheRefreshInProgress) return;
            smsCacheRefreshInProgress = true;
        }
        smsRefreshExecutor.execute(this::refreshSmsCacheInBackground);
    }

    private void refreshSmsCacheInBackground() {
        if (!hasSmsPermission()) {
            synchronized (smsCacheLock) {
                smsCacheRefreshInProgress = false;
            }
            return;
        }
        try {
            String previous;
            synchronized (smsCacheLock) {
                previous = cachedSmsConversations;
            }
            String updated = readSmsConversations().toString();
            synchronized (smsCacheLock) {
                cachedSmsConversations = updated;
                smsCacheRefreshInProgress = false;
            }
                try {
                String encrypted = encryptSmsCache(updated);
                getSharedPreferences(SMS_CACHE_PREFERENCES, MODE_PRIVATE)
                    .edit().putString(SMS_CACHE_KEY, encrypted).apply();
                } catch (Exception exception) {
                getSharedPreferences(SMS_CACHE_PREFERENCES, MODE_PRIVATE)
                    .edit().remove(SMS_CACHE_KEY).apply();
                Log.e("Chatme", "Could not encrypt cached conversations", exception);
                }
            if (!updated.equals(previous)) {
                mainHandler.post(() -> {
                    if (webView != null && messagesPageLoaded) {
                        webView.evaluateJavascript("window.dispatchEvent(new Event('smsmessageschanged'))", null);
                    }
                });
            }
        } catch (Exception exception) {
            synchronized (smsCacheLock) {
                smsCacheRefreshInProgress = false;
            }
            Log.e("Chatme", "Could not refresh device messages", exception);
        }
    }

    private void loadCachedSmsConversations() {
        android.content.SharedPreferences preferences = getSharedPreferences(SMS_CACHE_PREFERENCES, MODE_PRIVATE);
        String stored = preferences.getString(SMS_CACHE_KEY, null);
        if (stored == null) return;
        try {
            boolean alreadyEncrypted = stored.startsWith(SMS_CACHE_ENCRYPTED_PREFIX);
            String cached = alreadyEncrypted ? decryptSmsCache(stored) : stored;
            new JSONArray(cached);
            if (!alreadyEncrypted) {
                preferences.edit().putString(SMS_CACHE_KEY, encryptSmsCache(cached)).apply();
            }
            synchronized (smsCacheLock) {
                cachedSmsConversations = cached;
            }
        } catch (Exception exception) {
            preferences.edit().remove(SMS_CACHE_KEY).apply();
            Log.w("Chatme", "Ignoring invalid or unencryptable cached conversations", exception);
        }
    }

    private String encryptSmsCache(String plaintext) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getSmsCacheKey());
        byte[] iv = cipher.getIV();
        byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
        byte[] payload = new byte[iv.length + ciphertext.length];
        System.arraycopy(iv, 0, payload, 0, iv.length);
        System.arraycopy(ciphertext, 0, payload, iv.length, ciphertext.length);
        return SMS_CACHE_ENCRYPTED_PREFIX + Base64.encodeToString(payload, Base64.NO_WRAP);
    }

    private String decryptSmsCache(String encrypted) throws Exception {
        byte[] payload = Base64.decode(encrypted.substring(SMS_CACHE_ENCRYPTED_PREFIX.length()), Base64.NO_WRAP);
        if (payload.length <= SMS_CACHE_IV_LENGTH_BYTES) {
            throw new IllegalArgumentException("Invalid encrypted conversation cache");
        }
        byte[] iv = Arrays.copyOfRange(payload, 0, SMS_CACHE_IV_LENGTH_BYTES);
        byte[] ciphertext = Arrays.copyOfRange(payload, SMS_CACHE_IV_LENGTH_BYTES, payload.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getSmsCacheKey(), new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
    }

    private SecretKey getSmsCacheKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(SMS_CACHE_KEY_ALIAS)) {
            return (SecretKey) keyStore.getKey(SMS_CACHE_KEY_ALIAS, null);
        }
        KeyGenerator keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        keyGenerator.init(new KeyGenParameterSpec.Builder(SMS_CACHE_KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build());
        return keyGenerator.generateKey();
    }

    private static final class ContactMatch {
        private final String name;
        private final boolean saved;

        private ContactMatch(String name, boolean saved) {
            this.name = name;
            this.saved = saved;
        }
    }

    private static final class SmsConversation {
        private final String threadId;
        private final String address;
        private final ArrayList<JSONObject> messages = new ArrayList<>();
        private long latest;
        private int unread;

        private SmsConversation(String threadId, String address) {
            this.threadId = threadId;
            this.address = address;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (appLocked) return;
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){"
                    + "window.__cloeNativeBackHandled = false;"
                    + "window.dispatchEvent(new CustomEvent('cloenativeback'));"
                    + "return window.__cloeNativeBackHandled ? 'handled' : 'unhandled';"
                + "})()",
                result -> {
                    if ("\"handled\"".equals(result)) return;
                    handleNativeBackFallback();
                }
            );
        } else {
            super.onBackPressed();
        }
    }

    @SuppressWarnings("deprecation")
    private void handleNativeBackFallback() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            moveTaskToBack(true);
        }
    }

    @Override
    protected void onDestroy() {
        unregisterSmsObserver();
        if (pendingSmsRefresh != null) mainHandler.removeCallbacks(pendingSmsRefresh);
        if (otaBundleManager != null) otaBundleManager.shutdown();
        smsRefreshExecutor.shutdownNow();
        cancelRelatedAppDownload(activeRelatedAppDownloadId == null ? "" : activeRelatedAppDownloadId);
        relatedAppDownloadExecutor.shutdownNow();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}