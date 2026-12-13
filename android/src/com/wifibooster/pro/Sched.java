package com.wifibooster.pro;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.Calendar;

/** ตั้งเวลาเปิด/ปิด DNS อัตโนมัติ ใช้ได้เฉพาะโหมดตั้งค่าตรง (ไม่ต้องขอสิทธิ์ VPN ตอนทำงานเบื้องหลัง) */
public class Sched extends BroadcastReceiver {
    static final String ON = "com.wifibooster.pro.SCHED_ON", OFF = "com.wifibooster.pro.SCHED_OFF";

    static boolean enabled(Context c) { return Dns.prefs(c).getBoolean("sch_on", false); }
    static int start(Context c) { return Dns.prefs(c).getInt("sch_start", 20 * 60); }
    static int end(Context c) { return Dns.prefs(c).getInt("sch_end", 23 * 60); }

    static void save(Context c, boolean on, int start, int end) {
        Dns.prefs(c).edit().putBoolean("sch_on", on).putInt("sch_start", start).putInt("sch_end", end).apply();
        arm(c);
    }

    static boolean inWindow(Context c) {
        Calendar n = Calendar.getInstance();
        int now = n.get(Calendar.HOUR_OF_DAY) * 60 + n.get(Calendar.MINUTE), s = start(c), e = end(c);
        return s == e ? false : s < e ? (now >= s && now < e) : (now >= s || now < e);
    }

    private static long nextAt(int minutes) {
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, minutes / 60); t.set(Calendar.MINUTE, minutes % 60);
        t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
        if (t.getTimeInMillis() <= System.currentTimeMillis() + 1000) t.add(Calendar.DAY_OF_YEAR, 1);
        return t.getTimeInMillis();
    }

    private static PendingIntent pi(Context c, String action, int code) {
        return PendingIntent.getBroadcast(c, code, new Intent(c, Sched.class).setAction(action),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** ตั้งปลุกครั้งถัดไปของทั้งเปิดและปิด (ทุกครั้งที่ปลุกจะตั้งต่อวันถัดไป) */
    static void arm(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent on = pi(c, ON, 11), off = pi(c, OFF, 12);
        am.cancel(on); am.cancel(off);
        if (!enabled(c)) return;
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAt(start(c)), on);
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAt(end(c)), off);
    }

    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        try {
            if (ON.equals(a) && enabled(c) && Dns.direct(c)) Dns.applyDirect(c, Dns.last(c));
            else if (OFF.equals(a) && enabled(c) && Dns.direct(c) && Dns.directActive(c) >= 0) Dns.restoreDirect(c);
        } catch (Exception ignored) { }
        if (ON.equals(a) || OFF.equals(a) || Intent.ACTION_BOOT_COMPLETED.equals(a)) arm(c);
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) && enabled(c) && Dns.direct(c)) {
            try {
                if (inWindow(c)) { if (Dns.directActive(c) < 0) Dns.applyDirect(c, Dns.last(c)); }
            } catch (Exception ignored) { }
        }
    }
}
