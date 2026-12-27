package com.longrange.steel;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Shows the web game, served from the APK's own files, full screen. */
public class MainActivity extends Activity {
  /** Google reserves this host for files inside an app; nothing is ever fetched from it. Only Updater uses the network. */
  private static final String HOST = "appassets.androidplatform.net";
  private static final String START = "https://" + HOST + "/index.html";

  // Back closes the equipment window, then pauses or goes one menu back, then leaves the game.
  private static final String BACK =
      "(()=>{const d=document.querySelector('dialog[open]');if(d){if(d.dispatchEvent(new Event('cancel',{cancelable:true})))d.close();return true;}"
      + "if(!document.querySelector('#menu.hidden,#menu[data-back]'))return false;"
      + "document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));return true;})()";

  private static final int CHOOSE = 1;
  private ValueCallback<Uri[]> chosen;
  private WebView web;
  private Updater updater;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    updater = new Updater(this);
    createWebView();
    if (state == null || web.restoreState(state) == null) web.loadUrl(START);
    if (Build.VERSION.SDK_INT >= 33)
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
  }

  private void createWebView() {
    web = new WebView(this);
    web.setBackgroundColor(Color.rgb(0x14, 0x1b, 0x1b));
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setTextZoom(100);
    web.setWebChromeClient(new WebChromeClient() {
      /** OPEN A FILE in the workbench. The player picks; the app gets that one file and no wider access. */
      @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer, FileChooserParams wanted) {
        if (chosen != null) chosen.onReceiveValue(null);
        chosen = answer;
        try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), CHOOSE); }
        catch (ActivityNotFoundException none) { chosen = null; return false; }
        return true;
      }
    });
    web.setWebViewClient(new GameClient());
    web.addJavascriptInterface(updater, "LongRangeApp"); // Only the app's own page is ever loaded here.
    setContentView(web);
  }

  private class GameClient extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
      Uri url = request.getUrl();
      if (!"https".equals(url.getScheme())) return null; // data: and blob:
      String path = url.getPath() == null ? "" : url.getPath().substring(1);
      if (HOST.equals(url.getHost())) {
        try {
          return new WebResourceResponse(mimeType(path), null, getAssets().open("www/" + (path.isEmpty() ? "index.html" : path)));
        } catch (IOException missing) { /* Answered below. */ }
      }
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }

    /** Source links open in the phone's browser. */
    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      if (HOST.equals(request.getUrl().getHost())) return false;
      try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl())); } catch (ActivityNotFoundException none) { /* No browser. */ }
      return true;
    }

    /** Android may end the page's process to free memory; start the game again rather than crash. */
    @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
      web.destroy();
      createWebView();
      web.loadUrl(START);
      return true;
    }
  }

  private static String mimeType(String path) {
    switch (path.substring(path.lastIndexOf('.') + 1)) {
      case "js": return "text/javascript";
      case "css": return "text/css";
      case "png": return "image/png";
      case "jpg": return "image/jpeg";
      case "glb": return "model/gltf-binary";
      case "wasm": return "application/wasm";
      case "json": case "webmanifest": return "application/json";
      case "txt": return "text/plain";
      case "html": case "": return "text/html";
      default: return "application/octet-stream";
    }
  }

  @SuppressWarnings("deprecation") // The replacement needs a library this app does without.
  @Override protected void onActivityResult(int request, int result, Intent data) {
    if (request != CHOOSE || chosen == null) return;
    chosen.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); chosen = null;
  }

  void updateChanged() { if (!isDestroyed()) web.evaluateJavascript("dispatchEvent(new Event('appupdate'))", null); }

  private void back() {
    web.evaluateJavascript(BACK, handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
  }

  @SuppressWarnings("deprecation") // Only called before Android 13.
  @Override public void onBackPressed() { back(); }

  @SuppressWarnings("deprecation")
  @Override public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (!focused) return;
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      WindowInsetsController bars = getWindow().getInsetsController();
      bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      bars.hide(WindowInsets.Type.systemBars());
    } else {
      web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
          | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
  }

  @Override protected void onSaveInstanceState(Bundle state) { super.onSaveInstanceState(state); web.saveState(state); }
  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); updater.shown(); }
  @Override protected void onStop() { super.onStop(); if (!isChangingConfigurations() && chosen == null) updater.hidden(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
