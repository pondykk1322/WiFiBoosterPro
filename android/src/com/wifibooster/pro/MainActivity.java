package com.wifibooster.pro;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import android.net.Uri;
import android.net.VpnService;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** หน้าจอเป็น HTML/CSS/JS (โฟลเดอร์ web และ common) ส่วนคลาสนี้ทำงานกับระบบ Android ให้ */
public class MainActivity extends Activity {
    private final Handler ui = new Handler();
    private static MainActivity cur;
    static void notifyUpd(String m) { MainActivity a = cur; if (a != null) a.send("updfail", "ติดตั้งไม่สำเร็จ: " + (m == null ? "ไม่ทราบสาเหตุ" : m)); }
    private WebView web;
    private boolean testing, finding;
    private volatile boolean resumed;
    private volatile int live;
    private Intent pending;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(11, 18, 34));
        getWindow().setNavigationBarColor(Color.rgb(14, 23, 43));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(11, 18, 34));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        // อนุญาตเฉพาะหน้าที่อยู่ในแอป กันหน้าเว็บภายนอกเข้าถึง Native
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return true; }
        });
        web.addJavascriptInterface(new Bridge(), "Native");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, 1);
        }
    }

    @Override
    public void onBackPressed() {
        // ให้หน้าจอย้อนกลับก่อน ถ้าอยู่หน้าแรกแล้วจึงออกจากแอป
        web.evaluateJavascript("window.WB ? WB.back() : false", new ValueCallback<String>() {
            public void onReceiveValue(String handled) { if (!"true".equals(handled)) finish(); }
        });
    }

    @Override protected void onResume() { cur = this; super.onResume(); resumed = true; send("resume", true); }
    @Override protected void onPause() { resumed = false; live++; super.onPause(); }
    @Override protected void onDestroy() { if (cur == this) cur = null; live++; web.destroy(); web = null; super.onDestroy(); }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { send("resume", true); }

    void send(final String type, final Object data) {
        ui.post(new Runnable() {
            public void run() {
                if (web == null) return;
                try {
                    JSONObject m = new JSONObject().put("t", type).put("data", data);
                    web.evaluateJavascript("window.WB&&WB.recv(" + m.toString() + ")", null);
                } catch (JSONException ignored) { }
            }
        });
    }

    private void toast(String text) { send("toast", text); }

    private class Bridge {
        @JavascriptInterface
        public String lang() { return Dns.prefs(MainActivity.this).getString("lang", ""); }

        @JavascriptInterface
        public String theme() { return Dns.prefs(MainActivity.this).getString("theme", ""); }

        @JavascriptInterface
        public void post(final String json) {
            ui.post(new Runnable() {
                public void run() {
                    try {
                        JSONObject m = new JSONObject(json);
                        handle(m.getString("cmd"), m.opt("arg"));
                    } catch (Exception e) {
                        toast("ผิดพลาด: " + e.getMessage());
                    }
                }
            });
        }
    }

    /** รับคำสั่งจากหน้าจอ รับเฉพาะคำสั่งที่กำหนดไว้ */
    private void handle(String cmd, Object arg) throws Exception {
        if (cmd.equals("state")) sendState();
        else if (cmd.equals("updCheck")) Upd.check(this);
        else if (cmd.equals("updInstall")) Upd.install(this);
        else if (cmd.equals("dns")) useDns(((Number) arg).intValue());
        else if (cmd.equals("dnsOff")) dnsOff();
        else if (cmd.equals("fastest")) fastest();
        else if (cmd.equals("stop")) stopVpn();
        else if (cmd.equals("apps")) loadApps();
        else if (cmd.equals("saveBlocked")) saveBlocked((JSONArray) arg);
        else if (cmd.equals("block")) startBlock();
        else if (cmd.equals("net")) send("net", network());
        else if (cmd.equals("liveStart")) liveStart();
        else if (cmd.equals("liveStop")) live++;
        else if (cmd.equals("scanResults")) send("scan", scanResults());
        else if (cmd.equals("scan")) rescan();
        else if (cmd.equals("ping") || cmd.equals("speed") || cmd.equals("dnsbench") || cmd.equals("diag") || cmd.equals("bloat")) test(cmd);
        else if (cmd.equals("extras")) sendExtras();
        else if (cmd.equals("extra")) openExtra(EXTRAS[((Number) arg).intValue()]);
        else if (cmd.equals("caps")) sendCaps();
        else if (cmd.equals("usage")) sendUsage(((Number) arg).intValue());
        else if (cmd.equals("sched")) saveSched((JSONObject) arg);
        else if (cmd.equals("lang")) Dns.prefs(this).edit().putString("lang", "en".equals(String.valueOf(arg)) ? "en" : "th").apply();
        else if (cmd.equals("pref")) Dns.prefs(this).edit().putString("theme", String.valueOf(arg)).apply();
        else if (cmd.equals("copy")) {
            ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("dns", String.valueOf(arg)));
            toast("คัดลอก " + arg + " แล้ว");
        } else if (cmd.equals("open")) openSettings(String.valueOf(arg));
    }

    // ------------------------------------------------------------ ความสามารถของเครื่อง / ตั้งเวลา / ข้อมูล
    private void sendCaps() throws JSONException {
        PackageManager pm = getPackageManager();
        send("caps", new JSONObject().put("brand", Build.MANUFACTURER.toLowerCase(Locale.US)).put("model", Build.MODEL).put("sdk", Build.VERSION.SDK_INT)
                .put("wifi", pm.hasSystemFeature(PackageManager.FEATURE_WIFI))
                .put("direct", Dns.direct(this))
                .put("loc", checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED)
                .put("usage", Usage.allowed(this))
                .put("sch", new JSONObject().put("on", Sched.enabled(this)).put("start", Sched.start(this)).put("end", Sched.end(this)))
                .put("theme", Dns.prefs(this).getString("theme", "")));
    }

    private void saveSched(JSONObject o) throws JSONException {
        boolean on = o.getBoolean("on");
        if (on && !Dns.direct(this)) { toast("ต้องปลดสิทธิ์โหมดตั้งค่าตรงก่อน จึงจะตั้งเวลาได้"); sendCaps(); return; }
        int s = Math.max(0, Math.min(1439, o.getInt("start"))), e = Math.max(0, Math.min(1439, o.getInt("end")));
        if (on && s == e) { toast("เวลาเริ่มกับเวลาจบต้องไม่เท่ากัน"); sendCaps(); return; }
        Sched.save(this, on, s, e);
        if (on && Sched.inWindow(this) && Dns.directActive(this) < 0) { Dns.applyDirect(this, Dns.last(this)); refreshSoon(); }
        toast(on ? "ตั้งเวลาแล้ว" : "ปิดการตั้งเวลาแล้ว");
        sendCaps();
    }

    private void sendUsage(final int days) {
        if (!Usage.allowed(this)) { send("usage", new JSONObject()); return; }
        new Thread() {
            @Override public void run() {
                try { send("usage", Usage.summary(MainActivity.this, days <= 1 ? 1 : days <= 7 ? 7 : 30)); }
                catch (Exception e) { toast("อ่านข้อมูลการใช้งานไม่สำเร็จ: " + e.getMessage()); send("usage", new JSONObject()); }
            }
        }.start();
    }

    // ------------------------------------------------------------ VPN
    private void sendState() throws JSONException {
        String mode = BoostVpnService.mode;
        boolean direct = Dns.direct(this);
        int active = -1;
        if (direct) active = Dns.directActive(this);
        else if (BoostVpnService.DNS.equals(mode))
            for (int i = 0; i < Dns.PROVIDERS.length; i++) if (Dns.PROVIDERS[i][0].equals(BoostVpnService.label)) active = i;
        send("state", new JSONObject().put("direct", direct).put("active", active).put("sdk", Build.VERSION.SDK_INT)
                .put("blocking", BoostVpnService.BLOCK.equals(mode)).put("queries", BoostVpnService.queries));
    }

    /** เปิด DNS: ตั้งในระบบตรงๆ ถ้ามีสิทธิ์ ไม่งั้นใช้ VPN ในเครื่อง */
    private void useDns(final int i) {
        if (!Dns.direct(this)) {
            Dns.remember(this, i);
            startVpn(Dns.vpnIntent(this, i));
            return;
        }
        new Thread() {
            @Override public void run() {
                final boolean ok = Dns.reachable(i);
                ui.post(new Runnable() {
                    public void run() {
                        if (!ok) { toast("เครือข่ายนี้ต่อ DNS ส่วนตัวไม่ได้ จึงไม่เปลี่ยนค่า"); return; }
                        if (BoostVpnService.DNS.equals(BoostVpnService.mode)) stopVpn();
                        Dns.applyDirect(MainActivity.this, i);
                        toast("ตั้ง " + Dns.PROVIDERS[i][0] + " ในระบบแล้ว");
                        refreshSoon();
                    }
                });
            }
        }.start();
    }

    private void dnsOff() {
        if (Dns.directActive(this) >= 0) {
            Dns.restoreDirect(this);
            toast("คืนค่า DNS เดิมแล้ว");
            refreshSoon();
        } else {
            stopVpn();
        }
    }

    private void fastest() {
        if (finding) return;
        finding = true;
        new Thread() {
            @Override public void run() {
                int best = -1;
                long bestMs = Long.MAX_VALUE;
                String[] domains = { "google.com", "facebook.com", "youtube.com", "line.me", "shopee.co.th" };
                for (int i = 0; i < 3; i++) {          // ไม่รวม AdGuard เพราะบล็อกเนื้อหา
                    long sum = 0;
                    int ok = 0;
                    for (String d : domains) {
                        long ms = query(Dns.PROVIDERS[i][1], d);
                        if (ms >= 0) { sum += ms; ok++; }
                    }
                    if (ok >= 4 && sum / ok < bestMs) { bestMs = sum / ok; best = i; }
                }
                final int chosen = best;
                final long ms = bestMs;
                ui.post(new Runnable() {
                    public void run() {
                        finding = false;
                        send("found", true);
                        if (chosen < 0) { toast("ไม่มี DNS ตอบกลับ ตรวจการเชื่อมต่อก่อน"); return; }
                        if (isFinishing() || !resumed) return;
                        toast(Dns.PROVIDERS[chosen][0] + " เร็วสุด (" + ms + " ms)");
                        useDns(chosen);
                    }
                });
            }
        }.start();
    }

    private void startVpn(Intent service) {
        Intent ask = VpnService.prepare(this);
        if (ask != null) {
            pending = service;
            try { startActivityForResult(ask, 2); }
            catch (Exception e) { toast("เครื่องนี้ไม่อนุญาตให้ใช้ VPN"); }
            return;
        }
        startService(service);
        refreshSoon();
    }
    private void stopVpn() {
        startService(new Intent(this, BoostVpnService.class).setAction(BoostVpnService.STOP));
        refreshSoon();
    }

    private void refreshSoon() {
        ui.postDelayed(new Runnable() {
            public void run() { try { sendState(); } catch (JSONException ignored) { } }
        }, 700);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != 2) return;
        if (result == RESULT_OK && pending != null) { startService(pending); refreshSoon(); }
        else toast("ต้องกด ตกลง เพื่ออนุญาต VPN");
        pending = null;
    }

    // ------------------------------------------------------------ บล็อกแอป
    private SharedPreferences prefs() { return getSharedPreferences("wb", MODE_PRIVATE); }

    private Set<String> blocked() { return new HashSet<String>(prefs().getStringSet("blocked", new HashSet<String>())); }

    private void saveBlocked(JSONArray list) throws JSONException {
        Set<String> set = new HashSet<String>();
        for (int i = 0; i < list.length(); i++) set.add(list.getString(i));
        prefs().edit().putStringSet("blocked", set).apply();
    }

    private void startBlock() {
        Set<String> chosen = blocked();
        if (chosen.isEmpty()) { toast("เลือกแอปก่อน"); return; }
        Intent i = new Intent(this, BoostVpnService.class).setAction(BoostVpnService.BLOCK);
        i.putStringArrayListExtra("apps", new ArrayList<String>(chosen));
        startVpn(i);
    }

    private void loadApps() {
        new Thread() {
            @Override public void run() {
                try {
                    PackageManager pm = getPackageManager();
                    Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
                    List<ResolveInfo> apps = pm.queryIntentActivities(launcher, 0);
                    Collections.sort(apps, new ResolveInfo.DisplayNameComparator(pm));
                    Set<String> seen = new HashSet<String>();
                    JSONArray list = new JSONArray();
                    for (ResolveInfo r : apps) {
                        String pkg = r.activityInfo.packageName;
                        if (pkg.equals(getPackageName()) || !seen.add(pkg)) continue;
                        list.put(new JSONObject().put("pkg", pkg).put("name", r.loadLabel(pm).toString()).put("icon", png(r.loadIcon(pm))));
                    }
                    send("apps", new JSONObject().put("apps", list).put("blocked", new JSONArray(blocked())));
                } catch (Exception e) {
                    toast("โหลดรายชื่อแอปไม่ได้");
                }
            }
        }.start();
    }

    private static String png(Drawable d) {
        try {
            Bitmap b = Bitmap.createBitmap(72, 72, Bitmap.Config.ARGB_8888);
            d.setBounds(0, 0, 72, 72);
            d.draw(new Canvas(b));
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
            return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    // ------------------------------------------------------------ สัญญาณ
    private WifiManager wifi() { return (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE); }

    private JSONObject network() throws JSONException {
        LinkProperties lp = wifiLink();
        WifiInfo w = wifi().getConnectionInfo();
        JSONObject o = new JSONObject();
        if (lp == null || w == null) return o.put("connected", false);
        String ssid = w.getSSID();
        if (ssid == null || ssid.contains("unknown")) ssid = "ต้องอนุญาตตำแหน่งและเปิด GPS";
        String ip = "-";
        for (LinkAddress a : lp.getLinkAddresses())
            if (a.getAddress() instanceof Inet4Address) ip = a.getAddress().getHostAddress() + " /" + a.getPrefixLength();
        StringBuilder dns = new StringBuilder();
        for (InetAddress d : lp.getDnsServers()) dns.append(dns.length() == 0 ? "" : ", ").append(d.getHostAddress());
        return o.put("connected", true).put("rssi", w.getRssi()).put("link", w.getLinkSpeed())
                .put("band", band(w.getFrequency())).put("channel", channel(w.getFrequency()))
                .put("ssid", ssid.replace("\"", "")).put("ip", ip).put("gateway", gateway(lp)).put("dns", dns.toString());
    }

    private void liveStart() {
        final int session = ++live;
        new Thread() {
            @Override public void run() {
                while (live == session && resumed) {
                    try {
                        JSONObject o = network();
                        if (o.getBoolean("connected")) o.put("ping", pingOnce(o.getString("gateway")));
                        if (live == session) send("live", o);
                        Thread.sleep(1000);
                    } catch (Exception e) {
                        return;
                    }
                }
            }
        }.start();
    }

    private void rescan() {
        wifi().startScan();
        ui.postDelayed(new Runnable() {
            public void run() { try { send("scan", scanResults()); } catch (JSONException ignored) { } }
        }, 4000);
    }

    private JSONObject scanResults() throws JSONException {
        JSONObject o = new JSONObject();
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED)
            return o.put("needPermission", true);
        List<ScanResult> results = new ArrayList<ScanResult>(wifi().getScanResults());
        Collections.sort(results, new Comparator<ScanResult>() {
            public int compare(ScanResult a, ScanResult b) { return b.level - a.level; }
        });
        int[] crowd = new int[3];
        int[] main = { 1, 6, 11 };
        JSONArray items = new JSONArray();
        for (ScanResult r : results) {
            if (r.frequency < 3000)
                for (int i = 0; i < 3; i++) if (Math.abs(channel(r.frequency) - main[i]) <= 4) crowd[i]++;
            items.put(new JSONObject().put("ssid", r.SSID == null || r.SSID.length() == 0 ? "(ซ่อนชื่อ)" : r.SSID)
                    .put("band", band(r.frequency)).put("channel", channel(r.frequency)).put("level", r.level));
        }
        int best = crowd[1] < crowd[0] ? 1 : 0;
        if (crowd[2] < crowd[best]) best = 2;
        return o.put("items", items).put("best", main[best]).put("crowd", crowd[best]);
    }

    // ------------------------------------------------------------ ทดสอบ
    private interface Job { void run() throws Exception; }

    private void test(final String kind) {
        if (testing) return;
        testing = true;
        final Job job = new Job() {
            public void run() throws Exception {
                if (kind.equals("ping")) ping();
                else if (kind.equals("speed")) speed();
                else if (kind.equals("diag")) diagRun();
                else if (kind.equals("bloat")) bloat();
                else dnsBench();
            }
        };
        new Thread() {
            @Override public void run() {
                try { job.run(); }
                catch (Exception e) { output("ผิดพลาด: " + e.getMessage()); }
                ui.post(new Runnable() { public void run() { testing = false; send("testDone", true); } });
            }
        }.start();
    }

    private void output(String line) { send("line", line); }

    private void ping() throws Exception {
        LinkProperties lp = wifiLink();
        String gw = lp == null ? null : gateway(lp);
        String[][] targets = { { "เราท์เตอร์", gw }, { "Cloudflare", "1.1.1.1" }, { "Google", "8.8.8.8" } };
        for (String[] t : targets) {
            if (t[1] == null || t[1].equals("-")) continue;
            Process p = new ProcessBuilder("/system/bin/ping", "-c", "5", "-W", "2", t[1]).redirectErrorStream(true).start();
            BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream()));
            String line, loss = "ไม่ทราบ", avg = "ไม่ตอบ";
            while ((line = r.readLine()) != null) {
                if (line.contains("packet loss")) for (String part : line.split(",")) if (part.contains("packet loss")) loss = part.trim().split(" ")[0];
                if (line.startsWith("rtt") || line.startsWith("round-trip")) avg = line.split("=")[1].trim().split("/")[1] + " ms";
            }
            p.waitFor();
            output(t[0] + " (" + t[1] + ")\n   เฉลี่ย " + avg + ", หาย " + loss);
        }
        output("ถ้า ping เราท์เตอร์สูง = ปัญหาที่สัญญาณ Wi-Fi\nถ้าเราท์เตอร์ต่ำแต่ปลายทางสูง = ปัญหาที่ผู้ให้บริการ");
    }
    /** ปิง host จำนวน count ครั้ง คืนค่า {หาย%, เฉลี่ย ms, สูงสุด ms} (เฉลี่ย -1 = ไม่ตอบ) */
    private double[] pingStats(String host, int count, String interval) throws Exception {
        Process p = new ProcessBuilder("/system/bin/ping", "-c", String.valueOf(count), "-i", interval, "-W", "2", host).redirectErrorStream(true).start();
        BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream()));
        String line;
        double loss = 100, avg = -1, max = -1;
        while ((line = r.readLine()) != null) {
            if (line.contains("packet loss")) for (String part : line.split(",")) if (part.contains("packet loss")) { try { loss = Double.parseDouble(part.trim().split("%")[0]); } catch (Exception e) { } }
            if ((line.startsWith("rtt") || line.startsWith("round-trip")) && line.contains("=")) {
                String[] v = line.split("=")[1].trim().split(" ")[0].split("/");
                try { avg = Double.parseDouble(v[1]); max = Double.parseDouble(v[2]); } catch (Exception e) { }
            }
        }
        p.waitFor();
        return new double[] { loss, avg, max };
    }

    /** วินิจฉัยด่วน: ปิงเราท์เตอร์/อินเทอร์เน็ต + เวลา DNS แล้วส่งผลให้หน้าจอสรุปปัญหา */
    private void diagRun() throws Exception {
        output("กำลังวินิจฉัย…");
        LinkProperties lp = wifiLink();
        String gw = lp == null ? null : gateway(lp);
        JSONObject o = new JSONObject();
        if (gw != null && !gw.equals("-")) { double[] g = pingStats(gw, 4, "0.3"); o.put("gwLoss", g[0]).put("gwAvg", g[1]); }
        double[] n = pingStats("1.1.1.1", 4, "0.3");
        o.put("netLoss", n[0]).put("netAvg", n[1]);
        long dnsMs = -1;
        if (lp != null && !lp.getDnsServers().isEmpty()) dnsMs = query(lp.getDnsServers().get(0).getHostAddress(), "google.com");
        o.put("dnsMs", dnsMs);
        send("diag", o);
    }

    /** ทดสอบ Bufferbloat: เทียบปิงตอนเน็ตว่างกับตอนโหลดข้อมูลเต็มท่อ */
    private void bloat() throws Exception {
        output("1/2 วัดปิงตอนเน็ตว่าง…");
        double[] idle = pingStats("1.1.1.1", 8, "0.3");
        if (idle[1] < 0) { output("ออกอินเทอร์เน็ตไม่ได้ ทดสอบไม่ได้"); return; }
        output(String.format(Locale.US, "   ปิงตอนว่าง เฉลี่ย %.0f ms", idle[1]));
        output("2/2 วัดปิงตอนโหลดข้อมูลเต็มท่อ (ประมาณ 8 วินาที) อย่าเพิ่งปิดแอป…");
        final java.util.concurrent.atomic.AtomicBoolean stop = new java.util.concurrent.atomic.AtomicBoolean(false);
        for (int i = 0; i < 3; i++) new Thread() {
            @Override public void run() {
                byte[] buf = new byte[65536];
                while (!stop.get()) {
                    HttpURLConnection c = null;
                    try {
                        c = (HttpURLConnection) new URL("https://speed.cloudflare.com/__down?bytes=100000000").openConnection();
                        c.setConnectTimeout(5000); c.setReadTimeout(5000);
                        InputStream in = c.getInputStream();
                        while (!stop.get() && in.read(buf) > 0) { }
                    } catch (Exception e) { try { Thread.sleep(300); } catch (InterruptedException ie) { } }
                    finally { if (c != null) c.disconnect(); }
                }
            }
        }.start();
        double[] load;
        try { Thread.sleep(1200); load = pingStats("1.1.1.1", 14, "0.5"); } finally { stop.set(true); }
        if (load[1] < 0) { output("ตอนโหลดเต็มท่อปิงไม่ตอบเลย (เน็ตอิ่มมาก) ถือว่าแย่"); load = new double[] { 100, 2000, 2000 }; }
        double inc = load[1] - idle[1];
        String grade = inc < 30 ? "A" : inc < 60 ? "B" : inc < 150 ? "C" : inc < 300 ? "D" : "F";
        output(String.format(Locale.US, "   ปิงตอนโหลด เฉลี่ย %.0f ms (สูงสุด %.0f ms, หาย %.0f%%)\nปิงเพิ่มขึ้น %.0f ms  เกรด %s", load[1], load[2], load[0], inc, grade));
        send("bloat", new JSONObject().put("idle", idle[1]).put("load", load[1]).put("inc", inc).put("grade", grade));
    }
    private void speed() throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("https://speed.cloudflare.com/__down?bytes=10000000").openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        try {
            if (c.getResponseCode() != 200) throw new Exception("เซิร์ฟเวอร์ตอบ " + c.getResponseCode());
            InputStream in = c.getInputStream();
            byte[] buf = new byte[65536];
            long total = 0, start = System.nanoTime();
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (System.nanoTime() - start > 30000000000L) break;
            }
            double sec = (System.nanoTime() - start) / 1e9;
            output(String.format(Locale.US, "ดาวน์โหลดประมาณ %.1f Mbps (%.1f MB ใน %.1f วินาที)", total * 8 / 1e6 / sec, total / 1e6, sec));
        } finally {
            c.disconnect();
        }
    }
    private void dnsBench() throws Exception {
        List<String[]> servers = new ArrayList<String[]>();
        LinkProperties lp = wifiLink();
        if (lp != null && !lp.getDnsServers().isEmpty()) servers.add(new String[] { "DNS ปัจจุบัน", lp.getDnsServers().get(0).getHostAddress() });
        servers.add(new String[] { "Cloudflare", "1.1.1.1" });
        servers.add(new String[] { "Google", "8.8.8.8" });
        servers.add(new String[] { "Quad9", "9.9.9.9" });
        String[] domains = { "google.com", "facebook.com", "youtube.com", "wikipedia.org", "line.me", "shopee.co.th" };
        for (String[] s : servers) {
            long sum = 0;
            int ok = 0;
            for (String d : domains) {
                long ms = query(s[1], d);
                if (ms >= 0) { sum += ms; ok++; }
            }
            output(s[0] + ": " + (ok == 0 ? "ไม่ตอบ" : "เฉลี่ย " + (sum / ok) + " ms (" + ok + "/" + domains.length + ")"));
        }
    }

    // ------------------------------------------------------------ แอปเสริมและหน้าตั้งค่า
    private static final String PLAY = "https://play.google.com/store/apps/details?id=";
    private static final String[][] EXTRAS = {
        // ชื่อ, แพ็กเกจ, ใช้ทำอะไร, ลิงก์
        { "Speedtest (Ookla)", "org.zwanoo.android.speedtest", "วัดความเร็วเน็ตและ ping", PLAY + "org.zwanoo.android.speedtest" },
        { "FAST (Netflix)", "com.netflix.Speedtest", "วัดความเร็วดาวน์โหลดแบบง่าย", PLAY + "com.netflix.Speedtest" },
        { "WiFiman", "com.ubnt.usurvey", "ดูสัญญาณ Wi-Fi และอุปกรณ์ในวง", PLAY + "com.ubnt.usurvey" },
        { "WiFiAnalyzer (โอเพนซอร์ส)", "com.vrem.wifianalyzer", "กราฟช่องสัญญาณ (โหลดผ่าน F-Droid)", "https://f-droid.org/packages/com.vrem.wifianalyzer/" },
        { "Fing", "com.overlook.android.fing", "ดูว่ามีใครใช้ Wi-Fi อยู่บ้าง", PLAY + "com.overlook.android.fing" },
        { "PingTools", "ua.com.streamsoft.pingtools", "Ping, traceroute และเครื่องมือเครือข่าย", PLAY + "ua.com.streamsoft.pingtools" },
        { "1.1.1.1 (Cloudflare)", "com.cloudflare.onedotonedotonedotone", "DNS/VPN ของ Cloudflare (เปิดพร้อมโหมด DNS ของแอปนี้ไม่ได้)", PLAY + "com.cloudflare.onedotonedotonedotone" },
    };

    private void sendExtras() throws JSONException {
        JSONArray list = new JSONArray();
        for (String[] a : EXTRAS)
            list.put(new JSONObject().put("name", a[0]).put("desc", a[2])
                    .put("installed", getPackageManager().getLaunchIntentForPackage(a[1]) != null));
        send("extras", list);
    }

    private void openExtra(String[] a) {
        Intent installed = getPackageManager().getLaunchIntentForPackage(a[1]);
        try {
            startActivity(installed != null ? installed : new Intent(Intent.ACTION_VIEW, Uri.parse(a[3])));
        } catch (Exception e) {
            toast("เปิดไม่ได้ ตรวจว่ามีเบราว์เซอร์หรือ Play Store");
        }
    }

    private void openSettings(String key) {
        String action;
        if (key.equals("wireless")) action = Settings.ACTION_WIRELESS_SETTINGS;
        else if (key.equals("wifi")) action = Settings.ACTION_WIFI_SETTINGS;
        else if (key.equals("panel")) action = Build.VERSION.SDK_INT >= 29 ? "android.settings.panel.action.INTERNET_CONNECTIVITY" : Settings.ACTION_WIFI_SETTINGS;
        else if (key.equals("data")) action = "android.settings.DATA_USAGE_SETTINGS";
        else if (key.equals("vpn")) action = "android.settings.VPN_SETTINGS";
        else if (key.equals("developer")) action = Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS;
        else if (key.equals("battery")) action = Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS;
        else if (key.equals("usage")) action = Settings.ACTION_USAGE_ACCESS_SETTINGS;
        else if (key.equals("app")) action = Settings.ACTION_APPLICATION_DETAILS_SETTINGS;
        else action = Settings.ACTION_SETTINGS;
        try {
            Intent i = new Intent(action);
            if (key.equals("app")) i.setData(Uri.fromParts("package", getPackageName(), null));
            startActivity(i);
        } catch (Exception e) {
            toast("เครื่องนี้ไม่มีหน้านี้ ให้เปิดจากแอปตั้งค่าเอง");
        }
    }

    // ------------------------------------------------------------ ตัวช่วย
    private long query(String server, String domain) {
        DatagramSocket socket = null;
        try {
            ByteArrayOutputStream q = new ByteArrayOutputStream();
            int id = (int) (Math.random() * 65535);
            q.write(new byte[] { (byte) (id >> 8), (byte) id, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0 });
            for (String label : domain.split("\\.")) {
                q.write(label.length());
                q.write(label.getBytes("US-ASCII"));
            }
            q.write(new byte[] { 0, 0, 1, 0, 1 });
            byte[] data = q.toByteArray();
            socket = new DatagramSocket();
            socket.setSoTimeout(2000);
            socket.connect(InetAddress.getByName(server), 53);
            long start = System.nanoTime();
            socket.send(new DatagramPacket(data, data.length));
            DatagramPacket answer = new DatagramPacket(new byte[512], 512);
            socket.receive(answer);
            return (System.nanoTime() - start) / 1000000;
        } catch (Exception e) {
            return -1;
        } finally {
            if (socket != null) socket.close();
        }
    }
    private LinkProperties wifiLink() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && !c.hasTransport(NetworkCapabilities.TRANSPORT_VPN))
                return cm.getLinkProperties(n);
        }
        return null;
    }
    private static String gateway(LinkProperties lp) {
        for (RouteInfo r : lp.getRoutes())
            if (r.isDefaultRoute() && r.getGateway() instanceof Inet4Address) return r.getGateway().getHostAddress();
        return "-";
    }
    private static String band(int f) { return f < 3000 ? "2.4GHz" : f < 5925 ? "5GHz" : "6GHz"; }
    private static int channel(int f) {
        if (f == 2484) return 14;
        if (f < 3000) return (f - 2407) / 5;
        if (f < 5925) return (f - 5000) / 5;
        return (f - 5950) / 5;
    }
    private String pingOnce(String host) {
        if (host.equals("-")) return "-";
        try {
            Process p = new ProcessBuilder("/system/bin/ping", "-c", "1", "-W", "1", host).redirectErrorStream(true).start();
            BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream()));
            String line, result = "ไม่ตอบ";
            while ((line = r.readLine()) != null) {
                int i = line.indexOf("time=");
                if (i >= 0) result = line.substring(i + 5);
            }
            p.waitFor();
            return result;
        } catch (Exception e) {
            return "-";
        }
    }
}
