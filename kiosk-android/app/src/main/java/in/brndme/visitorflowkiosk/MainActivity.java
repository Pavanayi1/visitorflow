package in.brndme.visitorflowkiosk;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * VisitorFlow self check-in kiosk.
 * A single full-screen WebView locked to the VisitorFlow server, booting straight
 * into the self check-in screen (?kiosk=1). No app data is stored locally — the
 * WebView simply displays the live app served from the reception server.
 */
public class MainActivity extends Activity {

    private WebView web;
    private String kioskUrl;
    private String host;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        kioskUrl = getString(R.string.kiosk_url);
        try { host = Uri.parse(kioskUrl).getHost(); } catch (Exception e) { host = null; }

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                // Keep the kiosk locked to the VisitorFlow host; ignore taps that
                // would navigate anywhere else.
                try {
                    String h = Uri.parse(url).getHost();
                    if (h != null && h.equals(host)) return false; // allow
                } catch (Exception ignored) {}
                return true; // block
            }
        });

        setContentView(web);
        web.loadUrl(kioskUrl);
    }

    @Override
    protected void onResume() {
        super.onResume();
        enterImmersive();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersive();
    }

    private void enterImmersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    // Hardware/software back returns to the kiosk home rather than leaving the app.
    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (web != null) web.loadUrl(kioskUrl);
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }
}
