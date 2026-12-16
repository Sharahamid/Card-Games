package com.sharahamid.scoreboard;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Scoreboard — opens the card game scoreboard full screen.
 * The app itself is only a window: the scores and screens come from the link below,
 * so every update you deploy shows up here without reinstalling.
 */
public class MainActivity extends Activity {

    // The scoreboard link (Apps Script web app, ending in /exec)
    static final String APP_URL =
        "https://script.google.com/macros/s/AKfycbyUcX_VfQFtfOXu4vfkGpF1eRePwgAP22CWRC_LzZkiQYGqUlFLXZKn-shT62aK8sYC/exec";

    // After this long in the background, reload on return (Google's connection expires when idle)
    static final long IDLE_RELOAD_MS = 10 * 60 * 1000;

    static final int BG = Color.parseColor("#0A0F1E");

    private WebView web;
    private View offline;
    private TextView offlineMsg;
    private long pausedAt = 0;
    private long lastBack = 0;
    private boolean pageFailed = false;
    private SharedPreferences prefs;
    private volatile boolean landscape = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Upright or sideways — remembered from last time
        prefs = getSharedPreferences("scoreboard", MODE_PRIVATE);
        landscape = prefs.getBoolean("landscape", false);
        applyOrientation();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG);

        web = new WebView(this);
        web.setBackgroundColor(BG);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);   // no pull-to-refresh, no accidental reloads

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setTextZoom(100);                                // keep the design's own text sizes
        s.setUserAgentString(s.getUserAgentString() + " ScoreboardApp/1");

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);    // Google's page sits in a frame and needs these

        // Lets the rotate switch on the page turn the app sideways and back
        web.addJavascriptInterface(new Bridge(), "ScoreboardNative");

        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String host = u.getHost() == null ? "" : u.getHost();
                if (host.endsWith("google.com") || host.endsWith("googleusercontent.com")
                        || host.endsWith("gstatic.com") || host.endsWith("googleapis.com")
                        || host.endsWith("github.io")) {
                    return false;                          // stays inside the app
                }
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;                               // other links open in the browser
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                pageFailed = false;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    pageFailed = true;
                    showOffline("No internet connection.\nCheck Wi-Fi or mobile data, then try again.");
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 500) {
                    pageFailed = true;
                    showOffline("Google is busy right now.\nPlease try again in a moment.");
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!pageFailed) offline.setVisibility(View.GONE);
            }
        });

        offline = buildOfflineScreen();
        offline.setVisibility(View.GONE);

        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(offline, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(APP_URL);
    }

    private void applyOrientation() {
        setRequestedOrientation(landscape
                ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
    }

    /** What the page's rotate switch can call. */
    class Bridge {
        @JavascriptInterface
        public boolean isLandscape() { return landscape; }

        @JavascriptInterface
        public boolean toggleOrientation() {
            landscape = !landscape;
            prefs.edit().putBoolean("landscape", landscape).apply();
            runOnUiThread(MainActivity.this::applyOrientation);
            return landscape;
        }
    }

    /** A simple dark screen with a "Try again" button, shown when the page can't load. */
    private View buildOfflineScreen() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(BG);
        int pad = dp(32);
        box.setPadding(pad, pad, pad, pad);
        box.setClickable(true);

        TextView logo = new TextView(this);
        logo.setText("♠");
        logo.setTextColor(Color.WHITE);
        logo.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        logo.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{Color.parseColor("#5B8CFF"), Color.parseColor("#7A5BFF")});
        bg.setCornerRadius(dp(16));
        logo.setBackground(bg);
        box.addView(logo, new LinearLayout.LayoutParams(dp(56), dp(56)));

        offlineMsg = new TextView(this);
        offlineMsg.setTextColor(Color.parseColor("#C9D1E4"));
        offlineMsg.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        offlineMsg.setGravity(Gravity.CENTER);
        offlineMsg.setLineSpacing(0, 1.3f);
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        mp.topMargin = dp(18);
        mp.bottomMargin = dp(22);
        box.addView(offlineMsg, mp);

        Button retry = new Button(this);
        retry.setText("Try again");
        retry.setAllCaps(false);
        retry.setTextColor(Color.WHITE);
        retry.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable bb = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor("#5B8CFF"), Color.parseColor("#7A5BFF")});
        bb.setCornerRadius(dp(14));
        retry.setBackground(bb);
        retry.setOnClickListener(v -> reloadFresh());
        box.addView(retry, new LinearLayout.LayoutParams(dp(180), dp(48)));
        return box;
    }

    private void showOffline(String msg) {
        offlineMsg.setText(msg);
        offline.setVisibility(View.VISIBLE);
    }

    private void reloadFresh() {
        pageFailed = false;
        offline.setVisibility(View.GONE);
        web.loadUrl(APP_URL);
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    @Override
    protected void onPause() {
        super.onPause();
        pausedAt = SystemClock.elapsedRealtime();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        // Back after a long break? Start fresh so saving works straight away.
        if (pausedAt > 0 && SystemClock.elapsedRealtime() - pausedAt > IDLE_RELOAD_MS) {
            reloadFresh();
        }
        pausedAt = 0;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web.canGoBack()) { web.goBack(); return; }
        long now = SystemClock.elapsedRealtime();
        if (now - lastBack < 2000) { super.onBackPressed(); return; }
        lastBack = now;
        Toast.makeText(this, "Press back again to close the app", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
