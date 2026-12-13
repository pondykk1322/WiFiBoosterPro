package com.wifibooster.pro;

/** แกะ/ประกอบแพ็กเก็ต IPv4 + UDP สำหรับ DNS (Java ล้วน ทดสอบบนคอมได้) */
public final class DnsPacket {
    private DnsPacket() {}

    /** คืนตำแหน่งเริ่มของ UDP header ถ้าเป็นคำถาม DNS ที่ใช้ได้ ไม่ใช่คืน -1 */
    public static int udpOffset(byte[] p, int len) {
        if (len < 28 || (p[0] >> 4 & 15) != 4) return -1;
        int ihl = (p[0] & 15) * 4;
        if (ihl < 20 || len < ihl + 8 || p[9] != 17) return -1;
        if ((u16(p, 6) & 0x3fff) != 0) return -1;               // ไม่รองรับ fragment
        if (u16(p, ihl + 2) != 53) return -1;
        int udpLen = u16(p, ihl + 4);
        if (udpLen < 8 || ihl + udpLen > len) return -1;
        return ihl;
    }

    public static byte[] payload(byte[] p, int udp) {
        byte[] out = new byte[u16(p, udp + 4) - 8];
        System.arraycopy(p, udp + 8, out, 0, out.length);
        return out;
    }

    /** ประกอบคำตอบโดยสลับต้นทาง/ปลายทางของคำถาม */
    public static byte[] reply(byte[] request, int udp, byte[] dns, int dnsLen) {
        byte[] r = new byte[28 + dnsLen];
        r[0] = 0x45;
        put16(r, 2, r.length);
        r[8] = 64;
        r[9] = 17;
        System.arraycopy(request, 16, r, 12, 4);
        System.arraycopy(request, 12, r, 16, 4);
        put16(r, 10, checksum(r, 0, 20, 0));
        put16(r, 20, u16(request, udp + 2));
        put16(r, 22, u16(request, udp));
        put16(r, 24, 8 + dnsLen);
        System.arraycopy(dns, 0, r, 28, dnsLen);
        long pseudo = 17 + 8 + dnsLen;
        for (int i = 12; i < 20; i += 2) pseudo += u16(r, i);
        int sum = checksum(r, 20, 8 + dnsLen, pseudo);
        put16(r, 26, sum == 0 ? 0xffff : sum);
        return r;
    }

    static int checksum(byte[] b, int off, int len, long sum) {
        for (int i = 0; i < len; i += 2) sum += i + 1 < len ? u16(b, off + i) : (b[off + i] & 255) << 8;
        while (sum >> 16 != 0) sum = (sum & 0xffff) + (sum >> 16);
        return (int) (~sum & 0xffff);
    }

    static int u16(byte[] b, int i) { return (b[i] & 255) << 8 | (b[i + 1] & 255); }
    static void put16(byte[] b, int i, int v) { b[i] = (byte) (v >> 8); b[i + 1] = (byte) v; }
}
