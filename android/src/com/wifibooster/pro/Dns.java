package com.wifibooster.pro;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;

import java.net.InetSocketAddress;
import java.net.Socket;

/** รายชื่อ DNS และการตั้งค่า ใช้ร่วมกันระหว่างหน้าแอป ปุ่มลัด และ VPN */
final class Dns {
    private Dns() {}

    // ชื่อ, IP หลัก, IP สำรอง, ชื่อสำหรับ DNS ส่วนตัวของระบบ
    static final String[][] PROVIDERS = {
        { "Cloudflare", "1.1.1.1", "1.0.0.1", "one.one.one.one" },
        { "Google", "8.8.8.8", "8.8.4.4", "dns.google" },
        { "Quad9", "9.9.9.9", "149.112.112.112", "dns.quad9.net" },
        { "AdGuard", "94.140.14.14", "94.140.15.15", "dns.adguard-dns.com" },
    };
    private static final String MODE = "private_dns_mode", HOST = "private_dns_specifier";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("wb", Context.MODE_PRIVATE); }

    /** DNS ที่เลือกล่าสุด (ค่าเริ่มต้น Cloudflare) */
    static int last(Context c) {
        int i = prefs(c).getInt("dns", 0);
        return i >= 0 && i < PROVIDERS.length ? i : 0;
    }

    static void remember(Context c, int i) { prefs(c).edit().putInt("dns", i).apply(); }

    static Intent vpnIntent(Context c, int i) {
        String[] p = PROVIDERS[i];
        return new Intent(c, BoostVpnService.class).setAction(BoostVpnService.DNS)
                .putExtra("name", p[0]).putExtra("servers", new String[] { p[1], p[2] });
    }

    /** ตั้งค่าระบบได้ตรงๆ เมื่อ Android 9+ และได้รับสิทธิ์ผ่าน adb แล้ว */
    static boolean direct(Context c) {
        return Build.VERSION.SDK_INT >= 28
                && c.checkSelfPermission("android.permission.WRITE_SECURE_SETTINGS") == PackageManager.PERMISSION_GRANTED;
    }

    private static String read(Context c, String key) {
        try { return Settings.Global.getString(c.getContentResolver(), key); }
        catch (SecurityException e) { return null; }
    }

    /** ลำดับของ DNS ที่แอปตั้งไว้ในระบบ หรือ -1 */
    static int directActive(Context c) {
        if (!direct(c)) return -1;
        String mode = read(c, MODE), host = read(c, HOST);
        if (!"hostname".equals(mode)) return -1;
        for (int i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i][3].equals(host)) return i;
        return -1;
    }

    /** ต่อพอร์ต 853 ได้ไหม ถ้าไม่ได้แล้วฝืนตั้ง เน็ตจะใช้ไม่ได้ (ห้ามเรียกบน UI thread) */
    static boolean reachable(int i) {
        Socket s = new Socket();
        try {
            s.connect(new InetSocketAddress(PROVIDERS[i][3], 853), 3000);
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            try { s.close(); } catch (Exception ignored) { }
        }
    }

    static void applyDirect(Context c, int i) {
        // จำค่าเดิมของผู้ใช้ไว้ครั้งแรก เพื่อคืนให้ตอนปิด
        if (directActive(c) < 0) {
            prefs(c).edit().putString("oldMode", read(c, MODE)).putString("oldHost", read(c, HOST)).apply();
        }
        Settings.Global.putString(c.getContentResolver(), HOST, PROVIDERS[i][3]);
        Settings.Global.putString(c.getContentResolver(), MODE, "hostname");
        remember(c, i);
    }

    static void restoreDirect(Context c) {
        String mode = prefs(c).getString("oldMode", null), host = prefs(c).getString("oldHost", null);
        if (host != null) Settings.Global.putString(c.getContentResolver(), HOST, host);
        Settings.Global.putString(c.getContentResolver(), MODE, mode == null ? "opportunistic" : mode);
    }
}
