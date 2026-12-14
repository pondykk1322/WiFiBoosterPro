package com.wifibooster.pro;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * อัปเดตตัวเอง: ตรวจเวอร์ชัน ดาวน์โหลด APK ตรวจ SHA-256 แล้วติดตั้งทับตัวเดิม
 * Android ยังบังคับว่าต้องเซ็นด้วยคีย์เดียวกับตัวที่ติดตั้งอยู่ ไฟล์ที่ถูกแก้หรือเซ็นคนละคีย์จะติดตั้งไม่ได้
 * แหล่งไฟล์ถูกกำหนดตายตัวในโค้ด ไม่มีให้ผู้ใช้หรือหน้าเว็บในแอปเปลี่ยนได้
 */
public class Upd {
    private static final String BASE = "https://github.com/pondykk1322/WiFiBoosterPro/releases/latest/download/";
    private static final String INFO = "android-latest.txt";   // บรรทัด 1 versionCode, 2 versionName, 3 sha256 ของ APK
    private static final String APK = "WiFiBoosterPro.apk";
    private static volatile boolean busy;
    private static volatile String sha = "", ver = "";

    private static String get(String name, int max) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(BASE + name).openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(15000); c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "WiFiBoosterPro");
        try {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            InputStream in = c.getInputStream(); byte[] b = new byte[max]; int n = 0, r;
            while (n < max && (r = in.read(b, n, max - n)) > 0) n += r;
            return new String(b, 0, n, "UTF-8");
        } finally { c.disconnect(); }
    }

    private static boolean canInstall(Context x) {
        try { return (Boolean) x.getPackageManager().getClass().getMethod("canRequestPackageInstalls").invoke(x.getPackageManager()); }
        catch (Throwable t) { return true; }
    }

    static int myCode(Context x) {
        try { return x.getPackageManager().getPackageInfo(x.getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
    }
    static String myName(Context x) {
        try { return x.getPackageManager().getPackageInfo(x.getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
    }

    /** ตรวจเงียบๆ ถ้าไม่มีเน็ตหรือยังไม่มี Release จะไม่แจ้งอะไร */
    static void check(final MainActivity a) {
        new Thread(new Runnable() { public void run() {
            try {
                String[] l = get(INFO, 512).trim().split("\\s*\\r?\\n\\s*");
                int code = Integer.parseInt(l[0].trim());
                String h = l.length > 2 ? l[2].trim().toLowerCase() : "";
                if (!h.matches("[0-9a-f]{64}")) throw new Exception("bad hash");
                sha = h; ver = l[1].trim();
                JSONObject o = new JSONObject().put("newer", code > myCode(a)).put("name", ver).put("cur", myName(a));
                a.send("upd", o);
            } catch (Exception e) { /* เงียบ */ }
        } }).start();
    }

    static void install(final MainActivity a) {
        if (busy) return;
        if (sha.length() != 64) { a.send("updfail", "ยังไม่ได้ตรวจเวอร์ชัน"); return; }
        if (Build.VERSION.SDK_INT >= 26 && !canInstall(a)) {
            a.send("updfail", "ต้องอนุญาต \"ติดตั้งแอปที่ไม่รู้จัก\" ให้ WiFi Booster ก่อน แล้วกดอัปเดตอีกครั้ง");
            try { a.startActivity(new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES", Uri.parse("package:" + a.getPackageName()))); } catch (Exception ignored) { }
            return;
        }
        busy = true;
        final String want = sha;
        new Thread(new Runnable() { public void run() {
            File f = new File(a.getCacheDir(), "upd.apk");
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(BASE + APK).openConnection();
                c.setConnectTimeout(10000); c.setReadTimeout(20000); c.setInstanceFollowRedirects(true);
                c.setRequestProperty("User-Agent", "WiFiBoosterPro");
                if (c.getResponseCode() != 200) throw new Exception("ดาวน์โหลดไม่ได้ (HTTP " + c.getResponseCode() + ")");
                long total = c.getContentLength(), got = 0; int last = -1;
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f);
                byte[] b = new byte[32768]; int r;
                while ((r = in.read(b)) > 0) {
                    out.write(b, 0, r); md.update(b, 0, r); got += r;
                    if (got > 150L * 1024 * 1024) throw new Exception("ไฟล์ใหญ่ผิดปกติ");
                    int p = total > 0 ? (int) (got * 100 / total) : 0;
                    if (p != last) { last = p; a.send("updp", p); }
                }
                out.close(); in.close(); c.disconnect();
                StringBuilder hx = new StringBuilder();
                for (byte x : md.digest()) hx.append(String.format("%02x", x));
                if (!hx.toString().equals(want)) { f.delete(); throw new Exception("ไฟล์ไม่ตรงกับค่าตรวจสอบ SHA-256 จึงไม่ติดตั้ง"); }
                commit(a, f);
            } catch (Exception e) {
                busy = false; f.delete();
                a.send("updfail", e.getMessage() == null ? "อัปเดตไม่สำเร็จ" : e.getMessage());
            }
        } }).start();
    }

    private static void commit(Context x, File f) throws Exception {
        PackageInstaller pi = x.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(x.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) {
            // Android 12+: ถ้าระบบอนุญาต (แอปนี้เป็นผู้ติดตั้งเดิม) จะอัปเดตโดยไม่ถามซ้ำ ไม่งั้นระบบจะถามยืนยันตามปกติ
            try { PackageInstaller.SessionParams.class.getMethod("setRequireUserAction", int.class).invoke(sp, 2); } catch (Throwable ignored) { }
        }
        int id = pi.createSession(sp);
        PackageInstaller.Session s = pi.openSession(id);
        try {
            InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("app", 0, f.length());
            byte[] b = new byte[65536]; int r;
            while ((r = in.read(b)) > 0) out.write(b, 0, r);
            s.fsync(out); out.close(); in.close();
            Intent it = new Intent(x, Result.class).setPackage(x.getPackageName());
            int fl = Build.VERSION.SDK_INT >= 31 ? (PendingIntent.FLAG_UPDATE_CURRENT | 33554432) : PendingIntent.FLAG_UPDATE_CURRENT;
            IntentSender sender = PendingIntent.getBroadcast(x, id, it, fl).getIntentSender();
            s.commit(sender);
        } catch (Exception e) { s.abandon(); throw e; }
        finally { s.close(); }
    }

    /** รับผลจากตัวติดตั้งของระบบ */
    public static class Result extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -1);
            if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent go = (Intent) i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (go != null) { go.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); try { c.startActivity(go); } catch (Exception ignored) { } }
            } else if (st != PackageInstaller.STATUS_SUCCESS) {
                busy = false;
                MainActivity.notifyUpd(i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            }
        }
    }
}
