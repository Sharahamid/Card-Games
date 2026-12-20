package com.sharahamid.scoreboardplus;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.Activity;
import android.content.Intent;
import android.content.IntentSender;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

/**
 * Scoreboard+ — the scoreboard for everyone.
 *
 * The screens are bundled inside the app (assets/web). Each person signs in with
 * their own Google account; the page then keeps their scores in a Google Sheet
 * in their own Drive. Sign-in only asks for "drive.file": the app can open the
 * files it creates, nothing else.
 */
public class MainActivity extends Activity {

    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/index.html";
    static final String SCOPE = "https://www.googleapis.com/auth/drive.file";
    static final int REQ_ACCOUNT = 41, REQ_AUTH = 42;

    private WebView web;
    private SharedPreferences prefs;
    private long lastBack = 0;

    // the sign-in that is waiting for a screen to come back
    private int waitingId = 0;
    private String waitingEmail = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("scoreboardplus", MODE_PRIVATE);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0A0F1E);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptCookie(true);

        web.addJavascriptInterface(new Bridge(), "ScoreboardNative");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (!HOST.equals(u.getHost())) return null;          // Google's servers, fonts: straight to the internet
                return asset(u.getPath());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost())) return false;
                openOutside(u);
                return true;
            }
        });

        setContentView(web);
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(START);
    }

    /** Serves the bundled page files from assets/web. */
    private WebResourceResponse asset(String path) {
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        if (path.contains("..")) return notFound();
        try {
            InputStream in = getAssets().open("web" + path);
            WebResourceResponse r = new WebResourceResponse(mime(path), "utf-8", in);
            r.setResponseHeaders(Collections.singletonMap("Cache-Control", "no-cache"));
            return r;
        } catch (IOException e) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                Collections.emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        return "application/octet-stream";
    }

    private void openOutside(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
    }

    /* ---------------- what the page can call ---------------- */

    class Bridge {
        /** The Google account signed in last time, or "" */
        @JavascriptInterface
        public String account() { return prefs.getString("email", ""); }

        /** Lets the person pick a Google account, then asks for permission. */
        @JavascriptInterface
        public void signIn(int id) {
            runOnUiThread(() -> {
                waitingId = id;
                Intent pick = AccountManager.newChooseAccountIntent(null, null,
                        new String[]{"com.google"}, null, null, null, null);
                try { startActivityForResult(pick, REQ_ACCOUNT); }
                catch (Exception e) { fail(id, "no-accounts"); }
            });
        }

        /** A fresh access token for the signed-in account (no screens if already allowed). */
        @JavascriptInterface
        public void token(int id) {
            String email = account();
            if (email.isEmpty()) { fail(id, "signed-out"); return; }
            runOnUiThread(() -> authorize(id, email));
        }

        @JavascriptInterface
        public void signOut() { prefs.edit().remove("email").apply(); }

        @JavascriptInterface
        public void openUrl(String url) {
            Uri u = Uri.parse(url);
            if ("https".equals(u.getScheme())) runOnUiThread(() -> openOutside(u));
        }
    }

    private void authorize(int id, String email) {
        AuthorizationRequest req = AuthorizationRequest.builder()
                .setRequestedScopes(Collections.singletonList(new Scope(SCOPE)))
                .setAccount(new Account(email, "com.google"))
                .build();
        Identity.getAuthorizationClient(this).authorize(req)
                .addOnSuccessListener(r -> {
                    if (r.hasResolution()) {
                        waitingId = id;
                        waitingEmail = email;
                        try {
                            IntentSender sender = r.getPendingIntent().getIntentSender();
                            startIntentSenderForResult(sender, REQ_AUTH, null, 0, 0, 0);
                        } catch (IntentSender.SendIntentException e) {
                            fail(id, "error");
                        }
                    } else {
                        done(id, email, r.getAccessToken());
                    }
                })
                .addOnFailureListener(e -> fail(id, reason(e)));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        int id = waitingId;
        if (requestCode == REQ_ACCOUNT) {
            String email = data == null ? null : data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
            if (resultCode != RESULT_OK || email == null) { fail(id, "cancelled"); return; }
            authorize(id, email);
        } else if (requestCode == REQ_AUTH) {
            if (resultCode != RESULT_OK) { fail(id, "cancelled"); return; }
            try {
                AuthorizationResult r = Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data);
                done(id, waitingEmail, r.getAccessToken());
            } catch (ApiException e) {
                fail(id, reason(e));
            }
        }
    }

    private static String reason(Exception e) {
        if (e instanceof ApiException) {
            int code = ((ApiException) e).getStatusCode();
            if (code == CommonStatusCodes.DEVELOPER_ERROR) return "setup";
            if (code == CommonStatusCodes.NETWORK_ERROR) return "offline";
            if (code == CommonStatusCodes.CANCELED) return "cancelled";
            return "code " + code;
        }
        return "error";
    }

    private void done(int id, String email, String token) {
        if (token == null) { fail(id, "error"); return; }
        prefs.edit().putString("email", email).apply();
        try {
            JSONObject o = new JSONObject();
            o.put("email", email);
            o.put("token", token);
            reply(id, true, o.toString());
        } catch (JSONException e) {
            fail(id, "error");
        }
    }

    private void fail(int id, String why) { reply(id, false, why); }

    private void reply(int id, boolean ok, String payload) {
        String js = "window.__sbNative && window.__sbNative(" + id + "," + ok + "," + JSONObject.quote(payload) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    /* ---------------- app life ---------------- */

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript("window.__sbResume && window.__sbResume()", null);   // pick up changes from other phones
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
