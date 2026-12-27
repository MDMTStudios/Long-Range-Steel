package com.longrange.steel;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Updates the app from the newest release of its public GitHub repository. Nothing about the player or the phone is sent.
 * Android itself refuses an update signed with another key.
 */
public class Updater {
  private static final String APK = "LongRangeSteel.apk";
  private static final long EVERY = 6 * 3600 * 1000L;
  private static Updater current;

  private final MainActivity app;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final File apk;
  private String message = "";
  private boolean working, busy;
  private volatile boolean visible;
  private volatile long checked;
  private long ready;
  /** The version last installed by itself; if that failed, only the player's tap tries it again. */
  private long tried;
  private Intent question;

  Updater(MainActivity app) {
    this.app = app;
    new File(app.getNoBackupFilesDir(), "update-key").delete(); // Versions before the repository was public kept a key here.
    apk = new File(app.getNoBackupFilesDir(), APK);
    ready = versionOf(apk);
    if (ready <= installed()) { apk.delete(); ready = 0; }
    current = this;
  }

  // Called by the page.
  @JavascriptInterface public synchronized String state() {
    try {
      return new JSONObject().put("version", name(installed())).put("working", working)
          .put("ready", ready > 0 ? name(ready) : "").put("auto", ready > 0 && automatic()).put("message", message).toString();
    } catch (JSONException impossible) { return "{}"; }
  }
  @JavascriptInterface public void check() {
    synchronized (this) { if (working) return; working = true; }
    say("Checking…");
    new Thread(this::work, "update").start();
  }
  /** A session with shots in it is not cut off by an automatic update. */
  @JavascriptInterface public synchronized void busy(boolean value) { busy = value; }
  @JavascriptInterface public void install() { main.post(() -> {
    if (!app.getPackageManager().canRequestPackageInstalls()) {
      say("Allow Long Range to install apps, then come back and tap INSTALL.");
      app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
    } else if (working) say("Still checking. Try again in a moment.");
    else commit(false);
  }); }

  /** The page asks for this only on the main menu with nothing begun. Android closes the game and does not let it open itself again. */
  @JavascriptInterface public void installNow() { main.post(() -> {
    synchronized (this) { if (!visible || busy || working || ready == 0 || !automatic()) return; }
    commit(false);
  }); }
  private boolean automatic() { return Build.VERSION.SDK_INT >= 31 && ready != tried && app.getPackageManager().canRequestPackageInstalls(); }

  // Called by the activity.
  void shown() {
    visible = true;
    if (question != null) { Intent q = question; question = null; app.startActivity(q); }
    else if (System.currentTimeMillis() - checked > EVERY) { checked = System.currentTimeMillis(); check(); }
  }
  /** Out of sight is the moment an update disturbs nobody. */
  void hidden() {
    visible = false;
    if (ready > 0 && !busy && !working && automatic()) commit(true);
  }

  private void work() {
    String result;
    try { result = download(); }
    catch (Refused e) { result = e.getMessage(); checked = 0; } // Tried again the next time the game opens.
    catch (IOException e) { checked = 0; result = "Could not reach GitHub. The game works without it."; }
    catch (Exception e) { result = "The update could not be read."; }
    synchronized (this) { working = false; }
    say(result);
  }

  private static class Refused extends IOException { Refused(String m) { super(m); } }

  private String download() throws Exception {
    JSONObject release;
    try (InputStream in = open(app.getString(R.string.releases) + "/latest", "application/vnd.github+json")) { release = new JSONObject(new String(readAll(in), StandardCharsets.UTF_8)); }
    String tag = release.getString("tag_name");
    long version = Long.parseLong(tag.substring(tag.lastIndexOf('.') + 1));
    if (version <= installed()) return "Up to date.";
    if (version == ready) return "";
    JSONArray assets = release.getJSONArray("assets");
    for (int i = 0; i < assets.length(); i++) {
      JSONObject asset = assets.getJSONObject(i);
      if (!APK.equals(asset.getString("name"))) continue;
      say("Downloading " + name(version) + "…");
      File part = new File(apk.getPath() + ".part");
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      try (InputStream in = open(asset.getString("url"), "application/octet-stream"); OutputStream out = new FileOutputStream(part)) {
        byte[] buffer = new byte[65536];
        for (int n; (n = in.read(buffer)) > 0; ) { sha.update(buffer, 0, n); out.write(buffer, 0, n); }
      }
      StringBuilder digest = new StringBuilder("sha256:");
      for (byte b : sha.digest()) digest.append(String.format("%02x", b));
      if (!digest.toString().equals(asset.optString("digest")) || versionOf(part) != version) { part.delete(); return "The download was damaged. It will be tried again."; }
      synchronized (this) { if (!part.renameTo(apk)) return "Could not store the update."; ready = version; }
      return "";
    }
    return "The newest release has no app file.";
  }

  /** GitHub sends the file from another address. */
  private static InputStream open(String address, String accept) throws IOException {
    for (int hop = 0; hop < 5; hop++) {
      HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
      c.setInstanceFollowRedirects(false);
      c.setConnectTimeout(15000); c.setReadTimeout(30000);
      c.setRequestProperty("User-Agent", "long-range-steel");
      c.setRequestProperty("Accept", accept);
      int code = c.getResponseCode();
      if (code == 200) return c.getInputStream();
      String next = c.getHeaderField("Location"); c.disconnect();
      if (code == 403 || code == 429) throw new Refused("GitHub is busy. Try again later.");
      if (code == 404) throw new Refused("No release was found on GitHub.");
      if (code / 100 != 3 || next == null) throw new IOException("HTTP " + code);
      address = new URL(new URL(address), next).toString();
    }
    throw new IOException("Too many redirects");
  }

  /** Copying the app to Android's installer takes a moment, so it does not hold up the screen. */
  private void commit(boolean unseen) {
    synchronized (this) { if (working) return; working = true; tried = ready; }
    say("Installing…");
    new Thread(() -> { try { hand(unseen); } finally { synchronized (this) { working = false; } main.post(app::updateChanged); } }, "install").start();
  }
  /** @param unseen only while the player is away: given up when they come back in the meantime. */
  private void hand(boolean unseen) {
    PackageInstaller installer = app.getPackageManager().getPackageInstaller(); int id = -1;
    try {
      PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
      params.setAppPackageName(app.getPackageName());
      if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
      id = installer.createSession(params);
      try (PackageInstaller.Session session = installer.openSession(id)) {
        try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("app", 0, apk.length())) {
          byte[] buffer = new byte[65536];
          for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
          session.fsync(out);
        }
        if (unseen && (visible || busy)) { session.abandon(); tried = 0; say(""); return; }
        Intent answer = new Intent(app, Answer.class);
        session.commit(PendingIntent.getBroadcast(app, id, answer, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
      }
    } catch (IOException | RuntimeException e) {
      try { if (id >= 0) installer.abandonSession(id); } catch (RuntimeException gone) { /* Already closed. */ }
      say("Android did not start the update."); }
  }

  /** Android's answer to an install. Not reachable from other apps. */
  public static class Answer extends BroadcastReceiver {
    @SuppressWarnings("deprecation") // The typed version needs Android 13.
    @Override public void onReceive(Context context, Intent intent) {
      Updater u = current;
      if (u == null) return;
      int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
      if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
        Intent ask = intent.getParcelableExtra(Intent.EXTRA_INTENT);
        if (u.visible) u.app.startActivity(ask); else u.question = ask;
      } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) u.say("Update postponed.");
      else if (status != PackageInstaller.STATUS_SUCCESS) u.say("Android refused the update: " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    }
  }

  private void say(String text) {
    synchronized (this) { message = text; }
    main.post(app::updateChanged);
  }
  private static String name(long version) { return "1.0." + version; }
  private long installed() {
    try { return app.getPackageManager().getPackageInfo(app.getPackageName(), 0).getLongVersionCode(); }
    catch (Exception impossible) { return Long.MAX_VALUE; }
  }
  /** 0 unless the file is a complete build of this app. */
  private long versionOf(File file) {
    PackageInfo info = file.exists() ? app.getPackageManager().getPackageArchiveInfo(file.getPath(), 0) : null;
    return info != null && app.getPackageName().equals(info.packageName) ? info.getLongVersionCode() : 0;
  }
  private static byte[] readAll(InputStream in) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buffer = new byte[8192];
    for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
    return out.toByteArray();
  }
}
