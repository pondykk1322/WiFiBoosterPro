package com.wifibooster.pro;

import android.app.AppOpsManager;
import android.app.usage.NetworkStats;
import android.app.usage.NetworkStatsManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.os.Process;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** ประวัติการใช้ข้อมูลรายแอปและรายวัน อ่านจากระบบ ต้องให้สิทธิ์ "การเข้าถึงข้อมูลการใช้งาน" */
final class Usage {
    private Usage() {}

    static boolean allowed(Context c) {
        try {
            AppOpsManager a = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
            return a.checkOpNoThrow("android:get_usage_stats", Process.myUid(), c.getPackageName()) == AppOpsManager.MODE_ALLOWED;
        } catch (Exception e) { return false; }
    }

    private static final long DAY = 86400000L;

    private static long midnight() {
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, 0); t.set(Calendar.MINUTE, 0); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
        return t.getTimeInMillis();
    }

    private static long deviceTotal(NetworkStatsManager m, int type, long from, long to) {
        try {
            NetworkStats.Bucket b = m.querySummaryForDevice(type, null, from, to);
            return b.getRxBytes() + b.getTxBytes();
        } catch (Exception e) { return -1; }
    }

    static JSONObject summary(Context c, int days) throws JSONException {
        JSONObject out = new JSONObject();
        NetworkStatsManager m = (NetworkStatsManager) c.getSystemService(Context.NETWORK_STATS_SERVICE);
        long end = System.currentTimeMillis(), today = midnight(), start = today - (days - 1) * DAY;
        // รายวัน (สูงสุด 14 วัน)
        JSONArray dl = new JSONArray();
        SimpleDateFormat f = new SimpleDateFormat("d/M", Locale.US);
        boolean mobileOk = true;
        for (int i = 0; i < Math.min(days, 14); i++) {
            long a = today - (long) (Math.min(days, 14) - 1 - i) * DAY, b = a + DAY;
            long w = deviceTotal(m, ConnectivityManager.TYPE_WIFI, a, b), mo = deviceTotal(m, ConnectivityManager.TYPE_MOBILE, a, b);
            if (mo < 0) mobileOk = false;
            dl.put(new JSONObject().put("d", f.format(new Date(a))).put("wifi", Math.max(0, w)).put("mobile", Math.max(0, mo)));
        }
        out.put("daily", dl).put("mobileOk", mobileOk);
        // รายแอป
        Map<Integer, long[]> by = new HashMap<Integer, long[]>();
        int[] types = { ConnectivityManager.TYPE_WIFI, ConnectivityManager.TYPE_MOBILE };
        for (int t = 0; t < 2; t++) {
            NetworkStats ns = null;
            try {
                ns = m.querySummary(types[t], null, start, end);
                NetworkStats.Bucket b = new NetworkStats.Bucket();
                while (ns.hasNextBucket()) {
                    ns.getNextBucket(b);
                    long[] v = by.get(b.getUid());
                    if (v == null) { v = new long[2]; by.put(b.getUid(), v); }
                    v[t] += b.getRxBytes() + b.getTxBytes();
                }
            } catch (Exception ignored) {
            } finally { if (ns != null) ns.close(); }
        }
        PackageManager pm = c.getPackageManager();
        List<JSONObject> apps = new ArrayList<JSONObject>();
        for (Map.Entry<Integer, long[]> e : by.entrySet()) {
            long total = e.getValue()[0] + e.getValue()[1];
            if (total <= 0) continue;
            int uid = e.getKey();
            String name;
            if (uid == -4) name = "แอปที่ถูกถอนออกไปแล้ว";
            else if (uid == -5) name = "แชร์เน็ต (ฮอตสปอต)";
            else if (uid == 0) name = "ระบบ (root)";
            else if (uid == 1000) name = "ระบบ Android";
            else {
                String[] pk = pm.getPackagesForUid(uid);
                name = pk == null || pk.length == 0 ? "UID " + uid : pk[0];
                try { name = pm.getApplicationLabel(pm.getApplicationInfo(name, 0)).toString(); } catch (Exception ignored) { }
            }
            apps.add(new JSONObject().put("name", name).put("wifi", e.getValue()[0]).put("mobile", e.getValue()[1]));
        }
        Collections.sort(apps, new Comparator<JSONObject>() {
            public int compare(JSONObject a, JSONObject b) {
                return Long.compare(b.optLong("wifi") + b.optLong("mobile"), a.optLong("wifi") + a.optLong("mobile"));
            }
        });
        JSONArray al = new JSONArray();
        for (int i = 0; i < Math.min(25, apps.size()); i++) al.put(apps.get(i));
        out.put("apps", al);
        return out;
    }
}
