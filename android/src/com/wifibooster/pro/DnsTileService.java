package com.wifibooster.pro;

import android.app.PendingIntent;
import android.content.Intent;
import android.net.VpnService;
import android.os.Build;
import android.os.Handler;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import android.widget.Toast;

/** ปุ่มลัดในแผงตั้งค่าด่วน: เปิด/ปิด DNS ตัวที่เลือกล่าสุด */
public class DnsTileService extends TileService {
    private final Handler ui = new Handler();

    @Override public void onStartListening() { paint(isOn()); }

    @Override
    public void onClick() {
        final int i = Dns.last(this);
        if (Dns.direct(this)) {
            if (Dns.directActive(this) >= 0) {
                Dns.restoreDirect(this);
                paint(false);
                return;
            }
            new Thread() {
                @Override public void run() {
                    final boolean ok = Dns.reachable(i);
                    ui.post(new Runnable() {
                        public void run() {
                            if (ok) { Dns.applyDirect(DnsTileService.this, i); paint(true); }
                            else Toast.makeText(DnsTileService.this, "en".equals(Dns.prefs(DnsTileService.this).getString("lang", "")) ? "This network cannot use private DNS" : "เครือข่ายนี้ต่อ DNS ส่วนตัวไม่ได้", Toast.LENGTH_LONG).show();
                        }
                    });
                }
            }.start();
        } else if (BoostVpnService.DNS.equals(BoostVpnService.mode)) {
            startService(new Intent(this, BoostVpnService.class).setAction(BoostVpnService.STOP));
            paint(false);
        } else if (VpnService.prepare(this) == null) {
            startService(Dns.vpnIntent(this, i));
            paint(true);
        } else {
            openApp();   // ยังไม่เคยอนุญาต VPN ต้องกดในแอปก่อน
        }
    }

    @SuppressWarnings("deprecation")
    private void openApp() {
        Intent app = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 0, app, 0x04000000 /* FLAG_IMMUTABLE */));
        else startActivityAndCollapse(app);
    }

    private boolean isOn() {
        return Dns.direct(this) ? Dns.directActive(this) >= 0 : BoostVpnService.DNS.equals(BoostVpnService.mode);
    }

    private void paint(boolean on) {
        Tile t = getQsTile();
        if (t == null) return;
        t.setState(on ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        t.setLabel("DNS " + Dns.PROVIDERS[Dns.last(this)][0]);
        t.updateTile();
    }
}
