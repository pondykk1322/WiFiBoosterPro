package com.wifibooster.pro;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.VpnService;
import android.os.ParcelFileDescriptor;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructPollfd;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * VPN ภายในเครื่อง ไม่ส่งข้อมูลไปเซิร์ฟเวอร์ VPN ใดๆ มี 2 โหมด
 *  DNS   : ดักเฉพาะคำถาม DNS แล้วส่งต่อไปยัง DNS ที่เลือก ทราฟฟิกอื่นวิ่งตามปกติ
 *  BLOCK : ดึงทราฟฟิกของแอปที่เลือกเข้ามาแล้วทิ้ง ทำให้แอปนั้นใช้เน็ตไม่ได้
 */
public class BoostVpnService extends VpnService {
    static final String STOP = "stop", DNS = "dns", BLOCK = "block";
    private static final String LOCAL = "10.111.222.1", FAKE_DNS = "10.111.222.2";

    static volatile String mode;      // null = ปิดอยู่
    static volatile String label = "";
    static volatile int queries;

    private ParcelFileDescriptor tun;
    private Worker worker;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        shutdown();
        String action = intent == null ? null : intent.getAction();
        // ระบบ (VPN แบบเปิดตลอด) เรียกบริการเองหลังรีบูต ให้เปิด DNS ตัวล่าสุด
        if (action == null || VpnService.SERVICE_INTERFACE.equals(action)) {
            intent = Dns.vpnIntent(this, Dns.last(this));
            action = DNS;
        }
        try {
            if (DNS.equals(action)) startDns(intent.getStringExtra("name"), intent.getStringArrayExtra("servers"));
            else if (BLOCK.equals(action)) startBlock(intent.getStringArrayListExtra("apps"));
            else stopSelf();
        } catch (Exception e) {
            shutdown();
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void startDns(String name, String[] servers) throws Exception {
        Builder b = new Builder().setSession("WiFi Booster DNS").setMtu(4500)
                .addAddress(LOCAL, 32).addDnsServer(FAKE_DNS).addRoute(FAKE_DNS, 32);
        b.allowFamily(OsConstants.AF_INET6);   // ไม่อย่างนั้น IPv6 จะถูกตัดทั้งหมด
        tun = b.establish();
        if (tun == null) throw new IllegalStateException("no permission");
        queries = 0;
        label = name;
        mode = DNS;
        worker = new Worker(tun, servers);
        worker.start();
    }

    private void startBlock(ArrayList<String> apps) throws Exception {
        Builder b = new Builder().setSession("WiFi Booster Block")
                .addAddress(LOCAL, 32).addRoute("0.0.0.0", 0)
                .addAddress("fd00:1:2::1", 128).addRoute("::", 0);
        int added = 0;
        for (String app : apps) {
            try { b.addAllowedApplication(app); added++; }
            catch (PackageManager.NameNotFoundException ignored) { }
        }
        // ถ้าไม่มีแอปเลย VPN จะครอบทั้งเครื่อง จึงต้องไม่เปิด
        if (added == 0) throw new IllegalStateException("no apps");
        tun = b.establish();
        if (tun == null) throw new IllegalStateException("no permission");
        label = added + " แอป";
        mode = BLOCK;
        // ไม่อ่านแพ็กเก็ตเลย = ทราฟฟิกของแอปเหล่านั้นไปไม่ถึงไหน
    }

    private class Worker extends Thread {
        private final ParcelFileDescriptor fd;
        private final String[] servers;
        volatile boolean running = true;

        Worker(ParcelFileDescriptor fd, String[] servers) { this.fd = fd; this.servers = servers; }

        @Override
        public void run() {
            ExecutorService pool = Executors.newFixedThreadPool(8);
            try {
                FileInputStream in = new FileInputStream(fd.getFileDescriptor());
                final FileOutputStream out = new FileOutputStream(fd.getFileDescriptor());
                byte[] buf = new byte[4600];
                StructPollfd poll = new StructPollfd();
                poll.fd = fd.getFileDescriptor();
                poll.events = (short) OsConstants.POLLIN;
                while (running) {
                    if (Os.poll(new StructPollfd[] { poll }, 300) <= 0) continue;
                    if (!running) break;
                    int n = in.read(buf);
                    final int udp = DnsPacket.udpOffset(buf, n);
                    if (udp < 0) continue;
                    final byte[] request = new byte[n];
                    System.arraycopy(buf, 0, request, 0, n);
                    queries++;
                    pool.execute(new Runnable() { public void run() { forward(request, udp, out); } });
                }
            } catch (Exception ignored) {
                // fd ถูกปิดตอนหยุดบริการ
            } finally {
                pool.shutdownNow();
            }
        }

        private void forward(byte[] request, int udp, FileOutputStream out) {
            byte[] query = DnsPacket.payload(request, udp);
            for (String server : servers) {            // ตัวแรกไม่ตอบให้ลองตัวสำรอง
                DatagramSocket s = null;
                try {
                    s = new DatagramSocket();
                    protect(s);
                    s.setSoTimeout(2500);
                    s.connect(InetAddress.getByName(server), 53);
                    s.send(new DatagramPacket(query, query.length));
                    DatagramPacket answer = new DatagramPacket(new byte[4096], 4096);
                    s.receive(answer);
                    byte[] reply = DnsPacket.reply(request, udp, answer.getData(), answer.getLength());
                    synchronized (out) { if (running) out.write(reply); }
                    return;
                } catch (Exception ignored) {
                } finally {
                    if (s != null) s.close();
                }
            }
        }
    }

    private void shutdown() {
        if (worker != null) {
            worker.running = false;
            try { worker.join(1000); } catch (InterruptedException ignored) { }
            worker = null;
        }
        if (tun != null) {
            try { tun.close(); } catch (Exception ignored) { }
            tun = null;
        }
        mode = null;
    }

    @Override public void onRevoke() { shutdown(); stopSelf(); }
    @Override public void onDestroy() { shutdown(); super.onDestroy(); }
}
