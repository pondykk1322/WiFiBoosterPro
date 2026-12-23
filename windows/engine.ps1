# WiFi Booster Pro - engine (เรียกจาก WiFiBoosterPro.exe)
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
function Emit($type, $fields) { [Console]::Out.WriteLine('@@' + $type + "`t" + (($fields | ForEach-Object { "$_" -replace "[`t`r`n]", ' ' }) -join "`t")) }
$global:DataRoot = if ($env:WB_DATA) { $env:WB_DATA } else { Join-Path $env:LOCALAPPDATA 'WiFiBoosterPro' }
$global:BackupRoot = Join-Path $global:DataRoot 'Backup'

# =====================================================================
#  ฟังก์ชันพื้นฐาน
# =====================================================================
function Log($t) { [Console]::Out.WriteLine("$t") }

# ---------- รวมผลของงานชุด ----------
$global:Res = @{ ok = 0; skip = 0; fail = 0 }
function Fail($msg) { Log "✘ $msg"; $global:Res.fail++ }
function Send-Result {
    Emit 'RESULT' @($global:Res.ok, $global:Res.skip, $global:Res.fail)
    if (($global:Res.ok + $global:Res.skip + $global:Res.fail) -gt 0) {
        Log ("สรุป: สำเร็จ {0} · ข้าม (ไม่รองรับ) {1} · ล้มเหลว {2}" -f $global:Res.ok, $global:Res.skip, $global:Res.fail)
    }
}
function Step($group, $state, $label, $detail) {
    $icon = switch ($state) { 'ok' { '✔' } 'bad' { '✘' } 'warn' { '⚠' } default { '⊘' } }
    $line = "$icon $label"
    if ($detail) { $line += " — $detail" }
    Log $line
    Emit 'STEP' @($group, $state, $label, $detail)
}
function Test-Reach($h, $ms) {
    try { return ((New-Object System.Net.NetworkInformation.Ping).Send($h, $ms).Status -eq 'Success') } catch { return $false }
}
function Wait-Ipv4($a, $sec) {
    for ($i = 0; $i -lt $sec; $i++) {
        $got = Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' }
        if ($got) { return $true }
        Start-Sleep -Seconds 1
    }
    return $false
}

# ---------- เรียกคำสั่งภายนอกแบบตรวจผลจริง ----------
function Get-Native {
    param([string]$exe, [string[]]$a)
    $ErrorActionPreference = 'Continue'
    $global:NativeExit = 0
    $o = & $exe @a 2>&1
    $global:NativeExit = $LASTEXITCODE
    return @($o | ForEach-Object { "$_" } | Where-Object { $_ -ne 'System.Management.Automation.RemoteException' })
}
function Run-Native {
    param([string]$exe, [string[]]$a)
    foreach ($l in (Get-Native $exe $a)) { $s = $l.TrimEnd(); if ($s -and $s -ne 'Ok.') { Log "   $s" } }
}
function Net-Ok {
    param([string]$exe, [string[]]$a)
    $out = Get-Native $exe $a
    if ($global:NativeExit -ne 0) {
        $msg = (@($out | Where-Object { $_.Trim() }) | Select-Object -First 2) -join ' '
        throw "$exe ไม่สำเร็จ (รหัส $($global:NativeExit)) $msg"
    }
}
function Run-Strict {
    param([string]$exe, [string[]]$a)
    foreach ($l in (Get-Native $exe $a)) { $s = $l.TrimEnd(); if ($s -and $s -ne 'Ok.') { Log "   $s" } }
    if ($global:NativeExit -ne 0) { throw "$exe ไม่สำเร็จ (รหัส $($global:NativeExit))" }
}

function Get-WifiAdapter {
    $all = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.PhysicalMediaType -like '*802.11*' -or $_.Name -match 'Wi-?Fi|Wireless|WLAN' })
    $up = $all | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1
    if ($up) { return $up }
    return ($all | Select-Object -First 1)
}

# ---------- เลือกการ์ดที่ใช้งาน: อัตโนมัติ / Wi-Fi / สาย LAN ----------
$global:LinkFile = Join-Path $global:DataRoot 'link.mode'
function Get-LinkMode {
    try { $m = ("" + (Get-Content -Path $global:LinkFile -ErrorAction Stop | Select-Object -First 1)).Trim(); if ($m -in 'auto', 'wifi', 'lan') { return $m } } catch {}
    return 'auto'
}
function Test-IsLan($a) {
    if (-not $a) { return $false }
    return ($a.PhysicalMediaType -notlike '*802.11*' -and $a.InterfaceDescription -notmatch 'Wireless|Wi-?Fi|802\.11|WLAN' -and $a.Name -notmatch 'Wi-?Fi|Wireless|WLAN')
}
function Get-LanAdapter {
    $all = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object {
        (Test-IsLan $_) -and $_.PhysicalMediaType -notlike '*Bluetooth*' -and $_.InterfaceDescription -notmatch 'Virtual|VMware|Hyper-V|VirtualBox|TAP|Bluetooth|Remote NDIS|USB.*RNDIS' })
    $up = $all | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1
    if ($up) { return $up }
    return ($all | Select-Object -First 1)
}
function Get-TargetAdapter {
    $m = Get-LinkMode
    if ($m -eq 'wifi') { return (Get-WifiAdapter) }
    if ($m -eq 'lan') { return (Get-LanAdapter) }
    $l = Get-LanAdapter
    if ($l -and $l.Status -eq 'Up') { return $l }
    $w = Get-WifiAdapter
    if ($w) { return $w }
    return $l
}
function Speed-Mbps($t) {
    if ("$t" -match '([\d.]+)\s*([GMK])bps') { $v = [double]$Matches[1]; if ($Matches[2] -eq 'G') { return $v * 1000 } elseif ($Matches[2] -eq 'K') { return $v / 1000 } else { return $v } }
    return 0
}
function Send-Link {
    $t = Get-TargetAdapter
    Emit 'LINK' @((Get-LinkMode), $(if ($t) { if (Test-IsLan $t) { 'lan' } else { 'wifi' } } else { 'none' }), $(if ($t) { $t.Name } else { '' }))
    foreach ($k in 'wifi', 'lan') {
        $x = if ($k -eq 'lan') { Get-LanAdapter } else { Get-WifiAdapter }
        if ($x) { Emit 'LADP' @($k, $x.Name, $x.InterfaceDescription, "$($x.Status)", "$($x.LinkSpeed)", "$($x.FullDuplex)") }
        else { Emit 'LADP' @($k, '', '', 'none', '', '') }
    }
}
function Check-Update($ignored) {
    $repo = 'pondykk1322/WiFiBoosterPro'
    if ($repo -notmatch '^[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}$') { Emit 'UPD' @("$env:WB_VER", '', '', 0, 'ชื่อ repo ต้องเป็นรูปแบบ owner/repo'); return }
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
    $hdr = @{ 'User-Agent' = 'WiFiBoosterPro'; 'Accept' = 'application/vnd.github+json' }
    $r = $null
    try {
        $r = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers $hdr -TimeoutSec 15 -ErrorAction Stop
    } catch {
        $m = $_.Exception.Message
        $code = 0
        try { $code = [int]$_.Exception.Response.StatusCode } catch {}
        if ($code -eq 403 -or $m -match '\(403\)') {
            $reset = ''
            try {
                $rh = $_.Exception.Response.Headers['X-RateLimit-Reset']
                if ($rh) { $when = ([datetimeoffset]::FromUnixTimeSeconds([int64]$rh)).ToLocalTime(); $reset = " (ลองใหม่ได้หลัง $($when.ToString('HH:mm')))" }
            } catch {}
            Emit 'UPD' @("$env:WB_VER", '', '', 0, "GitHub จำกัดจำนวนครั้งตรวจต่อชั่วโมงสำหรับเครื่อง/เน็ตนี้ (ยังไม่ได้ล็อกอิน){0} หรือเน็ตนี้ถูก GitHub บล็อกชั่วคราว ลองใหม่อีกสักพัก" -f $reset); return
        }
        if ($m -match '404') {
            # ยังไม่มี Release: ลองดู tag แทน แล้วค่อยบอกสาเหตุ
            try {
                $t = @(Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/tags?per_page=30" -Headers $hdr -TimeoutSec 15 -ErrorAction Stop)
                $best = $null; $bv = $null
                foreach ($x in $t) { try { $v = [version](("" + $x.name).Trim().TrimStart('v','V') -replace '[^\d.].*$',''); if ($null -eq $bv -or $v -gt $bv) { $bv = $v; $best = $x } } catch {} }
                if ($best) { $r = [pscustomobject]@{ tag_name = $best.name; html_url = "https://github.com/$repo/releases" } }
            } catch {}
            if (-not $r) {
                $ok = $false
                try { $null = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo" -Headers $hdr -TimeoutSec 15 -ErrorAction Stop; $ok = $true } catch {}
                if ($ok) { $m = 'พบ repo แล้ว แต่ยังไม่มี Release หรือ tag เวอร์ชัน (ไปที่ GitHub > Releases > Create a new release ตั้ง tag เช่น v3.9.0)' }
                else { $m = 'เข้า repo นี้ไม่ได้ (ถ้าเป็น Private จะตรวจไม่ได้ ต้องตั้งเป็น Public)' }
                Emit 'UPD' @("$env:WB_VER", '', '', 0, $m); return
            }
        } else { Emit 'UPD' @("$env:WB_VER", '', '', 0, $m); return }
    }
    $tag = ("" + $r.tag_name).Trim().TrimStart('v', 'V')
    $url = "" + $r.html_url
    if ($url -notmatch '^https://github\.com/[A-Za-z0-9_./-]{1,200}$') { $url = "https://github.com/$repo/releases" }
    $newer = 0
    try { $newer = [int]([version]($tag -replace '[^\d.].*$', '') -gt [version]("$env:WB_VER")) } catch { Emit 'UPD' @("$env:WB_VER", $tag, $url, 0, "อ่านเลขเวอร์ชัน '$tag' ไม่ได้ (ควรเป็นรูปแบบ 3.6.0)"); return }
    Emit 'UPD' @("$env:WB_VER", $tag, $url, $newer, '')
}
# ---------- วัดความเร็วเน็ต (Cloudflare) ----------
$global:WbSpeedSrc = @'
using System;
using System.IO;
using System.Net;
using System.Threading;
public static class WbSpeed
{
    public static long Bytes;
    public static volatile bool Stop;
    public static string Err = "";
    public static int Idx;
    public static int Status;
    static Thread[] ts;
    const string UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
    static void Hdr(HttpWebRequest rq, string u)
    {
        rq.UserAgent = UA;
        if (u.IndexOf("speed.cloudflare.com") >= 0) { rq.Referer = "https://speed.cloudflare.com/"; rq.Headers["Origin"] = "https://speed.cloudflare.com"; }
    }
    public static void Start(string mode, string url, int streams)
    {
        Bytes = 0; Stop = false; Err = ""; Idx = 0; Status = 0;
        ServicePointManager.DefaultConnectionLimit = 64;
        ts = new Thread[streams];
        for (int i = 0; i < streams; i++)
        {
            ts[i] = new Thread(delegate() { if (mode == "down") Down(url); else Up(url); });
            ts[i].IsBackground = true; ts[i].Start();
        }
    }
    public static void StopAll()
    {
        Stop = true;
        if (ts != null) { foreach (Thread t in ts) { try { t.Join(1500); } catch (Exception) { } } }
    }
    static void Down(string url)
    {
        byte[] b = new byte[65536];
        string[] us = url.Split('|');
        while (!Stop)
        {
            string u = us[Math.Min(Idx, us.Length - 1)];
            try
            {
                HttpWebRequest rq = (HttpWebRequest)WebRequest.Create(u);
                Hdr(rq, u); rq.Timeout = 15000; rq.ReadWriteTimeout = 15000;
                using (WebResponse rs = rq.GetResponse())
                using (Stream st = rs.GetResponseStream())
                {
                    int n;
                    while (!Stop && (n = st.Read(b, 0, b.Length)) > 0) Interlocked.Add(ref Bytes, n);
                    if (Stop) rq.Abort();
                }
            }
            catch (WebException e)
            {
                if (Stop) break;
                Err = e.Message;
                HttpWebResponse hr = e.Response as HttpWebResponse;
                if (hr != null) Status = (int)hr.StatusCode;
                // 403/429/5xx: ข้ามไปใช้เซิร์ฟเวอร์สำรองตัวถัดไป
                if (hr != null && ((int)hr.StatusCode == 403 || (int)hr.StatusCode == 429 || (int)hr.StatusCode >= 500 || (int)hr.StatusCode == 404) && Idx < us.Length - 1) Interlocked.Increment(ref Idx);
                Thread.Sleep(300);
            }
            catch (Exception e) { if (!Stop) { Err = e.Message; Thread.Sleep(300); } }
        }
    }
    static void Up(string url)
    {
        byte[] b = new byte[65536];
        new Random().NextBytes(b);
        const int total = 20 * 1024 * 1024;
        while (!Stop)
        {
            HttpWebRequest rq = null;
            try
            {
                rq = (HttpWebRequest)WebRequest.Create(url);
                Hdr(rq, url); rq.Method = "POST"; rq.ContentType = "application/octet-stream";
                rq.ContentLength = total; rq.AllowWriteStreamBuffering = false; rq.Timeout = 15000; rq.ReadWriteTimeout = 15000;
                using (Stream os = rq.GetRequestStream())
                {
                    int sent = 0;
                    while (!Stop && sent < total) { os.Write(b, 0, b.Length); sent += b.Length; Interlocked.Add(ref Bytes, b.Length); }
                }
                if (Stop) { rq.Abort(); break; }
                using (WebResponse rs = rq.GetResponse()) { }
            }
            catch (Exception e) { if (!Stop) { Err = e.Message; Thread.Sleep(300); } if (rq != null) { try { rq.Abort(); } catch (Exception) { } } }
        }
    }
}
'@
function Speed-Hist-File { Join-Path $global:DataRoot 'speed.csv' }
function Speed-Hist {
    $f = Speed-Hist-File
    if (-not (Test-Path -LiteralPath $f)) { return }
    foreach ($l in @(Get-Content -LiteralPath $f -Encoding UTF8 | Select-Object -Last 10)) { $p = $l -split ','; if ($p.Count -ge 5) { Emit 'SPDH' @($p[0], $p[1], $p[2], $p[3], $p[4]) } }
}
function Speed-Ping([string]$target) {
    try { $r = (New-Object Net.NetworkInformation.Ping).Send($target, 900); if ($r.Status -eq 'Success') { return [int]$r.RoundtripTime } } catch {}
    return -1
}
function Speed-Finish($down, $up, $ping, $jit, $loaded) {
    $bloat = if ($loaded -ge 0) { $loaded - $ping } else { -1 }
    $grade = if ($bloat -lt 0) { '-' } elseif ($bloat -lt 30) { 'A' } elseif ($bloat -lt 60) { 'B' } elseif ($bloat -lt 120) { 'C' } elseif ($bloat -lt 250) { 'D' } else { 'F' }
    Emit 'SPD' @('result', $down, $up, $ping, $jit, $loaded, $grade)
    try { Add-Content -LiteralPath (Speed-Hist-File) -Value ("{0},{1},{2},{3},{4}" -f (Get-Date).ToString('yyyy-MM-dd HH:mm'), $down, $up, $ping, $jit) -Encoding UTF8 } catch {}
    Log "✔ วัดความเร็ว: ดาวน์โหลด $down Mbps อัปโหลด $up Mbps ปิง $ping ms"
}
# =====================================================================
# Network Traffic (คล้าย NetLimiter) — อ่านทราฟฟิก TCP ต่อโปรเซสจาก TCP extended stats ของ Windows (ไม่ใช้ไดรเวอร์)
# บล็อกด้วย Windows Firewall, จำกัดอัปโหลด/ตั้งลำดับความสำคัญ (DSCP) ด้วย QoS policy ต้องใช้สิทธิ์ผู้ดูแลระบบ
# ข้อจำกัด: นับเฉพาะ TCP แบบ IPv4 / จำกัดความเร็วดาวน์โหลดต่อแอปทำไม่ได้ด้วยกลไกของ Windows
# =====================================================================
$global:NtCs = @'
using System;
using System.Threading;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WbConn { public uint Pid; public uint State; public string La; public int Lp; public string Ra; public int Rp; public long DIn; public long DOut; public long TIn; public long TOut; }
public static class WbNet
{
    public static uint LastSetRc, LastGetRc; public static int Seen, Good;
    [StructLayout(LayoutKind.Sequential)] struct Row { public uint state, la, lp, ra, rp; }
    [DllImport("iphlpapi.dll")] static extern uint GetExtendedTcpTable(IntPtr t, ref int size, bool order, int af, int cls, uint res);
    [DllImport("iphlpapi.dll")] static extern uint SetPerTcpConnectionEStats(ref Row r, int type, byte[] rw, uint v, uint sz, uint off);
    [DllImport("iphlpapi.dll")] static extern uint GetPerTcpConnectionEStats(ref Row r, int type, IntPtr rw, uint rwv, uint rws, IntPtr ros, uint rosv, uint ross, IntPtr rod, uint rodv, uint rods);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint acc, bool inh, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint flags, StringBuilder sb, ref int size);
    static Dictionary<string, long[]> prev = new Dictionary<string, long[]>();
    static HashSet<string> enabled = new HashSet<string>();
    static Dictionary<uint, string> paths = new Dictionary<uint, string>();
    public static string PathOf(uint pid)
    {
        string p;
        lock (paths) { if (paths.TryGetValue(pid, out p)) return p; }
        p = "";
        if (pid > 4)
        {
            IntPtr h = OpenProcess(0x1000, false, pid);
            if (h != IntPtr.Zero)
            {
                try { StringBuilder sb = new StringBuilder(1024); int n = sb.Capacity; if (QueryFullProcessImageName(h, 0, sb, ref n)) p = sb.ToString(); }
                finally { CloseHandle(h); }
            }
        }
        lock (paths) { paths[pid] = p; }
        return p;
    }

    [DllImport("iphlpapi.dll")] static extern uint GetExtendedUdpTable(IntPtr t, ref int size, bool order, int af, int cls, uint res);
    public static void Seed()
    {
        int size = 0; GetExtendedTcpTable(IntPtr.Zero, ref size, false, 2, 5, 0);
        if (size > 0) { IntPtr buf = Marshal.AllocHGlobal(size + 64); try { if (GetExtendedTcpTable(buf, ref size, false, 2, 5, 0) == 0) { int n = Marshal.ReadInt32(buf); for (int i = 0; i < n; i++) { IntPtr p = new IntPtr(buf.ToInt64() + 4 + i * 24); uint lp = (uint)Marshal.ReadInt32(p, 8), rp = (uint)Marshal.ReadInt32(p, 16), pid = (uint)Marshal.ReadInt32(p, 20); WbDiv.SeedPort(6, Port(lp), Port(rp), pid); } } } finally { Marshal.FreeHGlobal(buf); } }
        size = 0; GetExtendedUdpTable(IntPtr.Zero, ref size, false, 2, 1, 0);
        if (size > 0) { IntPtr buf = Marshal.AllocHGlobal(size + 64); try { if (GetExtendedUdpTable(buf, ref size, false, 2, 1, 0) == 0) { int n = Marshal.ReadInt32(buf); for (int i = 0; i < n; i++) { IntPtr p = new IntPtr(buf.ToInt64() + 4 + i * 12); uint lp = (uint)Marshal.ReadInt32(p, 4), pid = (uint)Marshal.ReadInt32(p, 8); WbDiv.SeedPort(17, Port(lp), 0, pid); } } } finally { Marshal.FreeHGlobal(buf); } }
    }
    static int Port(uint p) { return (int)(((p & 0xFF) << 8) | ((p >> 8) & 0xFF)); }
    public static List<WbConn> Poll()
    {
        List<WbConn> res = new List<WbConn>();
        int size = 0;
        GetExtendedTcpTable(IntPtr.Zero, ref size, false, 2, 5, 0);
        if (size <= 0) return res;
        IntPtr buf = Marshal.AllocHGlobal(size + 64);
        IntPtr rod = Marshal.AllocHGlobal(256); Seen = 0; Good = 0;
        HashSet<string> seen = new HashSet<string>();
        HashSet<uint> pids = new HashSet<uint>();
        try
        {
            if (GetExtendedTcpTable(buf, ref size, false, 2, 5, 0) != 0) return res;
            int n = Marshal.ReadInt32(buf);
            for (int i = 0; i < n; i++)
            {
                IntPtr p = new IntPtr(buf.ToInt64() + 4 + i * 24);
                Row r = new Row();
                r.state = (uint)Marshal.ReadInt32(p, 0); r.la = (uint)Marshal.ReadInt32(p, 4); r.lp = (uint)Marshal.ReadInt32(p, 8);
                r.ra = (uint)Marshal.ReadInt32(p, 12); r.rp = (uint)Marshal.ReadInt32(p, 16);
                uint pid = (uint)Marshal.ReadInt32(p, 20);
                pids.Add(pid);
                if (r.state == 2 || r.state == 12 || r.ra == 0) continue;
                string key = r.la + ":" + r.lp + "-" + r.ra + ":" + r.rp;
                seen.Add(key);
                if (!enabled.Contains(key)) { try { LastSetRc = SetPerTcpConnectionEStats(ref r, 1, new byte[] { 1 }, 0, 1, 0); } catch (Exception) { } enabled.Add(key); }
                Seen++; for (int z = 0; z < 32; z++) Marshal.WriteInt64(rod, z * 8, 0);
                uint rc;
                try { rc = GetPerTcpConnectionEStats(ref r, 1, IntPtr.Zero, 0, 0, IntPtr.Zero, 0, 0, rod, 0, 88); } catch (Exception) { continue; }
                if (rc != 0) { LastGetRc = rc; continue; }
                Good++;
                long dout = Marshal.ReadInt64(rod, 0), din = Marshal.ReadInt64(rod, 16);
                long[] pv;
                long ddin, ddout;
                if (prev.TryGetValue(key, out pv)) { ddin = Math.Max(0, din - pv[0]); ddout = Math.Max(0, dout - pv[1]); }
                else { ddin = din; ddout = dout; }
                prev[key] = new long[] { din, dout };
                WbConn c = new WbConn();
                c.Pid = pid; c.State = r.state;
                c.La = new System.Net.IPAddress(r.la).ToString(); c.Lp = Port(r.lp);
                c.Ra = new System.Net.IPAddress(r.ra).ToString(); c.Rp = Port(r.rp);
                c.DIn = ddin; c.DOut = ddout; c.TIn = din; c.TOut = dout;
                res.Add(c);
            }
        }
        finally { Marshal.FreeHGlobal(buf); Marshal.FreeHGlobal(rod); }
        List<string> gone = new List<string>();
        foreach (string k in prev.Keys) if (!seen.Contains(k)) gone.Add(k);
        foreach (string k in gone) { prev.Remove(k); enabled.Remove(k); }
        List<uint> gp = new List<uint>();
        lock (paths) { foreach (uint k in paths.Keys) if (!pids.Contains(k)) gp.Add(k); }
        lock (paths) { foreach (uint k in gp) paths.Remove(k); }
        return res;
    }
}
public class WbFlowInfo { public string Path; public string Proto; public int Lp; public int Rp; public string La; public string Ra; public long In; public long Out; public long PIn; public long POut; public double RIn; public double ROut; public long Last; public uint Pid; }
public class WbApp { public string Path; public long In; public long Out; public long PIn; public long POut; public double RIn; public double ROut; public HashSet<uint> Pids = new HashSet<uint>(); public int Flows; public long Last; }
class WbPkt { public byte[] Data; public int Len; public byte[] Addr; }
class WbBucket
{
    public double Rate; public double Tokens; public long Ticks; public Queue<WbPkt> Q = new Queue<WbPkt>(); public long QBytes;
}
public static class WbDiv
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool SetDllDirectory(string p);
    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi, SetLastError = true)] static extern IntPtr WinDivertOpen(string filter, int layer, short priority, ulong flags);
    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl, SetLastError = true)] static extern bool WinDivertRecv(IntPtr h, byte[] pkt, uint len, out uint recvLen, byte[] addr);
    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl, SetLastError = true)] static extern bool WinDivertSend(IntPtr h, byte[] pkt, uint len, out uint sendLen, byte[] addr);
    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl)] static extern bool WinDivertClose(IntPtr h);

    static IntPtr hFlow = IntPtr.Zero, hNet = IntPtr.Zero;
    static volatile bool run;
    static readonly object L = new object();
    static Dictionary<string, uint> flows = new Dictionary<string, uint>();      // proto|lp|rp -> pid
    static Dictionary<string, uint> portPid = new Dictionary<string, uint>();    // proto|lp -> pid
    static Dictionary<string, WbFlowInfo> conns = new Dictionary<string, WbFlowInfo>();
    static Dictionary<string, WbApp> apps = new Dictionary<string, WbApp>();
    static Dictionary<string, WbBucket> bIn = new Dictionary<string, WbBucket>(), bOut = new Dictionary<string, WbBucket>();
    static HashSet<string> blocked = new HashSet<string>();
    static Dictionary<string, double> capIn = new Dictionary<string, double>(), capOut = new Dictionary<string, double>();
    public static string Error = "";
    public static long Dropped, Passed;
    static Thread tRecv, tFlow, tRel;

    public static bool Start(string dir)
    {
        try
        {
            SetDllDirectory(dir);
            hFlow = WinDivertOpen("true", 2, 0, 5);
            if (hFlow == IntPtr.Zero || hFlow == new IntPtr(-1)) { Error = "เปิดตัวดักแพ็กเก็ตไม่ได้ (รหัส " + Marshal.GetLastWin32Error() + ")"; hFlow = IntPtr.Zero; return false; }
            hNet = WinDivertOpen("!loopback and (tcp or udp)", 0, 0, 0);
            if (hNet == IntPtr.Zero || hNet == new IntPtr(-1)) { Error = "เปิดตัวดักแพ็กเก็ตไม่ได้ (รหัส " + Marshal.GetLastWin32Error() + ")"; hNet = IntPtr.Zero; WinDivertClose(hFlow); hFlow = IntPtr.Zero; return false; }
        }
        catch (Exception ex) { Error = "โหลด WinDivert ไม่ได้: " + ex.Message; return false; }
        run = true;
        tFlow = new Thread(FlowLoop); tFlow.IsBackground = true; tFlow.Start();
        tRecv = new Thread(NetLoop); tRecv.IsBackground = true; tRecv.Priority = ThreadPriority.AboveNormal; tRecv.Start();
        tRel = new Thread(RelLoop); tRel.IsBackground = true; tRel.Start();
        return true;
    }
    public static void Stop()
    {
        run = false;
        if (hNet != IntPtr.Zero) { WinDivertClose(hNet); hNet = IntPtr.Zero; }
        if (hFlow != IntPtr.Zero) { WinDivertClose(hFlow); hFlow = IntPtr.Zero; }
        lock (L) { foreach (WbBucket b in bIn.Values) Flush(b); foreach (WbBucket b in bOut.Values) Flush(b); }
    }
    static void Flush(WbBucket b) { }

    static void FlowLoop()
    {
        byte[] addr = new byte[80]; uint n;
        while (run)
        {
            if (!WinDivertRecv(hFlow, null, 0, out n, addr)) { if (!run) break; Thread.Sleep(50); continue; }
            int ev = addr[1];
            uint pid = BitConverter.ToUInt32(addr, 32);
            int lp = BitConverter.ToUInt16(addr, 16 + 16 + 4 + 32);
            int rp = BitConverter.ToUInt16(addr, 16 + 16 + 4 + 32 + 2);
            int proto = addr[16 + 16 + 4 + 32 + 4];
            string k = proto + "|" + lp + "|" + rp, kp = proto + "|" + lp;
            lock (L)
            {
                if (ev == 1) { flows[k] = pid; portPid[kp] = pid; }
                else if (ev == 2) { flows.Remove(k); if (portPid.ContainsKey(kp) && portPid[kp] == pid) portPid.Remove(kp); }
            }
        }
    }
    public static void SeedPort(int proto, int lp, int rp, uint pid)
    {
        lock (L) { if (rp > 0) flows[proto + "|" + lp + "|" + rp] = pid; else portPid[proto + "|" + lp] = pid; }
    }
    static string Ip(byte[] p, int off, bool v6)
    {
        if (!v6) return p[off] + "." + p[off + 1] + "." + p[off + 2] + "." + p[off + 3];
        byte[] b = new byte[16]; Array.Copy(p, off, b, 0, 16); return new System.Net.IPAddress(b).ToString();
    }
    static void NetLoop()
    {
        byte[] buf = new byte[65600]; byte[] addr = new byte[80]; uint n, sent;
        while (run)
        {
            if (!WinDivertRecv(hNet, buf, (uint)buf.Length, out n, addr)) { if (!run) break; Thread.Sleep(5); continue; }
            bool pass = true; WbPkt held = null;
            try
            {
                bool outb = (addr[2] & 0x02) != 0, v6 = (addr[2] & 0x10) != 0;
                int ver = buf[0] >> 4; int ipLen, proto, srcOff, dstOff;
                if (ver == 4) { ipLen = (buf[0] & 15) * 4; proto = buf[9]; srcOff = 12; dstOff = 16; v6 = false; }
                else if (ver == 6) { ipLen = 40; proto = buf[6]; srcOff = 8; dstOff = 24; v6 = true; }
                else goto send;
                if ((proto == 6 || proto == 17) && n >= ipLen + 4)
                {
                    int sp = (buf[ipLen] << 8) | buf[ipLen + 1], dp = (buf[ipLen + 2] << 8) | buf[ipLen + 3];
                    int lp = outb ? sp : dp, rp = outb ? dp : sp;
                    string k = proto + "|" + lp + "|" + rp, kp = proto + "|" + lp;
                    string path = null; uint pid = 0;
                    lock (L)
                    {
                        if (flows.TryGetValue(k, out pid) || portPid.TryGetValue(kp, out pid))
                        {
                            path = WbNet.PathOf(pid);
                            if (string.IsNullOrEmpty(path)) path = pid == 4 ? "system" : "pid:" + pid;
                            string pk = path.ToLowerInvariant();
                            WbApp a; if (!apps.TryGetValue(pk, out a)) { a = new WbApp(); a.Path = path; apps[pk] = a; }
                            a.Pids.Add(pid); a.Last = Environment.TickCount;
                            if (outb) a.Out += n; else a.In += n;
                            string ck = k + "|" + pk; WbFlowInfo c;
                            if (!conns.TryGetValue(ck, out c)) { c = new WbFlowInfo(); c.Path = path; c.Pid = pid; c.Proto = proto == 6 ? "TCP" : "UDP"; c.Lp = lp; c.Rp = rp; c.La = Ip(buf, outb ? srcOff : dstOff, v6); c.Ra = Ip(buf, outb ? dstOff : srcOff, v6); conns[ck] = c; }
                            c.Last = Environment.TickCount; if (outb) c.Out += n; else c.In += n;
                            if (blocked.Contains(pk)) { pass = false; Dropped++; }
                            else
                            {
                                WbBucket b = null; Dictionary<string, WbBucket> d = outb ? bOut : bIn; Dictionary<string, double> cp = outb ? capOut : capIn; double rate;
                                if (cp.TryGetValue(pk, out rate) && rate > 0)
                                {
                                    if (!d.TryGetValue(pk, out b)) { b = new WbBucket(); b.Tokens = rate * 0.1; b.Ticks = System.Diagnostics.Stopwatch.GetTimestamp(); d[pk] = b; }
                                    b.Rate = rate; Refill(b);
                                    if (b.Q.Count == 0 && b.Tokens >= n) b.Tokens -= n;
                                    else if (b.QBytes + n <= Math.Max(rate * 0.6, 131072)) { held = new WbPkt(); held.Data = new byte[n]; Buffer.BlockCopy(buf, 0, held.Data, 0, (int)n); held.Len = (int)n; held.Addr = (byte[])addr.Clone(); b.Q.Enqueue(held); b.QBytes += n; pass = false; }
                                    else { pass = false; Dropped++; }
                                }
                            }
                        }
                    }
                }
            }
            catch (Exception) { pass = true; }
        send:
            if (pass) { Passed++; WinDivertSend(hNet, buf, n, out sent, addr); }
        }
    }
    static void Refill(WbBucket b)
    {
        long now = System.Diagnostics.Stopwatch.GetTimestamp(); double dt = (now - b.Ticks) / (double)System.Diagnostics.Stopwatch.Frequency; b.Ticks = now;
        b.Tokens = Math.Min(b.Tokens + dt * b.Rate, Math.Max(b.Rate * 0.25, 65536));
    }
    static void RelLoop()
    {
        uint sent;
        while (run)
        {
            Thread.Sleep(3);
            List<WbPkt> go = new List<WbPkt>();
            lock (L)
            {
                foreach (Dictionary<string, WbBucket> d in new Dictionary<string, WbBucket>[] { bIn, bOut })
                    foreach (WbBucket b in d.Values)
                    {
                        if (b.Q.Count == 0) continue;
                        Refill(b);
                        while (b.Q.Count > 0 && b.Tokens >= b.Q.Peek().Len) { WbPkt p = b.Q.Dequeue(); b.Tokens -= p.Len; b.QBytes -= p.Len; go.Add(p); }
                    }
            }
            foreach (WbPkt p in go) WinDivertSend(hNet, p.Data, (uint)p.Len, out sent, p.Addr);
        }
    }
    /* ตั้งค่าจากฝั่ง PowerShell: path(ตัวเล็ก)|dlBytesPerSec|ulBytesPerSec|block(0/1) */
    public static void SetRules(string[] lines)
    {
        lock (L)
        {
            blocked.Clear(); capIn.Clear(); capOut.Clear();
            foreach (string s in lines)
            {
                string[] f = s.Split('|'); if (f.Length < 4) continue;
                double dl, ul; double.TryParse(f[1], out dl); double.TryParse(f[2], out ul);
                if (f[3] == "1") blocked.Add(f[0]);
                if (dl > 0) capIn[f[0]] = dl; if (ul > 0) capOut[f[0]] = ul;
            }
            List<string> rm = new List<string>();
            foreach (string k in bIn.Keys) if (!capIn.ContainsKey(k)) rm.Add(k); foreach (string k in rm) bIn.Remove(k);
            rm.Clear(); foreach (string k in bOut.Keys) if (!capOut.ContainsKey(k)) rm.Add(k); foreach (string k in rm) bOut.Remove(k);
        }
    }
    /* เรียกทุกวินาที: คืนรายการแอป "path|pids|rateIn|rateOut|flows|totIn|totOut" */
    public static List<string> Tick(double dt)
    {
        List<string> res = new List<string>(); int now = Environment.TickCount;
        lock (L)
        {
            List<string> dead = new List<string>();
            foreach (KeyValuePair<string, WbApp> kv in apps)
            {
                WbApp a = kv.Value; a.RIn = (a.In - a.PIn) / dt; a.ROut = (a.Out - a.POut) / dt; a.PIn = a.In; a.POut = a.Out;
                if (now - a.Last > 15000 && a.RIn < 1 && a.ROut < 1) { dead.Add(kv.Key); continue; }
                res.Add(a.Path + "|" + string.Join(",", new List<uint>(a.Pids).ConvertAll(x => x.ToString()).ToArray()) + "|" + (long)a.RIn + "|" + (long)a.ROut + "|" + a.Flows + "|" + a.In + "|" + a.Out);
            }
            foreach (string k in dead) apps.Remove(k);
            Dictionary<string, int> fc = new Dictionary<string, int>();
            List<string> dc = new List<string>();
            foreach (KeyValuePair<string, WbFlowInfo> kv in conns)
            {
                WbFlowInfo c = kv.Value; c.RIn = (c.In - c.PIn) / dt; c.ROut = (c.Out - c.POut) / dt; c.PIn = c.In; c.POut = c.Out;
                if (now - c.Last > 12000) { dc.Add(kv.Key); continue; }
                string pk = c.Path.ToLowerInvariant(); int x; fc.TryGetValue(pk, out x); fc[pk] = x + 1;
            }
            foreach (string k in dc) conns.Remove(k);
            for (int i = 0; i < res.Count; i++) { string[] f = res[i].Split('|'); int x; fc.TryGetValue(f[0].ToLowerInvariant(), out x); f[4] = x.ToString(); res[i] = string.Join("|", f); }
        }
        return res;
    }
    public static List<WbFlowInfo> Conns(string path)
    {
        List<WbFlowInfo> r = new List<WbFlowInfo>(); string pk = path.ToLowerInvariant();
        lock (L) { foreach (WbFlowInfo c in conns.Values) if (c.Path.ToLowerInvariant() == pk) r.Add(c); }
        return r;
    }
}
'@

function Nt-IsProtected([string]$path, [string]$name) {
    $n = ("" + $name).ToLower() -replace '\.exe$', ''
    if ($n -in 'system','registry','smss','csrss','wininit','winlogon','services','lsass','lsaiso','svchost','dwm','fontdrvhost','explorer','sihost','ctfmon','taskhostw','runtimebroker','searchhost','startmenuexperiencehost','shellexperiencehost','textinputhost','securityhealthservice','securityhealthsystray','msmpeng','nissrv','mpdefendercoreservice','wudfhost','spoolsv','audiodg','lsm','conhost','wmiprvse','dllhost','sppsvc','wlanext','memory compression','wifiboosterpro-setup','wifiboosterpro','msedgewebview2') { return $true }
    if (-not $path) { return $true }
    $win = ("" + $env:SystemRoot).TrimEnd('\') + '\'
    if ($path.StartsWith($win, [StringComparison]::OrdinalIgnoreCase)) { return $true }
    if ($path -like '*\Windows Defender\*' -or $path -like '*\WindowsApps\MicrosoftWindows*') { return $true }
    if ($env:WB_HOME -and $path.StartsWith(($env:WB_HOME.TrimEnd('\') + '\'), [StringComparison]::OrdinalIgnoreCase)) { return $true }
    return $false
}
function Nt-Kill([string]$path) {
    if (-not $path) { Emit 'NTK' @('', 0, 'ไม่พบตำแหน่งโปรแกรม'); return }
    if (Nt-IsProtected $path ([IO.Path]::GetFileName($path))) { Emit 'NTK' @($path, 0, 'โปรแกรมนี้ห้ามปิด (เป็นของระบบหรือสำคัญต่อเครื่อง)'); return }
    $c = 0
    foreach ($p in [Diagnostics.Process]::GetProcesses()) {
        try { if ($p.Id -ne $PID -and $p.MainModule.FileName -ieq $path) { $p.Kill(); $c++ } } catch {}
    }
    if ($c -gt 0) { Emit 'NTK' @($path, $c, ('ปิดโปรแกรมแล้ว ' + $c + ' โปรเซส')) } else { Emit 'NTK' @($path, 0, 'ไม่พบโปรแกรมนี้กำลังทำงาน หรือปิดไม่ได้') }
}
function Nt-RulesFile { Join-Path $global:DataRoot 'traffic-rules.json' }
function Nt-UsageFile { Join-Path $global:DataRoot 'traffic-usage.json' }
function Nt-Hash([string]$s) {
    $sha = [Security.Cryptography.SHA1]::Create()
    $b = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($s))
    return (($b | ForEach-Object { $_.ToString('x2') }) -join '').Substring(0, 10)
}
function Nt-Load {
    try { $t = Get-Content -LiteralPath (Nt-RulesFile) -Raw -Encoding UTF8 -ErrorAction Stop; if (-not $t.Trim()) { return @() }; $a = $t | ConvertFrom-Json; if ($null -eq $a) { return @() }; return @($a) } catch { return @() }
}
function Nt-Save($rules) {
    New-Item -ItemType Directory -Force -Path $global:DataRoot | Out-Null
    $json = ConvertTo-Json -InputObject @($rules) -Depth 4
    [IO.File]::WriteAllText((Nt-RulesFile), $json, (New-Object Text.UTF8Encoding($false)))
}
function Nt-LoadUsage {
    $u = @{}
    try {
        $o = (Get-Content -LiteralPath (Nt-UsageFile) -Raw -Encoding UTF8 -ErrorAction Stop) | ConvertFrom-Json
        foreach ($p in $o.PSObject.Properties) { $u[$p.Name] = @{ used = [long]$p.Value.used; period = "" + $p.Value.period; notified = [bool]$p.Value.notified; blocked = [bool]$p.Value.blocked } }
    } catch {}
    return $u
}
function Nt-SaveUsage($u) {
    try { New-Item -ItemType Directory -Force -Path $global:DataRoot | Out-Null; [IO.File]::WriteAllText((Nt-UsageFile), (ConvertTo-Json -InputObject $u -Depth 3), (New-Object Text.UTF8Encoding($false))) } catch {}
}
function Nt-Clean($o) {
    $kind = if ("" + $o.kind -eq 'net') { 'net' } else { 'app' }
    $r = [ordered]@{ kind = $kind; id = ''; name = ''; path = ''; ulOn = $false; ulKB = 0; dlOn = $false; dlKB = 0; prio = 'normal'; block = $false; qOn = $false; qMB = 0; qAct = 'notify'; qPeriod = 'none'; ip = ''; port = 0; proto = 'any'; act = 'block' }
    if ($kind -eq 'app') {
        $p = "" + $o.path
        if ($p -notmatch '^[A-Za-z]:\\[^<>"|?*\r\n]{1,240}\.exe$' -or -not (Test-Path -LiteralPath $p -PathType Leaf)) { Log '✘ ไม่พบไฟล์โปรแกรมที่ระบุ'; return $null }
        if (Nt-IsProtected $p ([IO.Path]::GetFileName($p))) { Log '✘ โปรแกรมนี้เป็นของระบบหรือสำคัญต่อเครื่อง ห้ามปรับ (ป้องกันไม่ให้เครื่องใช้งานไม่ได้)'; return $null }
        $r.path = $p; $r.name = [IO.Path]::GetFileName($p); $r.id = 'a-' + (Nt-Hash $p.ToLower())
    } else {
        $ip = ("" + $o.ip).Trim(); $port = 0
        try { $port = [int]$o.port } catch {}
        if ($ip -and $ip -notmatch '^(\d{1,3}\.){3}\d{1,3}(/\d{1,2})?$') { Log '✘ รูปแบบ IP ไม่ถูกต้อง (เช่น 1.2.3.4 หรือ 10.0.0.0/8)'; return $null }
        if ($ip) { foreach ($oc in ($ip -split '[./]')[0..3]) { if ([int]$oc -gt 255) { Log '✘ รูปแบบ IP ไม่ถูกต้อง'; return $null } } }
        if ($port -lt 0 -or $port -gt 65535) { Log '✘ พอร์ตต้องอยู่ระหว่าง 1-65535'; return $null }
        if (-not $ip -and $port -eq 0) { Log '✘ ต้องระบุ IP หรือพอร์ตอย่างน้อยหนึ่งอย่าง'; return $null }
        $proto = ("" + $o.proto).ToLower(); if ($proto -notin 'tcp', 'udp', 'any') { $proto = 'any' }
        if ($port -gt 0 -and $proto -eq 'any') { $proto = 'tcp' }
        $nm = ("" + $o.name).Trim(); if ($nm -notmatch '^[\w .\-]{1,40}$') { $nm = if ($ip) { $ip } else { 'พอร์ต ' + $port } ; if ($port -gt 0 -and $ip) { $nm += ':' + $port } }
        $r.ip = $ip; $r.port = $port; $r.proto = $proto; $r.name = $nm
        $r.act = if ("" + $o.act -eq 'limit') { 'limit' } else { 'block' }
        $r.id = 'n-' + (Nt-Hash ("$ip|$port|$proto"))
    }
    $r.ulOn = [bool]$o.ulOn
    $kb = 0; try { $kb = [int]$o.ulKB } catch {}
    $r.ulKB = [Math]::Max(0, [Math]::Min(1048576, $kb))
    if ($r.ulOn -and $r.ulKB -lt 1) { $r.ulOn = $false }
    $r.dlOn = [bool]$o.dlOn
    $dk = 0; try { $dk = [int]$o.dlKB } catch {}
    $r.dlKB = [Math]::Max(0, [Math]::Min(1048576, $dk)); if ($r.dlOn -and $r.dlKB -lt 1) { $r.dlOn = $false }
    $pr = ("" + $o.prio).ToLower(); if ($pr -eq 'critical') { $pr = 'high' }; $r.prio = if ($pr -in 'low', 'normal', 'high') { $pr } else { 'normal' }
    $r.block = [bool]$o.block
    if ($kind -eq 'app') {
        $r.qOn = [bool]$o.qOn
        $mb = 0L; try { $mb = [long]$o.qMB } catch {}
        $r.qMB = [Math]::Max(0, [Math]::Min(10485760, $mb)); if ($r.qOn -and $r.qMB -lt 1) { $r.qOn = $false }
        $r.qAct = if ("" + $o.qAct -eq 'block') { 'block' } else { 'notify' }
        $pd = ("" + $o.qPeriod).ToLower(); $r.qPeriod = if ($pd -in 'day', 'month') { $pd } else { 'none' }
    }
    return $r
}
function Nt-Remove($id) {
    if ($id -notmatch '^[an]-[0-9a-f]{10}$') { return }
    Remove-NetQosPolicy -Name ('WBP-NT-' + $id) -Confirm:$false -ErrorAction SilentlyContinue
    Remove-NetFirewallRule -Name ('WBP-NT-' + $id + '-out') -ErrorAction SilentlyContinue
    Remove-NetFirewallRule -Name ('WBP-NT-' + $id + '-in') -ErrorAction SilentlyContinue
}
function Nt-Apply($r, [bool]$quotaBlocked) {
    $id = "" + $r.id
    Nt-Remove $id
    $isNet = ("" + $r.kind) -eq 'net'
    $doBlock = if ($isNet) { ("" + $r.act) -eq 'block' } else { ([bool]$r.block) -or $quotaBlocked }
    $errs = $false
    if ($doBlock) {
        try {
            $fw = @{ Name = ('WBP-NT-' + $id + '-out'); DisplayName = ('WiFi Booster Pro: บล็อก ' + $r.name); Group = 'WiFiBoosterPro-Traffic'; Direction = 'Outbound'; Action = 'Block'; Enabled = 'True'; Profile = 'Any' }
            if ($isNet) {
                if ($r.ip) { $fw.RemoteAddress = $r.ip }
                if ([int]$r.port -gt 0) { $fw.RemotePort = [int]$r.port }
                if ($r.proto -ne 'any') { $fw.Protocol = ("" + $r.proto).ToUpper() }
            } else { $fw.Program = $r.path }
            New-NetFirewallRule @fw | Out-Null
            if (-not $isNet) {
                $fi = @{ Name = ('WBP-NT-' + $id + '-in'); DisplayName = ('WiFi Booster Pro: บล็อกขาเข้า ' + $r.name); Group = 'WiFiBoosterPro-Traffic'; Direction = 'Inbound'; Action = 'Block'; Enabled = 'True'; Profile = 'Any'; Program = $r.path }
                New-NetFirewallRule @fi | Out-Null
            }
        } catch { Log ('✘ สร้างกฎบล็อกไม่สำเร็จ: ' + $_.Exception.Message); $errs = $true }
        return (-not $errs)
    }
    $divOk = $env:WB_HOME -and (Test-Path -LiteralPath (Join-Path $env:WB_HOME 'WinDivert.dll'))
    $limit = [bool]$r.ulOn -and ([int]$r.ulKB -gt 0) -and -not $divOk
    $capKB = if ($limit) { [int]$r.ulKB } elseif (($r.prio -eq 'low') -and -not $isNet -and -not $divOk) { 2048 } else { 0 }
    $dscp = switch ("" + $r.prio) { 'low' { 8 } 'high' { 46 } default { -1 } }
    $limit = $capKB -gt 0
    if ($limit -or $dscp -ge 0) {
        try {
            $q = @{ Name = ('WBP-NT-' + $id); NetworkProfile = 'All' }
            if ($isNet) {
                if ($r.ip) { $q.IPDstPrefixMatchCondition = $(if ($r.ip -match '/') { $r.ip } else { $r.ip + '/32' }) }
                if ([int]$r.port -gt 0) { $q.IPDstPortMatchCondition = [int]$r.port }
                $q.IPProtocolMatchCondition = $(switch ("" + $r.proto) { 'tcp' { 'TCP' } 'udp' { 'UDP' } default { 'Both' } })
            } else { $q.AppPathNameMatchCondition = $r.path }
            if ($limit) { $q.ThrottleRateActionBitsPerSecond = [uint64]($capKB * 8192) }
            if ($dscp -ge 0) { $q.DSCPAction = $dscp }
            New-NetQosPolicy @q | Out-Null
        } catch { Log ('✘ สร้างนโยบาย QoS ไม่สำเร็จ: ' + $_.Exception.Message); $errs = $true }
    }
    return (-not $errs)
}
function Nt-List {
    $rules = Nt-Load; $u = Nt-LoadUsage; $out = @()
    foreach ($r in $rules) {
        $x = [ordered]@{}
        foreach ($p in $r.PSObject.Properties) { $x[$p.Name] = $p.Value }
        $us = $u["" + $r.id]
        $x.used = if ($us) { [long]$us.used } else { 0 }
        $x.qBlocked = if ($us) { [bool]$us.blocked } else { $false }
        $out += , $x
    }
    Emit 'NTR' @((ConvertTo-Json -InputObject @($out) -Compress -Depth 4))
}
function Nt-RuleSet([string]$json) {
    try { $o = $json | ConvertFrom-Json } catch { Log '✘ อ่านข้อมูลกฎไม่ได้'; return }
    $r = Nt-Clean $o
    if (-not $r) { Nt-List; return }
    $rules = @(Nt-Load | Where-Object { "" + $_.id -ne $r.id })
    $u = Nt-LoadUsage; $qb = $false; if ($u[$r.id]) { $qb = [bool]$u[$r.id].blocked }
    if (-not $r.qOn -and $qb) { $qb = $false; $u[$r.id].blocked = $false; Nt-SaveUsage $u }
    $isDefault = (-not $r.ulOn) -and (-not $r.dlOn) -and ($r.prio -eq 'normal') -and (-not $r.block) -and (-not $r.qOn) -and ($r.kind -eq 'app')
    if ($isDefault) { Nt-Remove $r.id; Log ('✔ ล้างกฎของ ' + $r.name) }
    else {
        $rules += [pscustomobject]$r
        if (Nt-Apply $r $qb) { Log ('✔ บันทึกและใช้กฎของ ' + $r.name + ' แล้ว') }
    }
    Nt-Save $rules
    Nt-List
}
function Nt-RuleDel([string]$id) {
    if ($id -notmatch '^[an]-[0-9a-f]{10}$') { return }
    Nt-Remove $id
    Nt-Save @(Nt-Load | Where-Object { "" + $_.id -ne $id })
    $u = Nt-LoadUsage; if ($u.ContainsKey($id)) { $u.Remove($id); Nt-SaveUsage $u }
    Log '✔ ลบกฎแล้ว'
    Nt-List
}
function Nt-QuotaReset([string]$id) {
    if ($id -notmatch '^[an]-[0-9a-f]{10}$') { return }
    $u = Nt-LoadUsage
    $u[$id] = @{ used = 0; period = ''; notified = $false; blocked = $false }
    Nt-SaveUsage $u
    try { Add-Content -LiteralPath (Join-Path $global:DataRoot 'traffic-reset.txt') -Value $id -Encoding ASCII } catch {}
    $r = Nt-Load | Where-Object { "" + $_.id -eq $id } | Select-Object -First 1
    if ($r) { [void](Nt-Apply $r $false) }
    Log '✔ รีเซ็ตโควตาแล้ว'
    Nt-List
}
function Nt-RulesClear {
    try { Get-NetQosPolicy -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'WBP-NT-*' } | ForEach-Object { Remove-NetQosPolicy -Name $_.Name -Confirm:$false -ErrorAction SilentlyContinue } } catch {}
    try { Remove-NetFirewallRule -Group 'WiFiBoosterPro-Traffic' -ErrorAction SilentlyContinue } catch {}
    foreach ($f in (Nt-RulesFile), (Nt-UsageFile)) { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
    Log '✔ ลบกฎทราฟฟิกทั้งหมดของโปรแกรมนี้แล้ว'
    Nt-List
}
function Nt-Select([string]$path) {
    $f = Join-Path $global:DataRoot 'traffic-sel.txt'
    New-Item -ItemType Directory -Force -Path $global:DataRoot | Out-Null
    if ($path -and $path -match '^[A-Za-z]:\\[^<>"|?*\r\n]{1,240}$') { [IO.File]::WriteAllText($f, $path, (New-Object Text.UTF8Encoding($false))) }
    else { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
}
function Nt-Icon([string]$path) {
    try {
        Add-Type -AssemblyName System.Drawing
        $ic = [Drawing.Icon]::ExtractAssociatedIcon($path)
        if (-not $ic) { return '' }
        $src = $ic.ToBitmap()
        $bm = New-Object Drawing.Bitmap($src, (New-Object Drawing.Size(24, 24)))
        $ms = New-Object IO.MemoryStream
        $bm.Save($ms, [Drawing.Imaging.ImageFormat]::Png)
        $src.Dispose(); $bm.Dispose(); $ic.Dispose()
        return [Convert]::ToBase64String($ms.ToArray())
    } catch { return '' }
}
function Nt-Desc([string]$path) {
    try {
        $v = [Diagnostics.FileVersionInfo]::GetVersionInfo($path)
        $d = ("" + $v.FileDescription).Trim(); if (-not $d) { $d = ("" + $v.ProductName).Trim() }
        $d = ($d -replace '[\x00-\x1f\t]+', ' ').Trim(); if ($d.Length -gt 60) { $d = $d.Substring(0, 60) }
        return $d
    } catch { return '' }
}
function Run-Traffic {
    try { Add-Type -TypeDefinition $global:NtCs -ErrorAction Stop } catch { if (-not ([System.Management.Automation.PSTypeName]'WbNet').Type) { Emit 'NTERR' @('เริ่มตัวอ่านทราฟฟิกไม่ได้: ' + $_.Exception.Message); return } }
    $div = $false
    if ($env:WB_HOME -and (Test-Path -LiteralPath (Join-Path $env:WB_HOME 'WinDivert.dll')) -and (Test-Path -LiteralPath (Join-Path $env:WB_HOME 'WinDivert64.sys'))) {
        $div = [WbDiv]::Start($env:WB_HOME)
        if (-not $div) { Emit 'NTERR' @([WbDiv]::Error) }
    }
    Emit 'NTMODE' @($(if ($div) { 'div' } else { 'estats' }))
    if ($div) { Log '🛰 โหมดเต็ม: ดักแพ็กเก็ตด้วย WinDivert (TCP/UDP/IPv6 จำกัดได้ทั้งดาวน์โหลดและอัปโหลด)' } else { Log '🛰 โหมดพื้นฐาน: อ่านได้เฉพาะ TCP แบบ IPv4 (ไม่มี WinDivert)' }
    $peak = @(2500000.0, 2500000.0); $lastRate = @{}; $lastApps = @{}
    $icons = @{}; $cum = @{}; $rules = @(Nt-Load); $rulesTime = [datetime]::MinValue; $usage = Nt-LoadUsage; $dirty = $false; $tick = 0
    $selFile = Join-Path $global:DataRoot 'traffic-sel.txt'; $resetFile = Join-Path $global:DataRoot 'traffic-reset.txt'
    $procCache = @{}; $last = [Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        $dt = [Math]::Max(0.2, $last.Elapsed.TotalSeconds); $last.Restart()
        $tick++
        try {
            if (($tick % 4) -eq 1) { $rules = @(Nt-Load) }
            if (Test-Path -LiteralPath $resetFile) {
                foreach ($rid in (Get-Content -LiteralPath $resetFile -ErrorAction SilentlyContinue)) { if ($rid -match '^[an]-[0-9a-f]{10}$') { $usage[$rid] = @{ used = 0; period = ''; notified = $false; blocked = $false }; $dirty = $true } }
                Remove-Item -LiteralPath $resetFile -Force -ErrorAction SilentlyContinue
            }
            $sel = ''; if (Test-Path -LiteralPath $selFile) { try { $sel = (Get-Content -LiteralPath $selFile -Raw -Encoding UTF8).Trim() } catch {} }
            $conns = @()
            if (-not $div) { $conns = [WbNet]::Poll() }
            if ((-not $div) -and ([WbNet]::Seen -gt 0) -and ([WbNet]::Good -eq 0)) {
                $why = switch ([WbNet]::LastSetRc) { 5 { 'ไม่มีสิทธิ์ผู้ดูแลระบบ (ปิดโปรแกรมแล้วเปิดด้วย Run as administrator)' } 0 { 'Windows ไม่ให้อ่านสถิติรายการเชื่อมต่อ (รหัส ' + [WbNet]::LastGetRc + ')' } default { 'เปิดการนับทราฟฟิกไม่ได้ (รหัส ' + [WbNet]::LastSetRc + ')' } }
                Emit 'NTERR' @('อ่านทราฟฟิกไม่ได้: ' + $why)
            }
            if (($tick % 3) -eq 1) {
                $procCache = @{}
                foreach ($pr in [Diagnostics.Process]::GetProcesses()) {
                    try {
                        $ppid = [uint32]$pr.Id; $pp = [WbNet]::PathOf($ppid)
                        if (-not $pp) { continue }
                        $app = 0; try { if ($pr.MainWindowHandle -ne [IntPtr]::Zero) { $app = 1 } } catch {}
                        $k = $pp.ToLower(); $e = $procCache[$k]
                        if (-not $e) { $e = @{ path = $pp; name = [IO.Path]::GetFileName($pp); pids = New-Object 'System.Collections.Generic.HashSet[uint32]'; app = 0 }; $procCache[$k] = $e }
                        [void]$e.pids.Add($ppid); if ($app) { $e.app = 1 }
                    } catch {} finally { $pr.Dispose() }
                }
            }
            $agg = @{}; $totDl = 0.0; $totUl = 0.0
            foreach ($c in $conns) {
                $p = [WbNet]::PathOf($c.Pid)
                $key = if ($p) { $p.ToLower() } else { 'pid:' + $c.Pid }
                $a = $agg[$key]
                if (-not $a) { $nm = if ($p) { [IO.Path]::GetFileName($p) } elseif ($c.Pid -eq 4) { 'System' } else { 'PID ' + $c.Pid }; $a = @{ path = $p; name = $nm; pids = New-Object 'System.Collections.Generic.HashSet[uint32]'; din = 0L; dout = 0L; n = 0 }; $agg[$key] = $a }
                [void]$a.pids.Add($c.Pid); $a.din += $c.DIn; $a.dout += $c.DOut; $a.n++
                $totDl += $c.DIn; $totUl += $c.DOut
            }
            if ($div) {
                if (($tick % 5) -eq 1) { [WbNet]::Seed() }
                $high = $false
                foreach ($r in $rules) { if (("" + $r.kind) -eq 'app' -and ("" + $r.prio) -eq 'high' -and $lastRate.ContainsKey(("" + $r.path).ToLower())) { $lr = $lastRate[("" + $r.path).ToLower()]; if (($lr[0] + $lr[1]) -gt 30000) { $high = $true } } }
                $rl = New-Object 'System.Collections.Generic.List[string]'; $ruled = @{}
                foreach ($r in $rules) {
                    if (("" + $r.kind) -ne 'app') { continue }
                    $k = ("" + $r.path).ToLower(); $ruled[$k] = $true
                    $id = "" + $r.id; $qb = $usage.ContainsKey($id) -and $usage[$id].blocked
                    $dl = 0.0; $ul = 0.0
                    if ($r.dlOn -and [int]$r.dlKB -gt 0) { $dl = [double]$r.dlKB * 1024 }
                    if ($r.ulOn -and [int]$r.ulKB -gt 0) { $ul = [double]$r.ulKB * 1024 }
                    if ($r.prio -eq 'low') { $f = if ($high) { 0.10 } else { 0.30 }; if ($dl -le 0) { $dl = [Math]::Max(262144.0, $peak[0] * $f) }; if ($ul -le 0) { $ul = [Math]::Max(262144.0, $peak[1] * $f) } }
                    elseif ($high -and $r.prio -ne 'high') { if ($dl -le 0) { $dl = $peak[0] * 0.7 }; if ($ul -le 0) { $ul = $peak[1] * 0.7 } }
                    $rl.Add($k + '|' + [long]$dl + '|' + [long]$ul + '|' + $(if ($r.block -or $qb) { 1 } else { 0 }))
                }
                if ($high) { foreach ($k in $lastApps.Keys) { if (-not $ruled.ContainsKey($k) -and -not $lastApps[$k]) { $rl.Add($k + '|' + [long]($peak[0] * 0.7) + '|' + [long]($peak[1] * 0.7) + '|0') } } }
                [WbDiv]::SetRules($rl.ToArray())
                foreach ($ln in [WbDiv]::Tick($dt)) {
                    $f = $ln.Split('|'); $pp = $f[0]; $key = $pp.ToLower()
                    $nm = if ($pp -eq 'system') { 'System' } elseif ($pp -like 'pid:*') { 'PID ' + $pp.Substring(4) } else { [IO.Path]::GetFileName($pp) }
                    $hs = New-Object 'System.Collections.Generic.HashSet[uint32]'; foreach ($x in ($f[1] -split ',')) { if ($x) { [void]$hs.Add([uint32]$x) } }
                    $ri = [double]$f[2]; $ro = [double]$f[3]
                    $agg[$key] = @{ path = $(if ($pp -like 'pid:*' -or $pp -eq 'system') { '' } else { $pp }); name = $nm; pids = $hs; din = [long]($ri * $dt); dout = [long]($ro * $dt); n = [int]$f[4]; app = 0 }
                    $totDl += $ri; $totUl += $ro
                }
                $totDl = $totDl * $dt; $totUl = $totUl * $dt
                $peak[0] = [Math]::Max([Math]::Max(2500000.0, $peak[0] * 0.998), $totDl / $dt); $peak[1] = [Math]::Max([Math]::Max(2500000.0, $peak[1] * 0.998), $totUl / $dt)
            }
            foreach ($k in $procCache.Keys) {
                if (-not $agg.ContainsKey($k)) { $e = $procCache[$k]; $agg[$k] = @{ path = $e.path; name = $e.name; pids = $e.pids; din = 0L; dout = 0L; n = 0; app = $e.app } }
                else { $agg[$k].app = $procCache[$k].app }
            }
            $lastRate = @{}; $lastApps = @{}
            foreach ($k in $agg.Keys) { $lastRate[$k] = @(([double]$agg[$k].din / $dt), ([double]$agg[$k].dout / $dt)); $lastApps[$k] = [bool](Nt-IsProtected $agg[$k].path $agg[$k].name) -or (-not $agg[$k].path) }
            Emit 'NTT' @([int][DateTimeOffset]::UtcNow.ToUnixTimeSeconds(), [long]($totDl / $dt), [long]($totUl / $dt))
            foreach ($key in $agg.Keys) {
                $a = $agg[$key]
                if (-not $cum.ContainsKey($key)) { $cum[$key] = @(0L, 0L) }
                $cum[$key][0] += $a.din; $cum[$key][1] += $a.dout
                if ($a.path -and -not $icons.ContainsKey($key)) { $icons[$key] = $true; $b = ''; $dsc = ''; try { $b = Nt-Icon $a.path } catch {}; try { $dsc = Nt-Desc $a.path } catch {}; if ($b -or $dsc) { Emit 'NTI' @($a.path, $b, $dsc) } }
                Emit 'NTP' @($a.path, $a.name, (($a.pids | Sort-Object) -join ','), [long]($a.din / $dt), [long]($a.dout / $dt), $a.n, $cum[$key][0], $cum[$key][1], $(if ($a.app) { 1 } else { 0 }), $(if (Nt-IsProtected $a.path $a.name) { 1 } else { 0 }))
                # โควตา
                if ($a.path) {
                    foreach ($r in $rules) {
                        if (("" + $r.kind) -ne 'app' -or -not $r.qOn -or ("" + $r.path).ToLower() -ne $key) { continue }
                        $id = "" + $r.id
                        $pd = switch ("" + $r.qPeriod) { 'day' { (Get-Date).ToString('yyyy-MM-dd') } 'month' { (Get-Date).ToString('yyyy-MM') } default { '' } }
                        if (-not $usage.ContainsKey($id)) { $usage[$id] = @{ used = 0; period = $pd; notified = $false; blocked = $false } }
                        $us = $usage[$id]
                        if ($us.period -ne $pd) { $us.used = 0; $us.period = $pd; $us.notified = $false; if ($us.blocked) { $us.blocked = $false; [void](Nt-Apply $r $false) } }
                        $us.used = [long]$us.used + $a.din + $a.dout; $dirty = $true
                        $lim = [long]$r.qMB * 1048576
                        if ($us.used -ge $lim -and -not $us.notified) {
                            $us.notified = $true
                            if (("" + $r.qAct) -eq 'block') { $us.blocked = $true; [void](Nt-Apply $r $true) }
                            Emit 'NTQ' @($id, $r.name, $us.used, $lim, $r.qAct)
                        }
                    }
                }
            }
            if ($sel -and $div) {
                foreach ($c in [WbDiv]::Conns($sel)) { Emit 'NTC' @($sel, $c.Pid, $c.Proto, $c.La, $c.Lp, $c.Ra, $c.Rp, 5, [long]$c.RIn, [long]$c.ROut, $c.In, $c.Out) }
            }
            if ($sel -and -not $div) {
                $sk = $sel.ToLower(); $pidsSel = @{}
                foreach ($c in $conns) {
                    $p = [WbNet]::PathOf($c.Pid)
                    if ($p -and $p.ToLower() -eq $sk) { $pidsSel[$c.Pid] = $true; Emit 'NTC' @($sel, $c.Pid, 'TCP', $c.La, $c.Lp, $c.Ra, $c.Rp, $c.State, [long]($c.DIn / $dt), [long]($c.DOut / $dt), $c.TIn, $c.TOut) }
                }
                if (($tick % 3) -eq 0) {
                    foreach ($sp in $pidsSel.Keys) { try { foreach ($ue in (Get-NetUDPEndpoint -OwningProcess ([int]$sp) -ErrorAction SilentlyContinue | Select-Object -First 30)) { Emit 'NTC' @($sel, $sp, 'UDP', $ue.LocalAddress, $ue.LocalPort, '', 0, 0, 0, 0, 0, 0) } } catch {} }
                }
            }
            if (($tick % 120) -eq 0) { $icons = @{} }
            if ($dirty -and ($tick % 10) -eq 0) { Nt-SaveUsage $usage; $dirty = $false }
        } catch { Emit 'NTERR' @('ตัวอ่านทราฟฟิกสะดุด: ' + $_.Exception.Message) }
        $wait = 1000 - [int]$last.ElapsedMilliseconds; if ($wait -gt 50) { Start-Sleep -Milliseconds $wait }
    }
}

# ติดตั้งแพ็กเกจจาก winget (รหัสแพ็กเกจกำหนดตายตัวในโค้ด) โปรแกรมทำงานเป็นผู้ดูแลระบบ จึงลอง --scope machine ก่อน
function Winget-Install([string]$id) {
    $wg = $null
    try { $wg = Get-Command 'winget.exe' -ErrorAction SilentlyContinue | Select-Object -First 1 } catch {}
    if (-not $wg) { Log '✘ ไม่พบ winget ในเครื่อง'; return 'nowinget' }
    foreach ($scope in @('--scope machine', '')) {
        try {
            Log ('… ติดตั้ง ' + $id + ' ผ่าน winget')
            $psi = New-Object Diagnostics.ProcessStartInfo
            $psi.FileName = $wg.Source
            $psi.Arguments = ('install -e --id ' + $id + ' --silent --accept-source-agreements --accept-package-agreements --disable-interactivity ' + $scope).Trim()
            $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
            $pr = [Diagnostics.Process]::Start($psi)
            $o = $pr.StandardOutput.ReadToEndAsync(); $er = $pr.StandardError.ReadToEndAsync()
            if (-not $pr.WaitForExit(900000)) { try { $pr.Kill() } catch {}; Log '✘ winget ใช้เวลานานเกินไป'; return 'timeout' }
            $txt = ("" + $o.Result + "`n" + $er.Result)
            foreach ($l in ($txt -split "`r?`n" | Where-Object { $_ -match '\S' -and $_ -notmatch '^[\s\-\\|/█▒]+$' } | Select-Object -Last 3)) { Log ('   winget: ' + $l.Trim()) }
            if ($pr.ExitCode -eq 0) { Refresh-Path; return 'ok' }
            Log ('⚠ winget จบด้วยรหัส ' + $pr.ExitCode)
        } catch { Log ('✘ เรียก winget ไม่ได้: ' + $_.Exception.Message); return 'fail' }
    }
    return 'fail'
}
function Refresh-Path {
    try { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') } catch {}
}
function Find-Fast {
    Refresh-Path
    $cands = @()
    try { $c = Get-Command 'fast.cmd' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $cands += $c.Source } } catch {}
    $cands += (Join-Path $env:APPDATA 'npm\fast.cmd')
    foreach ($c in $cands) { if ($c -and (Test-Path -LiteralPath $c)) { return $c } }
    return ''
}
function Install-FastCli {
    Refresh-Path
    $node = $null
    try { $node = Get-Command 'node.exe' -ErrorAction SilentlyContinue | Select-Object -First 1 } catch {}
    if (-not $node) {
        Log '… ไม่พบ Node.js กำลังติดตั้ง (ใช้เวลาหลายนาที)'
        $r = Winget-Install 'OpenJS.NodeJS.LTS'
        Refresh-Path
        try { $node = Get-Command 'node.exe' -ErrorAction SilentlyContinue | Select-Object -First 1 } catch {}
        if (-not $node) { return $r }
    }
    $npm = $null
    try { $npm = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue | Select-Object -First 1 } catch {}
    if (-not $npm) { Log '✘ ไม่พบ npm'; return 'fail' }
    try {
        Log '… กำลังติดตั้ง fast-cli (npm) อาจโหลด Chromium ด้วย ใช้เวลาหลายนาที'
        $psi = New-Object Diagnostics.ProcessStartInfo
        $psi.FileName = $env:ComSpec
        $psi.Arguments = '/c ""' + $npm.Source + '" install --global fast-cli"'
        $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
        $pr = [Diagnostics.Process]::Start($psi)
        $o = $pr.StandardOutput.ReadToEndAsync(); $er = $pr.StandardError.ReadToEndAsync()
        if (-not $pr.WaitForExit(900000)) { try { $pr.Kill() } catch {}; Log '✘ npm ใช้เวลานานเกินไป'; return 'timeout' }
        $txt = ("" + $o.Result + "`n" + $er.Result)
        foreach ($l in ($txt -split "`r?`n" | Where-Object { $_ -match '\S' } | Select-Object -Last 3)) { Log ('   npm: ' + $l.Trim()) }
        if ($pr.ExitCode -ne 0) { Log ('✘ npm จบด้วยรหัส ' + $pr.ExitCode); return 'fail' }
    } catch { Log ('✘ เรียก npm ไม่ได้: ' + $_.Exception.Message); return 'fail' }
    return 'ok'
}
function Tool-Find([string]$id) {
    switch ($id) { 'fastcli' { return (Find-Fast) } default { return '' } }
}
function Tool-Check([string]$id) {
    if ($id -notmatch '^fastcli$') { return }
    Emit 'SPD' @('have', $id, $(if (Tool-Find $id) { '1' } else { '0' }))
}
function Tool-Install([string]$id) {
    if ($id -notmatch '^fastcli$') { return }
    if (Tool-Find $id) { Emit 'SPD' @('have', $id, '1'); return }
    $r = 'fail'
    switch ($id) {
        'fastcli' { $r = Install-FastCli }
    }
    if (Tool-Find $id) { Log '✔ ติดตั้งเครื่องมือเรียบร้อย พร้อมใช้งานแล้ว'; Emit 'SPD' @('have', $id, '1') }
    else {
        $msg = if ($r -eq 'nowinget') { 'ติดตั้งให้อัตโนมัติไม่สำเร็จ (เครื่องไม่มี winget) ติดตั้งเองจากปุ่มด้านล่างแล้วกดตรวจอีกครั้ง' } else { 'ติดตั้งให้อัตโนมัติไม่สำเร็จ (ตรวจว่าเน็ตใช้ได้ หรือติดตั้งเองจากปุ่มด้านล่าง) ดูรายละเอียดในบันทึกการทำงาน' }
        Log ('✘ ' + $msg)
        Emit 'SPD' @('unavail', $id, $msg)
    }
}
function Speed-FastCli {
    $fast = Find-Fast
    if (-not $fast) { Emit 'SPD' @('unavail', 'fastcli', 'ยังไม่ได้ติดตั้ง fast-cli'); return }
    Emit 'SPD' @('phase', 'down', 0, 0)
    try {
        $psi = New-Object Diagnostics.ProcessStartInfo
        $psi.FileName = $env:ComSpec
        $psi.Arguments = '/c ""' + $fast + '" --upload --json"'
        $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
        $pr = [Diagnostics.Process]::Start($psi)
        $o = $pr.StandardOutput.ReadToEndAsync(); $er = $pr.StandardError.ReadToEndAsync()
        # fast-cli พิมพ์ผลตอนจบอย่างเดียว (ขับ Chrome ซ่อนไว้) จึงอ่านความเร็วสดจากตัวนับไบต์ของการ์ดเน็ตระหว่างรอ เพื่อให้เกจเดินจริง
        # ค่าสดนี้รวมทราฟฟิกอื่นในเครื่องด้วย ส่วนตัวเลขสุดท้ายมาจาก Fast.com
        $nics = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback' -and $_.NetworkInterfaceType -ne 'Tunnel' })
        $snap = @{}; foreach ($n in $nics) { try { $st = $n.GetIPv4Statistics(); $snap[$n.Id] = @($st.BytesReceived, $st.BytesSent) } catch {} }
        $sw = [Diagnostics.Stopwatch]::StartNew(); $last = 0.0; $ema = 0.0; $curPhase = ''
        while (-not $pr.HasExited) {
            Start-Sleep -Milliseconds 400
            if ($sw.Elapsed.TotalSeconds -gt 240) { try { $pr.Kill() } catch {}; Emit 'SPD' @('error', 'fast-cli ใช้เวลานานเกินไป'); return }
            $now = $sw.Elapsed.TotalSeconds; $dt = $now - $last; if ($dt -le 0) { continue }; $last = $now
            $bestRx = 0.0; $bestTx = 0.0
            foreach ($n in $nics) {
                try {
                    $st = $n.GetIPv4Statistics(); $p0 = $snap[$n.Id]; if (-not $p0) { continue }
                    $rx = ($st.BytesReceived - $p0[0]) * 8 / $dt / 1e6; $tx = ($st.BytesSent - $p0[1]) * 8 / $dt / 1e6
                    $snap[$n.Id] = @($st.BytesReceived, $st.BytesSent)
                    if (($rx + $tx) -gt ($bestRx + $bestTx)) { $bestRx = $rx; $bestTx = $tx }
                } catch {}
            }
            $ph = if ($bestRx -ge 1 -and $bestRx -ge ($bestTx * 2)) { 'down' } elseif ($bestTx -ge 1 -and $bestTx -ge ($bestRx * 2)) { 'up' } else { '' }
            if ($ph) {
                if ($ph -ne $curPhase) { $curPhase = $ph; $ema = 0.0; Emit 'SPD' @('phase', $ph, 0, 0) }
                $v = if ($ph -eq 'down') { $bestRx } else { $bestTx }
                $ema = if ($ema -le 0) { $v } else { $ema * 0.6 + $v * 0.4 }
                Emit 'SPD' @('tick', $ph, [Math]::Round($ema, 1), [Math]::Min(95, [int]($now * 2.5)))
            }
        }
        $pr.WaitForExit()
        $m = [regex]::Match(("" + $o.Result), '\{[\s\S]*\}')
        if (-not $m.Success) { Log ('✘ fast-cli ไม่ส่งผลลัพธ์: ' + ("" + $er.Result).Trim()); Emit 'SPD' @('error', 'fast-cli ทำงานไม่สำเร็จ (ตรวจว่าเน็ตใช้ได้ ดูรายละเอียดในบันทึกการทำงาน)'); return }
        $j = $m.Value | ConvertFrom-Json
        $conv = { param($v, $u) $x = [double]$v; switch -Regex ("" + $u) { '^Gb' { $x *= 1000 } '^Kb' { $x /= 1000 } '^b' { $x /= 1e6 } }; [Math]::Round($x, 1) }
        $down = & $conv $j.downloadSpeed $j.downloadUnit
        $up = if ($null -ne $j.uploadSpeed) { & $conv $j.uploadSpeed $j.uploadUnit } else { 0 }
        $ping = if ($null -ne $j.latency) { [int][Math]::Round([double]$j.latency) } else { 0 }
        $loaded = if ($null -ne $j.bufferBloat) { [int][Math]::Round([double]$j.bufferBloat) } else { -1 }
        Speed-Finish $down $up $ping 0 $loaded
    } catch { Emit 'SPD' @('error', 'fast-cli ทำงานไม่สำเร็จ: ' + $_.Exception.Message) }
}
function Speed-Test([string]$mode, [string]$provider) {
    if ($provider -eq 'fastcli') { Speed-FastCli; return }
    $base = 'https://speed.cloudflare.com'
    $secs = if ($mode -eq 'saver') { 4 } else { 8 }
    $warm = if ($mode -eq 'saver') { 1.0 } else { 1.5 }
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
    if (-not ('WbSpeed' -as [type])) { Add-Type -TypeDefinition $global:WbSpeedSrc -IgnoreWarnings -ErrorAction Stop }
    $hostName = ([uri]$base).Host; $port = ([uri]$base).Port
    Emit 'SPD' @('phase', 'ping', 0, 3)
    # ปิงตอนเน็ตว่าง
    $idle = @()
    foreach ($i in 1..8) { $m = Speed-Ping '1.1.1.1'; if ($m -ge 0) { $idle += $m }; Start-Sleep -Milliseconds 120 }
    $how = 'icmp'
    if ($idle.Count -lt 3) {
        $idle = @(); $how = 'tcp'
        foreach ($i in 1..5) {
            try { $c = New-Object Net.Sockets.TcpClient; $sw = [Diagnostics.Stopwatch]::StartNew(); $ar = $c.BeginConnect($hostName, $port, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(1500)) { $c.EndConnect($ar); $idle += [int]$sw.ElapsedMilliseconds }; $c.Close() } catch {}
        }
    }
    if ($idle.Count -eq 0) { Emit 'SPD' @('error', 'ต่อเซิร์ฟเวอร์ทดสอบไม่ได้ ตรวจว่าเน็ตใช้ได้ (หรือเครือข่ายบล็อก speed.cloudflare.com)'); return }
    $pingAvg = [int][Math]::Round(($idle | Measure-Object -Average).Average)
    $jit = 0; if ($idle.Count -gt 1) { $d = @(); for ($i = 1; $i -lt $idle.Count; $i++) { $d += [Math]::Abs($idle[$i] - $idle[$i - 1]) }; $jit = [int][Math]::Round(($d | Measure-Object -Average).Average) }
    Emit 'SPD' @('ping', $pingAvg, $jit, $how)
    $res = @{}
    foreach ($ph in @(@('down', 6, "$base/__down?bytes=25000000|$base/__down?bytes=10000000|https://proof.ovh.net/files/100Mb.dat|https://speedtest.tele2.net/100MB.zip"), @('up', 4, "$base/__up"))) {
        $name = $ph[0]
        Emit 'SPD' @('phase', $name, 0, 0)
        [WbSpeed]::Start($name, $ph[2], $ph[1])
        $t0 = Get-Date; $last = 0L; $lastT = 0.0; $base0 = -1L; $tb = 0.0; $loaded = @(); $nextPing = 1.0
        while ($true) {
            Start-Sleep -Milliseconds 350
            $t = ((Get-Date) - $t0).TotalSeconds
            $b = [WbSpeed]::Bytes
            if ($t -gt $lastT + 0.2) { $inst = ($b - $last) * 8 / 1e6 / ($t - $lastT); $last = $b; $lastT = $t } else { $inst = 0 }
            if ($base0 -lt 0 -and $t -ge $warm) { $base0 = $b; $tb = $t }
            $pc = [int][Math]::Min(100, 100 * $t / ($secs + $warm))
            Emit 'SPD' @('tick', $name, [Math]::Round($inst, 1), $pc)
            if ($name -eq 'down' -and $t -ge $nextPing) { $nextPing = $t + 1.2; $lp = Speed-Ping '1.1.1.1'; if ($lp -ge 0) { $loaded += $lp } }
            if ($t -ge ($secs + $warm)) { break }
            if ([WbSpeed]::Err -and $b -eq 0 -and $t -gt 5) { break }
        }
        $tEnd = ((Get-Date) - $t0).TotalSeconds; $bEnd = [WbSpeed]::Bytes
        $err = [WbSpeed]::Err
        [WbSpeed]::StopAll()
        $mb = 0.0
        if ($base0 -ge 0 -and $tEnd -gt $tb) { $mb = ($bEnd - $base0) * 8 / 1e6 / ($tEnd - $tb) }
        $res[$name] = [Math]::Round($mb, 1)
        if ($name -eq 'down') { $res['loaded'] = $(if ($loaded.Count) { [int][Math]::Round(($loaded | Measure-Object -Average).Average) } else { -1 }) }
        if ($name -eq 'down') { $srv = @('Cloudflare', 'Cloudflare', 'OVH', 'Tele2')[[Math]::Min([WbSpeed]::Idx, 3)]; Emit 'SPD' @('server', $srv) }
        if ($mb -le 0 -and $err) {
            $why = if ([WbSpeed]::Status -eq 403) { 'เซิร์ฟเวอร์ปฏิเสธการเชื่อมต่อ (403) ทั้งตัวหลักและตัวสำรอง อาจเป็นเพราะเครือข่ายนี้บล็อก หรือผู้ให้บริการจำกัดการวัด' } else { $err }
            Emit 'SPD' @('error', "วัด$(if ($name -eq 'down') { 'ดาวน์โหลด' } else { 'อัปโหลด' })ไม่สำเร็จ: $why")
            return
        }
    }
    $bloat = if ($res['loaded'] -ge 0) { $res['loaded'] - $pingAvg } else { -1 }
    $grade = if ($bloat -lt 0) { '-' } elseif ($bloat -lt 30) { 'A' } elseif ($bloat -lt 60) { 'B' } elseif ($bloat -lt 120) { 'C' } elseif ($bloat -lt 250) { 'D' } else { 'F' }
    Emit 'SPD' @('result', $res['down'], $res['up'], $pingAvg, $jit, $res['loaded'], $grade)
    try { Add-Content -LiteralPath (Speed-Hist-File) -Value ("{0},{1},{2},{3},{4}" -f (Get-Date).ToString('yyyy-MM-dd HH:mm'), $res['down'], $res['up'], $pingAvg, $jit) -Encoding UTF8 } catch {}
    Log "✔ วัดความเร็ว: ดาวน์โหลด $($res['down']) Mbps อัปโหลด $($res['up']) Mbps ปิง $pingAvg ms"
}
# ---------- ดูอุปกรณ์ในเครือข่าย (ARP + ping เท่านั้น ไม่สแกนพอร์ต) ----------
function Dev-Dir { $d = Join-Path $global:DataRoot 'devices'; if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }; return $d }
function Dev-ReadMap([string]$file) {
    $m = @{}; $f = Join-Path (Dev-Dir) $file
    if (Test-Path -LiteralPath $f) { foreach ($l in (Get-Content -LiteralPath $f -Encoding UTF8)) { $p = $l -split "`t", 2; if ($p.Count -ge 2) { $m[$p[0]] = $p[1] } } }
    return $m
}
function Dev-Emit {
    $f = Join-Path (Dev-Dir) 'last.tsv'
    if (-not (Test-Path -LiteralPath $f)) { return }
    $names = Dev-ReadMap 'names.tsv'; $oui = Dev-ReadMap 'oui.tsv'
    foreach ($l in (Get-Content -LiteralPath $f -Encoding UTF8)) {
        $p = $l -split "`t"; if ($p.Count -lt 6) { continue }
        $mac = $p[1]; $pre = ($mac -replace '-', '').Substring(0, 6)
        $vendor = ''; if ($oui.ContainsKey($pre) -and $oui[$pre] -ne '-') { $vendor = $oui[$pre] }
        $rnd = 0; try { $rnd = [int](([Convert]::ToInt32($mac.Substring(0, 2), 16) -band 2) -ne 0) } catch {}
        Emit 'DEV' @($p[0], $mac, $p[2], $p[3], $p[4], $(if ($names.ContainsKey($mac)) { $names[$mac] } else { '' }), $vendor, $rnd, $p[5])
    }
}
function Dev-Scan {
    $a = Need-Wifi
    $ipc = @(Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' })
    if (-not $ipc.Count) { Emit 'DEVERR' @('การ์ดที่ใช้อยู่ยังไม่มี IP (ยังไม่ได้เชื่อมต่อ)'); return }
    $my = $ipc[0].IPAddress; $pl = [int]$ipc[0].PrefixLength
    if ($pl -lt 24) { $pl = 24 }
    if ($pl -gt 30) { Emit 'DEVERR' @('เครือข่ายเล็กเกินไปที่จะสแกน'); return }
    $ipInt = [uint32]0; foreach ($o in ($my -split '\.')) { $ipInt = ($ipInt -shl 8) -bor [uint32]$o }
    $maskInt = [uint32]([Math]::Pow(2, 32) - [Math]::Pow(2, 32 - $pl))
    $net = $ipInt -band $maskInt; $bc = $net -bor (-bnot $maskInt -band [uint32]4294967295)
    $ips = New-Object System.Collections.ArrayList
    for ($n = $net + 1; $n -lt $bc; $n++) {
        $s = "{0}.{1}.{2}.{3}" -f (($n -shr 24) -band 255), (($n -shr 16) -band 255), (($n -shr 8) -band 255), ($n -band 255)
        if ($s -ne $my) { [void]$ips.Add($s) }
    }
    Log "… สแกนเครือข่าย $($ips.Count) ที่อยู่ (ping + ARP)"
    $pings = @(); $tasks = New-Object System.Collections.ArrayList
    foreach ($ip in $ips) { $pg = New-Object Net.NetworkInformation.Ping; $pings += $pg; [void]$tasks.Add($pg.SendPingAsync($ip, 900)) }
    try { [void][Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]$tasks.ToArray(), 8000) } catch {}
    foreach ($pg in $pings) { try { $pg.Dispose() } catch {} }
    Start-Sleep -Milliseconds 300
    $set = @{}; foreach ($i in $ips) { $set[$i] = $true }
    $nb = @(Get-NetNeighbor -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.State -in 'Reachable', 'Stale', 'Delay', 'Probe', 'Permanent' -and $set.ContainsKey($_.IPAddress) -and $_.LinkLayerAddress -and $_.LinkLayerAddress -notmatch '^(FF-FF-FF|01-00-5E|00-00-00-00)' })
    $gw = ''; try { $gw = "$(Get-GatewayOf $a)" } catch {}
    $rows = New-Object System.Collections.ArrayList
    foreach ($n in $nb) { [void]$rows.Add([pscustomobject]@{ ip = $n.IPAddress; mac = ("" + $n.LinkLayerAddress).ToUpper(); me = 0 }) }
    $myMac = ("" + $a.MacAddress).ToUpper(); if ($myMac) { [void]$rows.Add([pscustomobject]@{ ip = $my; mac = $myMac; me = 1 }) }
    # ชื่อเครื่อง (reverse DNS) แบบขนาน
    $dns = @{}; $dt = @{}
    foreach ($r in $rows) { if ($r.me -eq 0) { try { $dt[$r.ip] = [Net.Dns]::GetHostEntryAsync($r.ip) } catch {} } }
    try { [void][Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($dt.Values), 2500) } catch {}
    foreach ($k in $dt.Keys) { try { if ($dt[$k].IsCompleted -and -not $dt[$k].IsFaulted) { $dns[$k] = ("" + $dt[$k].Result.HostName) } } catch {} }
    $kf = Join-Path (Dev-Dir) 'known.tsv'; $firstRun = -not (Test-Path -LiteralPath $kf)
    $known = Dev-ReadMap 'known.tsv'
    $out = New-Object System.Collections.ArrayList; $newN = 0
    foreach ($r in ($rows | Sort-Object { [version]$_.ip })) {
        $hn = ''; if ($r.me -eq 1) { $hn = $env:COMPUTERNAME } elseif ($dns.ContainsKey($r.ip)) { $hn = ($dns[$r.ip] -replace '[^\p{L}\p{N} ._-]', '').Trim(); if ($hn.Length -gt 40) { $hn = $hn.Substring(0, 40) } }
        $isNew = 0; if (-not $firstRun -and -not $known.ContainsKey($r.mac) -and $r.me -eq 0) { $isNew = 1; $newN++ }
        [void]$out.Add(("{0}`t{1}`t{2}`t{3}`t{4}`t{5}" -f $r.ip, $r.mac, $hn, $(if ($r.ip -eq $gw) { 1 } else { 0 }), $r.me, $isNew))
        if (-not $known.ContainsKey($r.mac)) { Add-Content -LiteralPath $kf -Value ("{0}`t{1}" -f $r.mac, (Get-Date).ToString('yyyy-MM-dd')) -Encoding UTF8 }
    }
    [IO.File]::WriteAllLines((Join-Path (Dev-Dir) 'last.tsv'), [string[]]$out.ToArray(), (New-Object Text.UTF8Encoding($false)))
    Emit 'DEVMETA' @($out.Count, $newN, $(if ($firstRun) { 1 } else { 0 }), $my, $pl)
    Dev-Emit
    Log "✔ พบอุปกรณ์ $($out.Count) เครื่อง (ใหม่ $newN)"
}
function Dev-Vendor {
    $f = Join-Path (Dev-Dir) 'last.tsv'
    if (-not (Test-Path -LiteralPath $f)) { return }
    $oui = Dev-ReadMap 'oui.tsv'; $of = Join-Path (Dev-Dir) 'oui.tsv'
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
    $todo = @(); foreach ($l in (Get-Content -LiteralPath $f -Encoding UTF8)) {
        $p = $l -split "`t"; if ($p.Count -lt 6) { continue }
        $pre = ($p[1] -replace '-', '').Substring(0, 6)
        $rnd = (([Convert]::ToInt32($p[1].Substring(0, 2), 16) -band 2) -ne 0)
        if (-not $rnd -and -not $oui.ContainsKey($pre) -and ($todo -notcontains $pre)) { $todo += $pre }
    }
    $todo = @($todo | Select-Object -First 12); $i = 0
    foreach ($pre in $todo) {
        if ($i++ -gt 0) { Start-Sleep -Milliseconds 1200 }
        $v = '-'
        try { $r = Invoke-RestMethod -Uri ("https://api.macvendors.com/{0}:{1}:{2}" -f $pre.Substring(0, 2), $pre.Substring(2, 2), $pre.Substring(4, 2)) -TimeoutSec 8 -UserAgent 'WiFiBoosterPro' -ErrorAction Stop
            $v = ("" + $r) -replace "[^\p{L}\p{N} .,&'()/-]", ''; $v = $v.Trim(); if ($v.Length -gt 40) { $v = $v.Substring(0, 40) }; if (-not $v) { $v = '-' } }
        catch { if ("$($_.Exception.Message)" -match '429') { Log '⚠ macvendors จำกัดจำนวนครั้ง ลองใหม่ภายหลัง'; break } }
        Add-Content -LiteralPath $of -Value ("{0}`t{1}" -f $pre, $v) -Encoding UTF8
    }
    Dev-Emit
}
function Dev-Name([string]$mac, [string]$name) {
    if ($mac -notmatch '^[0-9A-F]{2}(-[0-9A-F]{2}){5}$') { throw 'MAC ไม่ถูกต้อง' }
    $name = ("" + $name).Trim()
    if ($name -and $name -notmatch '^[\p{L}\p{M}\p{N} ._-]{1,30}$') { throw 'ชื่อใช้ได้เฉพาะตัวอักษร ตัวเลข เว้นวรรค จุด ขีด (ไม่เกิน 30 ตัว)' }
    $nf = Join-Path (Dev-Dir) 'names.tsv'
    $keep = @(); if (Test-Path -LiteralPath $nf) { $keep = @(Get-Content -LiteralPath $nf -Encoding UTF8 | Where-Object { $_ -notlike "$mac`t*" }) }
    if ($name) { $keep += ("{0}`t{1}" -f $mac, $name) }
    [IO.File]::WriteAllLines($nf, [string[]]$keep, (New-Object Text.UTF8Encoding($false)))
    Dev-Emit
}
# ---------- อัปเดตในตัว: โหลด Setup.exe จาก Release ของ repo นี้เท่านั้น แล้วตรวจ SHA256 ก่อนเสมอ ----------
function Upd-Install {
    $repo = 'pondykk1322/WiFiBoosterPro'
    $dir = Join-Path $env:TEMP 'WiFiBoosterPro-update'
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
    $hdr = @{ 'User-Agent' = 'WiFiBoosterPro'; 'Accept' = 'application/vnd.github+json' }
    try {
        $r = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers $hdr -TimeoutSec 15 -ErrorAction Stop
    } catch { Emit 'UPDDL' @('fail', '', "เปิด Release ไม่ได้: $($_.Exception.Message)"); return }
    $tag = ("" + $r.tag_name).Trim().TrimStart('v', 'V')
    try { if (-not ([version]($tag -replace '[^\d.].*$', '') -gt [version]"$env:WB_VER")) { Emit 'UPDDL' @('fail', $tag, 'ตอนนี้ใช้เวอร์ชันล่าสุดอยู่แล้ว'); return } } catch { Emit 'UPDDL' @('fail', $tag, "อ่านเลขเวอร์ชัน '$tag' ไม่ได้"); return }
    $asset = @($r.assets | Where-Object { $_.name -eq 'WiFiBoosterPro-Setup.exe' }) | Select-Object -First 1
    if (-not $asset) { Emit 'UPDDL' @('fail', $tag, 'ใน Release ไม่มีไฟล์ WiFiBoosterPro-Setup.exe'); return }
    $url = "" + $asset.browser_download_url
    if ($url -notmatch '^https://github\.com/pondykk1322/WiFiBoosterPro/releases/download/[^/]+/WiFiBoosterPro-Setup\.exe$') { Emit 'UPDDL' @('fail', $tag, 'ที่อยู่ไฟล์ไม่ตรงกับ repo ของโปรแกรม จึงไม่ดาวน์โหลด'); return }
    if ([int64]$asset.size -gt 300MB) { Emit 'UPDDL' @('fail', $tag, 'ไฟล์ใหญ่ผิดปกติ จึงไม่ดาวน์โหลด'); return }
    # ค่า SHA256: จากไฟล์ WiFiBoosterPro-Setup.exe.sha256 ใน Release หรือบรรทัดในคำอธิบาย Release
    $want = ''
    $hAsset = @($r.assets | Where-Object { $_.name -eq 'WiFiBoosterPro-Setup.exe.sha256' }) | Select-Object -First 1
    if ($hAsset -and ("" + $hAsset.browser_download_url) -match '^https://github\.com/pondykk1322/WiFiBoosterPro/releases/download/[^/]+/WiFiBoosterPro-Setup\.exe\.sha256$') {
        try { $t = ("" + (Invoke-RestMethod -Uri $hAsset.browser_download_url -Headers @{ 'User-Agent' = 'WiFiBoosterPro' } -TimeoutSec 15 -ErrorAction Stop)); if ($t -match '(?i)\b([0-9a-f]{64})\b') { $want = $Matches[1].ToLower() } } catch {}
    }
    if (-not $want -and ("" + $r.body) -match '(?i)setup\.exe[^0-9a-f]{0,60}([0-9a-f]{64})') { $want = $Matches[1].ToLower() }
    if (-not $want) { Emit 'UPDDL' @('fail', $tag, 'Release ไม่มีค่า SHA256 ของ Setup.exe (แนบไฟล์ WiFiBoosterPro-Setup.exe.sha256 หรือเขียนค่าในคำอธิบาย Release) จึงไม่ติดตั้งให้อัตโนมัติ'); return }
    if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $file = Join-Path $dir 'WiFiBoosterPro-Setup.exe'
    Log "… กำลังดาวน์โหลดเวอร์ชัน $tag"
    try { $ProgressPreference = 'SilentlyContinue'; Invoke-WebRequest -Uri $url -OutFile $file -UseBasicParsing -Headers @{ 'User-Agent' = 'WiFiBoosterPro' } -TimeoutSec 600 -ErrorAction Stop }
    catch { Emit 'UPDDL' @('fail', $tag, "ดาวน์โหลดไม่สำเร็จ: $($_.Exception.Message)"); return }
    $got = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLower()
    if ($got -ne $want) { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue; Emit 'UPDDL' @('fail', $tag, 'ค่า SHA256 ไม่ตรง ไฟล์อาจเสียหายหรือถูกแก้ไข จึงไม่ติดตั้ง'); return }
    [IO.File]::WriteAllText((Join-Path $dir 'verified.txt'), $got, (New-Object Text.UTF8Encoding($false)))
    Emit 'UPDDL' @('ok', $tag, 'ตรวจ SHA256 ผ่านแล้ว')
    Log "✔ ดาวน์โหลดและตรวจ SHA256 เวอร์ชัน $tag แล้ว"
}
# ---------- ตรวจระบบ / รายงานปัญหา ----------
function Get-WebView2Ver {
    foreach ($k in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')) {
        try { $v = (Get-ItemProperty -Path $k -ErrorAction Stop).pv; if ($v -and $v -ne '0.0.0.0') { return "$v" } } catch {}
    }
    return $null
}
$global:PreCap = $null
function Pre($key, $st, $title, $detail, $fix, $act) {
    if ($null -ne $global:PreCap) { [void]$global:PreCap.Add("[$st] ${title}: $detail"); return }
    Emit 'PRE' @($key, $st, $title, $detail, $fix, $act)
}
function Adb-Install {
    $dir = $env:WB_HOME; if (-not $dir) { $dir = $global:DataRoot }
    $zip = Join-Path ([IO.Path]::GetTempPath()) 'wb-platform-tools.zip'
    Log '… ดาวน์โหลด platform-tools (adb) จาก Google'
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -Uri 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile $zip -UseBasicParsing -TimeoutSec 120 -UserAgent 'WiFiBoosterPro' -ErrorAction Stop
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $tmp = Join-Path ([IO.Path]::GetTempPath()) ('wbpt' + [guid]::NewGuid().ToString('N'))
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
        $dst = Join-Path $dir 'platform-tools'
        if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Recurse -Force -ErrorAction SilentlyContinue }
        Move-Item -LiteralPath (Join-Path $tmp 'platform-tools') -Destination $dst -Force
        Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
        if (Find-Adb) { Log '✔ ติดตั้ง adb เรียบร้อย' } else { Log '✘ ติดตั้ง adb ไม่สำเร็จ (ไม่พบไฟล์หลังแตก zip)' }
    } catch { Log ('✘ ติดตั้ง adb ไม่สำเร็จ: ' + $_.Exception.Message + ' · ถ้าเน็ตบล็อก dl.google.com ให้ดาวน์โหลด platform-tools เองแล้ววางไว้ข้างโปรแกรม') }
}
function Dg($key, $grp, $st, $title, $detail, $act, $label) { Emit 'DG' @($key, $grp, $st, $title, $detail, $act, $label) }
function Dg-Ping([string]$ip) {
    $ok = 0; $ms = @()
    for ($i = 0; $i -lt 4; $i++) { try { $pg = New-Object Net.NetworkInformation.Ping; $r = $pg.Send($ip, 1500); if ($r.Status -eq 'Success') { $ok++; $ms += [int]$r.RoundtripTime }; $pg.Dispose() } catch {} }
    $avg = 0; if ($ms.Count) { $avg = [int](($ms | Measure-Object -Average).Average) }
    return @{ loss = (4 - $ok) * 25; ms = $avg }
}
function Run-DiagAll {
    $a = $null; try { $a = Get-TargetAdapter } catch {}
    $isWifi = $false
    if ($a) { $isWifi = ("" + $a.PhysicalMediaType -match '802\.11|Native 802') -or ("" + $a.InterfaceDescription -match 'Wi-?Fi|Wireless|802\.11') }
    # --- การเชื่อมต่อ ---
    if (-not $a) { Dg 'link' 'การเชื่อมต่อ' 'bad' 'ไม่พบการ์ดเครือข่ายที่ใช้งานอยู่' 'ไม่มีการ์ด Wi-Fi หรือ LAN ที่เชื่อมต่ออยู่' 'devmgmt' 'เปิด Device Manager' }
    else {
        Dg 'link' 'การเชื่อมต่อ' 'ok' 'การ์ดที่ใช้อยู่' "$($a.InterfaceDescription) · $($a.LinkSpeed)" '' ''
        if ($isWifi) {
            $w = Get-WlanState
            if (-not $w.Connected) { Dg 'wifi' 'การเชื่อมต่อ' 'bad' 'Wi-Fi ยังไม่ได้เชื่อมต่อ' 'ยังไม่ได้ต่อกับเครือข่ายใด' 'restartwifi' 'รีเซ็ต Wi-Fi' }
            else {
                $sg = [int]$w.Signal
                if ($sg -lt 40) { Dg 'sig' 'การเชื่อมต่อ' 'bad' "สัญญาณอ่อนมาก ($sg%)" "เครือข่าย $($w.Ssid) ช่อง $($w.Channel) · ขยับเข้าใกล้เราท์เตอร์หรือใช้ย่าน 5 GHz" 'channels' 'สแกนช่องสัญญาณ' }
                elseif ($sg -lt 65) { Dg 'sig' 'การเชื่อมต่อ' 'warn' "สัญญาณปานกลาง ($sg%)" "เครือข่าย $($w.Ssid) ช่อง $($w.Channel) · อาจทำให้ปิงสูงและหลุดง่าย" 'channels' 'สแกนช่องสัญญาณ' }
                else { Dg 'sig' 'การเชื่อมต่อ' 'ok' "สัญญาณดี ($sg%)" "เครือข่าย $($w.Ssid) ช่อง $($w.Channel)" '' '' }
            }
        }
    }
    # --- Ping ---
    $gw = ''; if ($a) { try { $gw = "$(Get-GatewayOf $a)" } catch {} }
    if ($gw) {
        $r = Dg-Ping $gw
        if ($r.loss -ge 50) { Dg 'pgw' 'ความเร็วตอบสนอง' 'bad' 'เชื่อมต่อเราท์เตอร์ไม่ค่อยได้' "ส่งถึงเราท์เตอร์ $gw ไม่ถึง $($r.loss)% · ปัญหาอยู่ระหว่างเครื่องกับเราท์เตอร์ (สัญญาณหรือการ์ด)" 'restartwifi' 'รีเซ็ต Wi-Fi' }
        elseif ($r.loss -gt 0 -or $r.ms -gt 30) { Dg 'pgw' 'ความเร็วตอบสนอง' 'warn' "ปิงถึงเราท์เตอร์ไม่นิ่ง ($($r.ms) ms · สูญหาย $($r.loss)%)" 'ปกติควรต่ำกว่า 10 ms ถ้าสูงมักเกิดจากสัญญาณรบกวนหรือช่องแออัด' 'channels' 'สแกนช่องสัญญาณ' }
        else { Dg 'pgw' 'ความเร็วตอบสนอง' 'ok' "ถึงเราท์เตอร์ได้ดี ($($r.ms) ms)" "เราท์เตอร์ $gw" '' '' }
    }
    $ok = $false; $netms = 0
    foreach ($t in @('1.1.1.1', '8.8.8.8')) { $r = Dg-Ping $t; if ($r.loss -lt 100) { $ok = $true; $netms = $r.ms; if ($r.loss -ge 25) { Dg 'pnet' 'ความเร็วตอบสนอง' 'warn' "แพ็กเก็ตหายไป $($r.loss)% ไปอินเทอร์เน็ต" "ปิง $($r.ms) ms ถ้าถึงเราท์เตอร์ปกติ ปัญหามักอยู่ที่ผู้ให้บริการเน็ต" '' '' } elseif ($r.ms -gt 80) { Dg 'pnet' 'ความเร็วตอบสนอง' 'warn' "ปิงไปอินเทอร์เน็ตสูง ($($r.ms) ms)" 'ลองใช้ DNS ที่เร็วกว่า หรือเช็คว่ามีใครโหลดไฟล์อยู่ในบ้าน' 'dns_cf' 'ใช้ DNS Cloudflare' } else { Dg 'pnet' 'ความเร็วตอบสนอง' 'ok' "ออกอินเทอร์เน็ตได้ ($($r.ms) ms)" "ทดสอบกับ $t" '' '' }; break } }
    if (-not $ok) { Dg 'pnet' 'ความเร็วตอบสนอง' 'bad' 'ออกอินเทอร์เน็ตไม่ได้' 'ping 1.1.1.1 และ 8.8.8.8 ไม่ผ่าน · ลองรีเซ็ต Wi-Fi หรือรีสตาร์ทเราท์เตอร์' 'restartwifi' 'รีเซ็ต Wi-Fi' }
    # --- DNS ---
    $sw = [Diagnostics.Stopwatch]::StartNew(); $dnsOk = $false
    try { $x = [Net.Dns]::GetHostAddresses('www.cloudflare.com'); $dnsOk = ($x.Count -gt 0) } catch {}
    $sw.Stop()
    if (-not $dnsOk) { Dg 'dns' 'ชื่อเว็บ (DNS)' 'bad' 'แปลงชื่อเว็บไม่ได้' 'เปิดเว็บไม่ติดทั้งที่มีเน็ต มักแก้ได้ด้วยการเปลี่ยน DNS' 'dns_cf' 'ใช้ DNS Cloudflare' }
    elseif ($sw.ElapsedMilliseconds -gt 250) { Dg 'dns' 'ชื่อเว็บ (DNS)' 'warn' "DNS ตอบช้า ($($sw.ElapsedMilliseconds) ms)" 'เว็บจะเริ่มโหลดช้า เปลี่ยนไปใช้ DNS ที่เร็วกว่าและล้างแคชได้' 'dns_cf' 'ใช้ DNS Cloudflare' }
    else { Dg 'dns' 'ชื่อเว็บ (DNS)' 'ok' "DNS ตอบเร็ว ($($sw.ElapsedMilliseconds) ms)" '' '' '' }
    # --- พร็อกซี ---
    try {
        $ie = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction Stop
        $wh = (Get-Native 'netsh' @('winhttp', 'show', 'proxy')) -join ' '
        if (($ie.ProxyEnable -eq 1) -or $ie.AutoConfigURL -or ($wh -notmatch 'Direct access')) { Dg 'proxy' 'การตั้งค่าระบบ' 'warn' 'มีพร็อกซีเปิดอยู่' "ProxyServer=$($ie.ProxyServer) $($ie.AutoConfigURL) · ถ้าไม่ได้ตั้งเอง อาจทำให้เน็ตช้า (ถ้าองค์กรบังคับให้ใช้ อย่ากดแก้)" 'proxyreset' 'รีเซ็ตพร็อกซี' }
        else { Dg 'proxy' 'การตั้งค่าระบบ' 'ok' 'ไม่มีพร็อกซีแอบแฝง' 'เชื่อมต่อตรง' '' '' }
    } catch {}
    $svc = Get-Service -Name 'WlanSvc' -ErrorAction SilentlyContinue
    if ($isWifi -and $svc -and $svc.Status -ne 'Running') { Dg 'wlansvc' 'การตั้งค่าระบบ' 'bad' 'บริการ WLAN AutoConfig ไม่ทำงาน' 'Windows จะจัดการ Wi-Fi ไม่ได้' 'wlansvc' 'เปิดบริการ' }
    # --- ไดรเวอร์ ---
    if ($isWifi -and $a) {
        try {
            $dv = Get-NetAdapter -Name $a.Name -ErrorAction Stop
            $age = $null; if ($dv.DriverDate) { $age = [int][Math]::Floor(((Get-Date) - [datetime]$dv.DriverDate).TotalDays / 365) }
            if ($null -ne $age -and $age -ge 3) { Dg 'drvold' 'ไดรเวอร์การ์ด' 'warn' "ไดรเวอร์เก่า ($age ปี)" "รุ่น $($dv.DriverVersionString) · อัปเดตจากเว็บผู้ผลิตการ์ดมักช่วยให้หลุดน้อยลง" 'devmgmt' 'เปิด Device Manager' }
            else { Dg 'drvold' 'ไดรเวอร์การ์ด' 'ok' 'ไดรเวอร์ไม่เก่าเกินไป' "รุ่น $($dv.DriverVersionString)" '' '' }
            Dg 'drvtune' 'ไดรเวอร์การ์ด' 'warn' 'ค่าการ์ดอาจปรับให้เหมาะกว่านี้ได้' 'ตรวจในหน้า "ตั้งค่าการ์ด" ว่ามีค่าที่แนะนำสำหรับ Wi-Fi ไหม (ปิดประหยัดพลังงาน ฯลฯ) · กดดูแล้วเลือกใช้ค่าแนะนำ' 'page:driver' 'ไปหน้าตั้งค่าการ์ด'
        } catch {}
    }
    Emit 'DGEND' @()
}

function Bb-Ping([int]$sec, [string]$tag) {
    $end = [DateTime]::UtcNow.AddSeconds($sec); $ms = New-Object System.Collections.Generic.List[double]; $lost = 0; $n = 0
    $pg = New-Object Net.NetworkInformation.Ping
    while ([DateTime]::UtcNow -lt $end) {
        $n++
        try { $r = $pg.Send('1.1.1.1', 1000); if ($r.Status -eq 'Success') { $ms.Add([double]$r.RoundtripTime) } else { $lost++ } } catch { $lost++ }
        Start-Sleep -Milliseconds 200
    }
    $pg.Dispose()
    $avg = -1; $mx = -1; if ($ms.Count) { $avg = [Math]::Round(($ms | Measure-Object -Average).Average, 0); $mx = [Math]::Round(($ms | Measure-Object -Maximum).Maximum, 0) }
    return @{ avg = $avg; max = $mx; loss = [Math]::Round(100.0 * $lost / [Math]::Max(1, $n), 0) }
}
function Run-Bloat {
    $sec = 8
    Emit 'BBP' @('1', 'กำลังวัดปิงตอนเน็ตว่าง…')
    $idle = Bb-Ping 5 'idle'
    if ($idle.avg -lt 0) { Emit 'BBP' @('x', 'ออกอินเทอร์เน็ตไม่ได้ ทดสอบไม่ได้'); Emit 'BBRES' @('-1', '-1', '-1', '-1', '-1', '-1'); return }
    $dl = {
        param($sec)
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $end = [DateTime]::UtcNow.AddSeconds($sec); $buf = New-Object byte[] 65536
        while ([DateTime]::UtcNow -lt $end) {
            try { $r = [Net.WebRequest]::Create('https://speed.cloudflare.com/__down?bytes=50000000'); $r.Timeout = 5000; $st = $r.GetResponse().GetResponseStream()
                  while ([DateTime]::UtcNow -lt $end -and $st.Read($buf, 0, $buf.Length) -gt 0) { }; $st.Close() } catch { Start-Sleep -Milliseconds 300 }
        }
    }
    $ul = {
        param($sec)
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $end = [DateTime]::UtcNow.AddSeconds($sec); $data = New-Object byte[] 1048576
        while ([DateTime]::UtcNow -lt $end) {
            try { $r = [Net.WebRequest]::Create('https://speed.cloudflare.com/__up'); $r.Method = 'POST'; $r.Timeout = 8000; $r.ContentLength = $data.Length
                  $os = $r.GetRequestStream(); $os.Write($data, 0, $data.Length); $os.Close(); $r.GetResponse().Close() } catch { Start-Sleep -Milliseconds 300 }
        }
    }
    $res = @{}
    foreach ($ph in @(@('2', 'กำลังวัดปิงตอนดาวน์โหลดเต็มท่อ…', $dl, 'd'), @('3', 'กำลังวัดปิงตอนอัปโหลดเต็มท่อ…', $ul, 'u'))) {
        Emit 'BBP' @($ph[0], $ph[1])
        $jobs = @(); for ($i = 0; $i -lt 3; $i++) { $jobs += Start-Job -ScriptBlock $ph[2] -ArgumentList ($sec + 2) }
        Start-Sleep -Milliseconds 2000
        $res[$ph[3]] = Bb-Ping $sec $ph[3]
        $jobs | Stop-Job -ErrorAction SilentlyContinue; $jobs | Remove-Job -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 1200
    }
    Emit 'BBRES' @($idle.avg, $res.d.avg, $res.d.max, $res.d.loss, $res.u.avg, $res.u.max, $res.u.loss)
}
function Run-Preflight {
    try {
        $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
        $b = [int]$os.BuildNumber
        if ($b -lt 17763) { Pre 'os' 'bad' 'เวอร์ชัน Windows' "$($os.Caption) (build $b)" 'Windows รุ่นนี้เก่าเกินไป ควรใช้ Windows 10 1809 ขึ้นไป' '' }
        else { Pre 'os' 'ok' 'เวอร์ชัน Windows' "$($os.Caption) (build $b)" '' '' }
    } catch { Pre 'os' 'warn' 'เวอร์ชัน Windows' 'อ่านข้อมูลไม่ได้' '' '' }
    try {
        $adm = (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        if ($adm) { Pre 'admin' 'ok' 'สิทธิ์ผู้ดูแลระบบ' 'โปรแกรมทำงานด้วยสิทธิ์ Administrator' '' '' }
        else { Pre 'admin' 'bad' 'สิทธิ์ผู้ดูแลระบบ' 'ไม่มีสิทธิ์ Administrator' 'ปิดโปรแกรมแล้วเปิดใหม่ เลือก "ใช่" ตอน Windows ถามสิทธิ์' '' }
    } catch { Pre 'admin' 'warn' 'สิทธิ์ผู้ดูแลระบบ' 'ตรวจไม่ได้' '' '' }
    $lm = "$($ExecutionContext.SessionState.LanguageMode)"
    if ($lm -eq 'FullLanguage') { Pre 'ps' 'ok' 'PowerShell' "v$($PSVersionTable.PSVersion) ($lm)" '' '' }
    else { Pre 'ps' 'bad' 'PowerShell' "โหมด $lm" 'PowerShell ถูกจำกัดโดยนโยบายองค์กรหรือโปรแกรมความปลอดภัย โปรแกรมจะทำงานไม่ครบ' '' }
    $wv = Get-WebView2Ver
    if ($wv) { Pre 'wv2' 'ok' 'Microsoft Edge WebView2' "เวอร์ชัน $wv" '' '' } else { Pre 'wv2' 'warn' 'Microsoft Edge WebView2' 'ตรวจไม่พบในรีจิสทรี (แต่หน้าจอนี้เปิดได้ จึงมักใช้งานได้ตามปกติ)' 'ถ้าเปิดโปรแกรมแล้วมีปัญหา ให้รัน Setup.exe ใหม่แล้วติ๊กติดตั้ง WebView2' '' }
    try {
        $t = Join-Path $global:DataRoot ('_t' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null
        Set-Content -LiteralPath $t -Value 'x' -ErrorAction Stop; Remove-Item -LiteralPath $t -Force
        Pre 'data' 'ok' 'โฟลเดอร์เก็บข้อมูล' "$($global:DataRoot)" '' ''
    } catch { Pre 'data' 'bad' 'โฟลเดอร์เก็บข้อมูล' "$($global:DataRoot) เขียนไม่ได้" 'ตรวจสิทธิ์โฟลเดอร์ หรือย้ายโปรแกรมไปไว้ที่อื่น (เช่น ไม่ใช่ในโฟลเดอร์ที่ถูกล็อก)' '' }
    $w = $null; try { $w = Get-WifiAdapter } catch {}
    if ($w) { Pre 'wifi' 'ok' 'การ์ด Wi-Fi' "$($w.InterfaceDescription) · $($w.Status)" '' '' } else { Pre 'wifi' 'warn' 'การ์ด Wi-Fi' 'ไม่พบการ์ด Wi-Fi' 'ถ้าเครื่องนี้ใช้สาย LAN อย่างเดียวถือว่าปกติ' '' }
    $l = $null; try { $l = Get-LanAdapter } catch {}
    if ($l) { Pre 'lan' 'ok' 'การ์ด LAN' "$($l.InterfaceDescription) · $($l.Status)" '' '' } else { Pre 'lan' 'warn' 'การ์ด LAN' 'ไม่พบการ์ด LAN' 'ถ้าใช้ Wi-Fi อย่างเดียวถือว่าปกติ' '' }
    $ok = $false
    try { $pg = New-Object Net.NetworkInformation.Ping; $rp = $pg.Send('1.1.1.1', 2000); $ok = ($rp.Status -eq 'Success') } catch {}
    if ($ok) { Pre 'net' 'ok' 'ออกอินเทอร์เน็ต' 'ping 1.1.1.1 ได้' '' '' } else { Pre 'net' 'warn' 'ออกอินเทอร์เน็ต' 'ping 1.1.1.1 ไม่ได้' 'ตรวจว่าต่อเน็ตอยู่ (ฟีเจอร์ตรวจอัปเดตและ VPN ต้องใช้เน็ต) บางเครือข่ายบล็อก ping จึงอาจแจ้งผิดได้' '' }
    $dn = $false
    try { $a = [Net.Dns]::GetHostAddresses('github.com'); $dn = ($a.Count -gt 0) } catch {}
    if ($dn) { Pre 'dns' 'ok' 'แปลงชื่อเว็บ (DNS)' 'เข้าถึง github.com ได้' '' '' } else { Pre 'dns' 'warn' 'แปลงชื่อเว็บ (DNS)' 'หา github.com ไม่เจอ' 'ลองเปลี่ยน DNS ที่หน้า DNS ในโปรแกรมนี้' '' }
    $ov = $null; try { $ov = Find-OpenVpn } catch {}
    if ($ov) { Pre 'ovpn' 'ok' 'OpenVPN (สำหรับหน้า VPN)' "$ov" '' '' } else { Pre 'ovpn' 'warn' 'OpenVPN (สำหรับหน้า VPN)' 'ยังไม่ได้ติดตั้ง' 'กดปุ่มด้านขวาเพื่อติดตั้งตัวที่มากับโปรแกรม (ต้องใช้เฉพาะถ้าจะใช้ VPN)' 'vpn_install' }
    $adb = $null; try { $adb = Find-Adb } catch {}
    if ($adb) { Pre 'adb' 'ok' 'adb (เชื่อมต่อมือถือ)' "$adb" '' '' } else { Pre 'adb' 'warn' 'adb (เชื่อมต่อมือถือ)' 'ยังไม่ได้ติดตั้ง' 'ใช้กับหน้า "มือถือ" เท่านั้น กดติดตั้งได้เลย (ดาวน์โหลดของ Google ประมาณ 7 MB)' 'adb_install' }
    $fc = $null; try { $fc = Find-Fast } catch {}
    if ($fc) { Pre 'fastcli' 'ok' 'fast-cli (วัดความเร็วแบบ Netflix)' "$fc" '' '' } else { Pre 'fastcli' 'warn' 'fast-cli (วัดความเร็วแบบ Netflix)' 'ยังไม่ได้ติดตั้ง' 'ใช้กับหน้า "ทดสอบความเร็ว" · กดติดตั้งได้เลย (ต้องมี Node.js/winget)' 'fastcli_install' }
    $ws = Get-Service -Name 'WlanSvc' -ErrorAction SilentlyContinue
    if ($ws -and $w) { if ($ws.Status -eq 'Running') { Pre 'wlansvc' 'ok' 'บริการ WLAN AutoConfig' 'ทำงานอยู่' '' '' } else { Pre 'wlansvc' 'bad' 'บริการ WLAN AutoConfig' "สถานะ $($ws.Status)" 'Windows จะจัดการ Wi-Fi ไม่ได้' 'wlansvc' } }
    try {
        $ie = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction Stop
        if (($ie.ProxyEnable -eq 1) -or $ie.AutoConfigURL) { Pre 'proxy' 'warn' 'พร็อกซีของระบบ' "$($ie.ProxyServer) $($ie.AutoConfigURL)" 'ถ้าไม่ได้ตั้งเองอาจทำให้เน็ตช้า (ถ้าองค์กรบังคับ อย่ากดแก้)' 'proxyreset' } else { Pre 'proxy' 'ok' 'พร็อกซีของระบบ' 'ไม่ได้เปิดใช้' '' '' }
    } catch {}
    $wd = $env:WB_HOME; $wdl = $false
    if ($wd) { $wdl = (Test-Path -LiteralPath (Join-Path $wd 'lib\WinDivert.dll')) -or (Test-Path -LiteralPath (Join-Path $wd 'WinDivert.dll')) }
    if ($wdl) { Pre 'windivert' 'ok' 'WinDivert (หน้าคุมเน็ตแบบเต็ม)' 'พบไฟล์ครบ' '' '' } else { Pre 'windivert' 'warn' 'WinDivert (หน้าคุมเน็ตแบบเต็ม)' 'ไม่พบไฟล์' 'หน้าคุมเน็ตจะใช้โหมดสำรอง (ดูอย่างเดียว) · ติดตั้งโปรแกรมใหม่ด้วย Setup เพื่อให้ไฟล์ครบ' '' }
}
function Run-Report {
    $o = New-Object System.Collections.ArrayList
    function Sec($t) { [void]$o.Add(''); [void]$o.Add("=== $t ===") }
    Sec 'Windows'
    try { $os = Get-CimInstance Win32_OperatingSystem; [void]$o.Add("$($os.Caption) build $($os.BuildNumber) $($os.OSArchitecture) ภาษา $($os.OSLanguage)") } catch { [void]$o.Add("อ่านไม่ได้: $($_.Exception.Message)") }
    [void]$o.Add("PowerShell $($PSVersionTable.PSVersion) mode=$($ExecutionContext.SessionState.LanguageMode)")
    [void]$o.Add("WebView2 runtime: $(Get-WebView2Ver)")
    Sec 'ตรวจระบบ'
    $global:PreCap = New-Object System.Collections.ArrayList
    try { Run-Preflight } catch { [void]$global:PreCap.Add("ตรวจไม่สำเร็จ: $($_.Exception.Message)") }
    foreach ($l in $global:PreCap) { [void]$o.Add($l) }
    $global:PreCap = $null
    Sec 'การ์ดเครือข่าย'
    try { Get-NetAdapter -ErrorAction Stop | ForEach-Object { [void]$o.Add("$($_.Name) | $($_.Status) | $($_.LinkSpeed) | $($_.InterfaceDescription) | driver $($_.DriverVersion) $($_.DriverDate)") } } catch { [void]$o.Add("อ่านไม่ได้: $($_.Exception.Message)") }
    Sec 'DNS ที่ใช้'
    try { Get-DnsClientServerAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object { $_.ServerAddresses } | ForEach-Object { [void]$o.Add("$($_.InterfaceAlias): $($_.ServerAddresses -join ', ')") } } catch { [void]$o.Add("อ่านไม่ได้: $($_.Exception.Message)") }
    Sec 'OpenVPN'
    try { [void]$o.Add("path: $(Find-OpenVpn)") } catch {}
    try { [void]$o.Add("โปรไฟล์ VPN ที่นำเข้า: " + @(Get-ChildItem -LiteralPath (Vpn-Dir) -Filter '*.ovpn' -ErrorAction SilentlyContinue).Count) } catch {}
    Sec 'ไฟร์วอลล์/ความปลอดภัย (สรุป)'
    try { Get-NetFirewallProfile -ErrorAction Stop | ForEach-Object { [void]$o.Add("$($_.Name): enabled=$($_.Enabled)") } } catch { [void]$o.Add("อ่านไม่ได้") }
    foreach ($l in $o) { [Console]::Out.WriteLine($l) }
}
# ---------- VPN (ใช้ OpenVPN ที่ผู้ใช้ติดตั้งไว้ แต่ควบคุมจากในแอปนี้) ----------
function Vpn-Dir { $d = Join-Path $global:DataRoot 'vpn'; if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }; return $d }
function Find-OpenVpn {
    $c = @("$env:ProgramFiles\OpenVPN\bin\openvpn.exe", "${env:ProgramFiles(x86)}\OpenVPN\bin\openvpn.exe")
    try { $k = (Get-ItemProperty 'HKLM:\SOFTWARE\OpenVPN' -ErrorAction Stop).exe_path; if ($k) { $c += $k } } catch {}
    foreach ($p in $c) { if ($p -and (Test-Path -LiteralPath $p)) { return $p } }
    $g = Get-Command 'openvpn.exe' -ErrorAction SilentlyContinue
    if ($g) { return $g.Source }
    return $null
}
function Test-VpnName($n) { return ($n -match '^[A-Za-z0-9._ -]{1,40}$') }
# ตัดคำสั่งที่สั่งให้รันโปรแกรม/สคริปต์ได้ออกจากไฟล์ .ovpn แล้วรายงานสิ่งที่ตัด
function Get-VpnClean([string]$text) {
    $blocked = New-Object System.Collections.ArrayList
    $ext = New-Object System.Collections.ArrayList
    $out = New-Object System.Collections.ArrayList
    $needAuth = $false; $remote = ''; $inBlock = $false; $cipher = ''; $hasDC = $false; $comp = $false
    foreach ($raw in ($text -split "`r?`n")) {
        $l = $raw.Trim()
        if ($inBlock) { [void]$out.Add($raw); if ($l -match '^</[a-z0-9-]+>$') { $inBlock = $false }; continue }
        if ($l -match '^<[a-z0-9-]+>$') { $inBlock = $true; [void]$out.Add($raw); continue }
        if ($l -match '^(up|down|route-up|route-pre-down|ipchange|tls-verify|auth-user-pass-verify|client-connect|client-disconnect|learn-address|plugin|management\S*|script-security|log|log-append|writepid|daemon|service|config|cd|chroot|setcon|up-restart|down-pre|askpass|status|echo|http-proxy-user-pass)(\s|$)') {
            [void]$blocked.Add(($l -split '\s+')[0]); continue }
        if ($l -match '^auth-user-pass(\s|$)') { $needAuth = $true; continue }
        if ($l -match '^(ca|cert|key|pkcs12|tls-auth|tls-crypt|tls-crypt-v2|crl-verify|extra-certs|secret|dh)\s+\S+') { [void]$ext.Add(($l -split '\s+')[0]) }
        if ($l -match '^cipher\s+([A-Za-z0-9-]{3,30})\s*$') { $cipher = $Matches[1] }
        if ($l -match '^data-ciphers(\s|$)') { $hasDC = $true }
        if ($l -match '^(comp-lzo|compress)(\s|$)') { $comp = $true }
        if (-not $remote -and $l -match '^remote\s+(\S+)(\s+(\d+))?') { $remote = $Matches[1] + $(if ($Matches[3]) { ':' + $Matches[3] } else { '' }) }
        [void]$out.Add($raw)
    }
    return @{ Text = ($out -join "`r`n"); Blocked = @($blocked | Select-Object -Unique); Ext = @($ext | Select-Object -Unique); NeedAuth = $needAuth; Remote = $remote; Cipher = $cipher; HasDC = $hasDC; Comp = $comp }
}
function Vpn-Env {
    $exe = Find-OpenVpn; $ver = ''; $drv = 0
    if ($exe) { try { $ver = ((& $exe --version 2>&1 | Select-Object -First 1) -replace '\s+\[.*$', '') } catch {} }
    try { $drv = @(Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'TAP-Windows|Wintun|OpenVPN|ovpn-dco' }).Count } catch {}
    $conn = [int](Test-Path -LiteralPath "$env:ProgramFiles\OpenVPN Connect")
    Emit 'VPNENV' @($(if ($exe) { $exe } else { '' }), "$ver", $drv, $conn)
}
function Vpn-List {
    $d = Vpn-Dir
    Get-ChildItem -LiteralPath $d -Filter '*.ovpn' -File -ErrorAction SilentlyContinue | Sort-Object Name | ForEach-Object {
        $n = $_.BaseName
        if (-not (Test-VpnName $n)) { return }
        $c = Get-VpnClean (Get-Content -LiteralPath $_.FullName -Raw -Encoding UTF8)
        Emit 'VPNP' @($n, [int]$c.NeedAuth, $c.Remote, ($c.Blocked -join ','), ($c.Ext -join ','))
    }
}
function Vpn-Delete($n) {
    if (-not (Test-VpnName $n)) { throw 'ชื่อโปรไฟล์ไม่ถูกต้อง' }
    $f = Join-Path (Vpn-Dir) "$n.ovpn"
    if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force; Log "ลบโปรไฟล์ $n แล้ว" }
}
function Vpn-Geo([string]$ip) {
    $f = Join-Path (Vpn-Dir) 'geo.csv'
    $cache = @{}
    if (Test-Path -LiteralPath $f) { foreach ($l in (Get-Content -LiteralPath $f -Encoding UTF8)) { $p = $l -split "`t"; if ($p.Count -ge 3) { $cache[$p[0]] = @($p[1], $p[2]) } } }
    if ($cache.ContainsKey($ip)) { return $cache[$ip] }
    $res = @('', '')
    $o = $null
    if (-not [Net.IPAddress]::TryParse($ip, [ref]$o)) { return $res }
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $g = Invoke-RestMethod -Uri ("https://ipwho.is/" + $o.ToString() + "?fields=success,country,country_code") -TimeoutSec 6 -ErrorAction Stop
        if ($g.success) { $res = @("$($g.country_code)", "$($g.country)"); Add-Content -LiteralPath $f -Value ("$ip`t$($res[0])`t$($res[1])") -Encoding UTF8 }
    } catch {}
    return $res
}
# วัดเวลาตอบรับของเซิร์ฟเวอร์ OpenVPN แบบ UDP โดยส่งแพ็กเก็ตเริ่มต้นการเชื่อมต่อ (ใช้ได้เมื่อเซิร์ฟเวอร์ไม่บล็อกปิงและไม่ใช้ tls-auth/tls-crypt)
function Probe-OvpnUdp($ip, [int]$port) {
    $u = New-Object Net.Sockets.UdpClient
    try {
        $u.Client.ReceiveTimeout = 1500
        $u.Connect($ip, $port)
        $sid = New-Object byte[] 8; (New-Object Random).NextBytes($sid)
        $pkt = [byte[]](@(0x38) + $sid + @(0) + @(0, 0, 0, 0))
        $sw = [Diagnostics.Stopwatch]::StartNew()
        [void]$u.Send($pkt, $pkt.Length)
        $ep = New-Object Net.IPEndPoint ([Net.IPAddress]::Any, 0)
        $resp = $u.Receive([ref]$ep)
        if ($resp.Length -gt 0 -and (([int]$resp[0] -shr 3) -eq 8)) { return [int]$sw.ElapsedMilliseconds }
    } catch {} finally { $u.Close() }
    return -1
}
# จำประเทศล่าสุดของแต่ละโปรไฟล์ไว้ในไฟล์เล็กๆ ให้ฝั่ง C# (เมนูคลิกขวาถาดระบบ) อ่านไปแสดงธงได้โดยไม่ต้องรอ WebView
function Save-VpnFlag([string]$n, [string]$code) {
    if (-not $n -or -not $code) { return }
    try {
        $dir = Vpn-Dir; New-Item -ItemType Directory -Path $dir -Force | Out-Null
        $f = Join-Path $dir 'flags.tsv'
        $rows = @{}
        if (Test-Path -LiteralPath $f) { foreach ($l in (Get-Content -LiteralPath $f -Encoding UTF8)) { $p = $l -split "`t", 2; if ($p.Count -eq 2) { $rows[$p[0]] = $p[1] } } }
        $rows[$n] = $code.ToLowerInvariant()
        $out = ($rows.GetEnumerator() | ForEach-Object { "$($_.Key)`t$($_.Value)" }) -join "`r`n"
        Set-Content -Path $f -Value $out -Encoding UTF8
    } catch {}
}
function Vpn-GeoAll {
    foreach ($f in @(Get-ChildItem -LiteralPath (Vpn-Dir) -Filter '*.ovpn' -File -ErrorAction SilentlyContinue | Sort-Object Name)) {
        $n = $f.BaseName; if (-not (Test-VpnName $n)) { continue }
        $txt = Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8
        if ($txt -notmatch '(?m)^\s*remote\s+(\S+)') { continue }
        $h = $Matches[1]; $ip = $null
        try { $all = [Net.Dns]::GetHostAddresses($h); $ip = ($all | Where-Object { $_.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1); if (-not $ip) { $ip = $all | Select-Object -First 1 } } catch {}
        if (-not $ip) { continue }
        $g = Vpn-Geo $ip.ToString()
        Emit 'VPNGEO' @($n, $ip.ToString(), $g[0], $g[1])
        Save-VpnFlag $n $g[0]
    }
}
# วัดปิงไปยังเซิร์ฟเวอร์ (remote) ของแต่ละโปรไฟล์ และหาประเทศจาก IP เซิร์ฟเวอร์ (ส่งเฉพาะ IP เซิร์ฟเวอร์ ไม่ส่ง IP ของผู้ใช้)
function Vpn-Ping([string]$only) {
    $onlyList = @(); if ($only) { $onlyList = @($only -split ',' | Where-Object { Test-VpnName $_ }) }
    $files = @(Get-ChildItem -LiteralPath (Vpn-Dir) -Filter '*.ovpn' -File -ErrorAction SilentlyContinue | Sort-Object Name)
    $pg = New-Object Net.NetworkInformation.Ping
    foreach ($f in $files) {
        $n = $f.BaseName
        if (-not (Test-VpnName $n)) { continue }
        if ($onlyList -and $onlyList -notcontains $n) { continue }
        $txt = Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8
        $h = ''; $port = ''; $proto = 'udp'
        if ($txt -match '(?m)^\s*proto\s+(tcp|udp)') { $proto = $Matches[1] }
        if ($txt -match '(?m)^\s*remote\s+(\S+)(?:[ \t]+(\d+))?(?:[ \t]+(tcp|udp)\S*)?') { $h = $Matches[1]; $port = $Matches[2]; if ($Matches[3]) { $proto = $Matches[3] } }
        if (-not $h) { Emit 'VPNPING' @($n, '', -1, 100, 'none', '', ''); continue }
        $ip = $null
        try { $all = [Net.Dns]::GetHostAddresses($h); $ip = ($all | Where-Object { $_.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1); if (-not $ip) { $ip = $all | Select-Object -First 1 } } catch {}
        if (-not $ip) { Emit 'VPNPING' @($n, '', -1, 100, 'dns', '', ''); continue }
        $ms = @(); $tries = 4
        for ($i = 0; $i -lt $tries; $i++) { try { $r = $pg.Send($ip, 1500); if ($r.Status -eq 'Success') { $ms += [int]$r.RoundtripTime } } catch {} }
        $method = 'icmp'
        if ($ms.Count -eq 0 -and $proto -eq 'udp' -and $txt -notmatch '(?m)^\s*(tls-auth|tls-crypt|tls-crypt-v2)\b|<tls-(auth|crypt|crypt-v2)>') {
            $method = 'ovpn'; $tries = 3
            $pt = if ($port) { [int]$port } else { 1194 }
            for ($i = 0; $i -lt $tries; $i++) { $x = Probe-OvpnUdp $ip $pt; if ($x -ge 0) { $ms += $x } }
        }
        if ($ms.Count -eq 0 -and $port -and $proto -eq 'tcp') {
            $method = 'tcp'; $tries = 3
            for ($i = 0; $i -lt $tries; $i++) {
                $c = New-Object Net.Sockets.TcpClient
                try { $sw = [Diagnostics.Stopwatch]::StartNew(); $a = $c.BeginConnect($ip, [int]$port, $null, $null); if ($a.AsyncWaitHandle.WaitOne(2000)) { $c.EndConnect($a); $ms += [int]$sw.ElapsedMilliseconds } } catch {} finally { $c.Close() }
            }
        }
        $geo = Vpn-Geo $ip.ToString()
        $avg = if ($ms.Count) { [int][Math]::Round(($ms | Measure-Object -Average).Average) } else { -1 }
        $loss = [int][Math]::Round(100 * ($tries - $ms.Count) / $tries)
        Emit 'VPNPING' @($n, $ip.ToString(), $avg, $loss, $method, $geo[0], $geo[1])
        Save-VpnFlag $n $geo[0]
    }
}
# ---------- VPN Gate (รายชื่อเซิร์ฟเวอร์ฟรีจากมหาวิทยาลัยสึคุบะ) ----------
function Vpn-GateFetch {
    $dir = Vpn-Dir; $raw = Join-Path $dir 'vg.raw'; $text = $null; $src = 'live'; $err = ''
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
    foreach ($u in @('https://www.vpngate.net/api/iphone/', 'http://www.vpngate.net/api/iphone/')) {
        try {
            $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 30 -UserAgent 'WiFiBoosterPro' -ErrorAction Stop
            $c = $r.Content
            if ($c -is [byte[]]) { $c = [Text.Encoding]::UTF8.GetString($c) }
            if ($c -and $c.Length -gt 2000 -and $c -match 'HostName') { $text = $c; break }
        } catch { $err = $_.Exception.Message }
    }
    if ($text) { [IO.File]::WriteAllText($raw, $text, (New-Object Text.UTF8Encoding($false))) }
    elseif (Test-Path -LiteralPath $raw) { $text = [IO.File]::ReadAllText($raw, [Text.Encoding]::UTF8); $src = 'cache'; Log "⚠ เชื่อมต่อ VPN Gate ไม่ได้ ($err) ใช้รายชื่อที่เก็บไว้ครั้งก่อน" }
    else { Emit 'VGMETA' @(0, 'none', $err); Log "✘ โหลดรายชื่อ VPN Gate ไม่ได้: $err (บางประเทศ/เครือข่ายบล็อกเว็บนี้ ลองต่อ VPN อื่นก่อนหรือใช้เน็ตมือถือ)"; return }
    $rows = New-Object System.Collections.ArrayList
    foreach ($l in ($text -split "`r?`n")) {
        if (-not $l -or $l[0] -eq '*' -or $l[0] -eq '#') { continue }
        $f = $l.Split(',')
        if ($f.Count -lt 15) { continue }
        $ip = $f[1].Trim(); $cc = $f[6].Trim()
        if ($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$' -or $cc -notmatch '^[A-Z]{2}$') { continue }
        $sc = 0; [void][int64]::TryParse($f[2], [ref]$sc)
        $pg = 0; [void][int]::TryParse($f[3], [ref]$pg)
        $sp = 0; [void][int64]::TryParse($f[4], [ref]$sp)
        $ses = 0; [void][int]::TryParse($f[7], [ref]$ses)
        $up = 0; [void][int64]::TryParse($f[8], [ref]$up)
        $cn = ($f[5] -replace "[^A-Za-z .'()-]", '').Trim(); if ($cn.Length -gt 40) { $cn = $cn.Substring(0, 40) }
        $lg = ($f[11] -replace "[^A-Za-z0-9 .,_/-]", '').Trim(); if ($lg.Length -gt 40) { $lg = $lg.Substring(0, 40) }
        [void]$rows.Add([pscustomobject]@{ ip = $ip; cc = $cc; cn = $cn; ping = $pg; mbps = [math]::Round($sp / 1e6, 1); score = $sc; ses = $ses; days = [math]::Round($up / 86400000.0, 1); log = $lg })
    }
    $top = @($rows | Sort-Object score -Descending | Select-Object -First 200)
    foreach ($x in $top) { Emit 'VG' @($x.ip, $x.cc, $x.cn, $x.ping, $x.mbps, $x.score, $x.ses, $x.days, $x.log) }
    $age = ''; if ($src -eq 'cache') { try { $age = (Get-Item -LiteralPath $raw).LastWriteTime.ToString('yyyy-MM-dd HH:mm') } catch {} }
    Emit 'VGMETA' @($top.Count, $src, $age)
    Log "✔ โหลดรายชื่อ VPN Gate แล้ว $($top.Count) เซิร์ฟเวอร์"
}
function Vpn-GateAdd([string]$ips) {
    $raw = Join-Path (Vpn-Dir) 'vg.raw'
    if (-not (Test-Path -LiteralPath $raw)) { Fail 'ยังไม่ได้โหลดรายชื่อ VPN Gate'; return }
    $want = @($ips -split ',' | Where-Object { $_ -match '^\d{1,3}(\.\d{1,3}){3}$' } | Select-Object -First 30)
    $text = [IO.File]::ReadAllText($raw, [Text.Encoding]::UTF8)
    $added = 0
    foreach ($l in ($text -split "`r?`n")) {
        if (-not $l -or $l[0] -eq '*' -or $l[0] -eq '#') { continue }
        $f = $l.Split(','); if ($f.Count -lt 15) { continue }
        $ip = $f[1].Trim(); if ($want -notcontains $ip) { continue }
        $cc = $f[6].Trim(); if ($cc -notmatch '^[A-Z]{2}$') { continue }
        $name = "VG-$cc-$ip"; if (-not (Test-VpnName $name)) { continue }
        try {
            $cfg = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($f[14].Trim()))
            if ($cfg.Length -gt 262144 -or $cfg -notmatch '(?m)^\s*remote\s+') { continue }
            [IO.File]::WriteAllText((Join-Path (Vpn-Dir) "$name.ovpn"), $cfg, (New-Object Text.UTF8Encoding($false)))
            try {
                $gf = Join-Path (Vpn-Dir) 'geo.csv'
                $has = (Test-Path -LiteralPath $gf) -and (@(Get-Content -LiteralPath $gf -Encoding UTF8 | Where-Object { $_ -like "$ip`t*" }).Count -gt 0)
                if (-not $has) { $cn = ($f[5] -replace "[^A-Za-z .'()-]", '').Trim(); Add-Content -LiteralPath $gf -Value "$ip`t$cc`t$cn" -Encoding UTF8 }
            } catch {}
            Emit 'VGADDED' @($name, $ip); $added++
        } catch {}
    }
    Log "✔ เพิ่มโปรไฟล์จาก VPN Gate $added รายการ"
}
# ---------- Kill switch (ใช้ Windows Firewall) ----------
function Ks-File { Join-Path (Vpn-Dir) 'ks.json' }
function Ks-Active { Test-Path -LiteralPath (Ks-File) }
function Ks-Read { try { return (Get-Content -LiteralPath (Ks-File) -Raw -Encoding UTF8 | ConvertFrom-Json) } catch { return $null } }
function Ks-AllowIps([string[]]$ips, [string]$tag) {
    foreach ($ip in $ips) {
        if ($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { continue }
        $nm = "WBP KS allow $ip"
        if (-not (Get-NetFirewallRule -DisplayName $nm -ErrorAction SilentlyContinue)) {
            New-NetFirewallRule -DisplayName $nm -Group 'WBP-KillSwitch' -Direction Outbound -Action Allow -RemoteAddress $ip -Profile Any | Out-Null
        }
    }
}
function Ks-On([string]$srv, [string]$tun, [bool]$lan) {
    if ($srv -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { Emit 'KS' @('error', 'ไม่ทราบ IP เซิร์ฟเวอร์ VPN จึงไม่เปิด Kill switch (เพื่อไม่ให้เน็ตถูกตัดโดยไม่จำเป็น)'); return }
    $profs = @(Get-NetFirewallProfile -ErrorAction Stop)
    $off = @($profs | Where-Object { -not $_.Enabled } | ForEach-Object { $_.Name })
    if ($off.Count) { Emit 'KS' @('error', "ไฟร์วอลล์ Windows ปิดอยู่ ($($off -join ', ')) Kill switch จะไม่ทำงาน เปิดไฟร์วอลล์ก่อน"); return }
    if (-not (Ks-Active)) {
        $prev = @{}; foreach ($pf in $profs) { $prev["$($pf.Name)"] = "$($pf.DefaultOutboundAction)" }
        $obj = [pscustomobject]@{ prev = $prev; srv = $srv; time = (Get-Date).ToString('s') }
        [IO.File]::WriteAllText((Ks-File), ($obj | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false)))
    } else {
        $o = Ks-Read; if ($o) { $o.srv = $srv; [IO.File]::WriteAllText((Ks-File), ($o | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false))) }
    }
    Get-NetFirewallRule -Group 'WBP-KillSwitch' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
    $g = 'WBP-KillSwitch'
    Ks-AllowIps @($srv) ''
    if ($tun -match '^\d{1,3}(\.\d{1,3}){3}$') { New-NetFirewallRule -DisplayName 'WBP KS tunnel' -Group $g -Direction Outbound -Action Allow -LocalAddress $tun -Profile Any | Out-Null }
    New-NetFirewallRule -DisplayName 'WBP KS loopback' -Group $g -Direction Outbound -Action Allow -RemoteAddress @('127.0.0.0/8', '::1') -Profile Any | Out-Null
    New-NetFirewallRule -DisplayName 'WBP KS dhcp' -Group $g -Direction Outbound -Action Allow -Protocol UDP -RemotePort 67 -Profile Any | Out-Null
    if ($lan) {
        New-NetFirewallRule -DisplayName 'WBP KS lan' -Group $g -Direction Outbound -Action Allow -RemoteAddress @('192.168.0.0/16', '172.16.0.0/12', '169.254.0.0/16') -Profile Any | Out-Null
        # กันไม่ให้ถาม DNS กับเราท์เตอร์/ISP นอกอุโมงค์ (Block ชนะ Allow)
        $gws = @(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Where-Object { $_.NextHop -match '^\d' -and $_.NextHop -ne '0.0.0.0' } | ForEach-Object { $_.NextHop } | Select-Object -Unique)
        if ($gws.Count) {
            New-NetFirewallRule -DisplayName 'WBP KS block dns udp' -Group $g -Direction Outbound -Action Block -Protocol UDP -RemotePort @(53, 853) -RemoteAddress $gws -Profile Any | Out-Null
            New-NetFirewallRule -DisplayName 'WBP KS block dns tcp' -Group $g -Direction Outbound -Action Block -Protocol TCP -RemotePort @(53, 853) -RemoteAddress $gws -Profile Any | Out-Null
        }
    }
    Set-NetFirewallProfile -Profile Domain, Private, Public -DefaultOutboundAction Block
    Emit 'KS' @('on', "Kill switch ทำงาน: ถ้า VPN หลุด เน็ตจะถูกตัดจนกว่าจะต่อกลับหรือกดปิด")
    Log '🛡 เปิด Kill switch แล้ว'
}
function Ks-Off([bool]$quiet) {
    $o = Ks-Read
    Get-NetFirewallRule -Group 'WBP-KillSwitch' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
    foreach ($n in 'Domain', 'Private', 'Public') {
        $v = 'Allow'
        if ($o -and $o.prev) { $pv = "$($o.prev.$n)"; if ($pv -in 'Allow', 'Block', 'NotConfigured') { $v = $pv } }
        try { Set-NetFirewallProfile -Profile $n -DefaultOutboundAction $v -ErrorAction Stop } catch { try { Set-NetFirewallProfile -Profile $n -DefaultOutboundAction Allow } catch {} }
    }
    Remove-Item -LiteralPath (Ks-File) -Force -ErrorAction SilentlyContinue
    Emit 'KS' @('off', '')
    if (-not $quiet) { Log '✔ ปิด Kill switch และคืนค่าไฟร์วอลล์แล้ว' }
}
function Ks-Status { if (Ks-Active) { Emit 'KS' @('on', 'Kill switch ยังทำงานอยู่') } else { Emit 'KS' @('off', '') } }
# เปิดแอปใหม่แล้วพบว่า Kill switch ค้าง (เช่นแอปดับตอนเปิดอยู่) และไม่มี OpenVPN ทำงานอยู่ ให้คืนเน็ตให้เอง
function Vpn-GuiFix {
    # OpenVPN GUI ที่ติดมากับตัวติดตั้งเปิดเองตอนเข้า Windows แล้วเด้ง "No readable connection profiles"
    # โปรแกรมนี้ใช้ openvpn.exe โดยตรง ไม่ต้องใช้ GUI ถ้ายังไม่มีไฟล์ config ในโฟลเดอร์ของ GUI จึงปิดการเปิดอัตโนมัติให้
    $n = 0
    foreach ($d in @("$env:USERPROFILE\OpenVPN\config", "$env:ProgramFiles\OpenVPN\config")) {
        if (Test-Path -LiteralPath $d) { $n += @(Get-ChildItem -LiteralPath $d -Recurse -Include *.ovpn,*.conf -ErrorAction SilentlyContinue).Count }
    }
    if ($n -gt 0) { Emit 'VPNGUI' @('keep', "$n"); return }
    $fixed = 0
    foreach ($k in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run')) {
        try {
            $it = Get-ItemProperty -LiteralPath $k -ErrorAction Stop
            foreach ($pr in $it.PSObject.Properties) {
                if ($pr.Name -notmatch '^PS') { if (("" + $pr.Value) -match 'openvpn-gui\.exe') { Remove-ItemProperty -LiteralPath $k -Name $pr.Name -ErrorAction SilentlyContinue; $fixed++ } }
            }
        } catch {}
    }
    try { Get-Process -Name 'openvpn-gui' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue } catch {}
    Emit 'VPNGUI' @('fixed', "$fixed")
}

function Ks-Recover {
    if (-not (Ks-Active)) { Emit 'KS' @('off', ''); return }
    $running = $false; try { $running = [bool](Get-Process -Name 'openvpn' -ErrorAction SilentlyContinue) } catch {}
    if ($running) { Emit 'KS' @('on', 'Kill switch ยังทำงานอยู่'); return }
    Ks-Off $false
    Log '⚠ พบ Kill switch ค้างจากครั้งก่อน คืนค่าไฟร์วอลล์ให้แล้ว'
}
# ---------- ตรวจ DNS รั่ว ----------
function Vpn-DnsLeak {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    try { Clear-DnsClientCache } catch {}
    $res = $null
    try { $res = @(Resolve-DnsName -Name 'whoami.akamai.net' -Type A -DnsOnly -ErrorAction Stop | Where-Object { $_.Type -eq 'A' } | ForEach-Object { $_.IPAddress }) } catch {}
    if (-not $res -or $res.Count -eq 0) {
        $o = (Get-Native 'nslookup' @('whoami.akamai.net')) -join "`n"
        $m = [regex]::Matches($o, '(\d{1,3}(?:\.\d{1,3}){3})')
        if ($m.Count -ge 2) { $res = @($m[$m.Count - 1].Value) }
    }
    if (-not $res -or $res.Count -eq 0) { Emit 'DNSLEAK' @('unknown', '', '', '', '', '', 'ตรวจไม่ได้: ถามชื่อ whoami.akamai.net ไม่สำเร็จ (เน็ตหลุด หรือ DNS ถูกบล็อก)'); return }
    $rip = $res[0]
    $info = $null; $me = $null
    try { $info = Invoke-RestMethod -Uri "https://ipwho.is/${rip}?fields=success,country_code,connection" -TimeoutSec 8 -ErrorAction Stop } catch {}
    try { $me = Invoke-RestMethod -Uri 'https://ipwho.is/?fields=success,ip,country_code,connection' -TimeoutSec 8 -ErrorAction Stop } catch {}
    $rcc = ''; $risp = ''; $rasn = ''; $ecc = ''; $eisp = ''
    if ($info -and $info.success) { $rcc = "$($info.country_code)"; $risp = "$($info.connection.isp)"; $rasn = "$($info.connection.asn)" }
    if ($me -and $me.success) { $ecc = "$($me.country_code)"; $eisp = "$($me.connection.isp)" }
    $realAsn = ''; $realIsp = ''
    try { $rj = Get-Content -LiteralPath (Join-Path (Vpn-Dir) 'real.json') -Raw -Encoding UTF8 | ConvertFrom-Json; $realAsn = "$($rj.asn)"; $realIsp = "$($rj.isp)" } catch {}
    $public = $risp -match 'Google|Cloudflare|Quad9|OpenDNS|Cisco'
    $st = 'ok'; $why = "DNS ที่ตอบคือ $rip"
    if ($realAsn -and $rasn -and $realAsn -eq $rasn) { $st = 'leak'; $why = "DNS ไปออกที่ผู้ให้บริการเดิมของคุณ ($realIsp) ไม่ได้ผ่านอุโมงค์ VPN" }
    elseif (-not $realAsn -and $rcc -and $ecc -and $rcc -ne $ecc -and -not $public) { $st = 'maybe'; $why = "ประเทศของ DNS ($rcc) ไม่ตรงกับประเทศที่ออกเน็ต ($ecc) อาจรั่ว (ไม่มีข้อมูลผู้ให้บริการเดิมไว้เทียบ)" }
    elseif ($public) { $why = "ใช้ DNS สาธารณะ ($risp) ซึ่งไม่ใช่ผู้ให้บริการเน็ตเดิมของคุณ" }
    else { $why = "DNS ไม่ได้ออกที่ผู้ให้บริการเดิมของคุณ ($risp)" }
    Emit 'DNSLEAK' @($st, $rip, $rcc, $risp, $ecc, $eisp, $why)
    Log "ตรวจ DNS รั่ว: $st - $why"
}
function Run-Vpn($name) {
    $run = Join-Path (Vpn-Dir) 'run'
    if (-not (Test-Path $run)) { New-Item -ItemType Directory -Path $run -Force | Out-Null }
    $auth = Join-Path $run 'auth.txt'; $pidf = Join-Path $run 'openvpn.pid'; $log = Join-Path $run 'openvpn.log'; $cfg = Join-Path $run 'active.ovpn'
    $optf = Join-Path $run 'opts.txt'; $opt = @{ ks = '0'; nodns = '0'; lan = '1' }
    try { foreach ($ol in (Get-Content -LiteralPath $optf -Encoding ASCII -ErrorAction Stop)) { if ($ol -match '^(ks|nodns|lan)=([01])$') { $opt[$Matches[1]] = $Matches[2] } } } catch {}
    try {
        if (-not (Test-VpnName $name)) { Emit 'VPN' @('error', '', 'ชื่อโปรไฟล์ไม่ถูกต้อง'); return }
        $exe = Find-OpenVpn
        if (-not $exe) { Emit 'VPN' @('error', '', 'ไม่พบ OpenVPN ในเครื่อง ติดตั้ง OpenVPN Community ก่อน'); return }
        $src = Join-Path (Vpn-Dir) "$name.ovpn"
        if (-not (Test-Path -LiteralPath $src)) { Emit 'VPN' @('error', '', 'ไม่พบไฟล์โปรไฟล์'); return }
        $c = Get-VpnClean (Get-Content -LiteralPath $src -Raw -Encoding UTF8)
        if ($c.Ext.Count) { Emit 'VPN' @('error', '', 'ไฟล์ .ovpn นี้อ้างไฟล์ภายนอก (' + ($c.Ext -join ', ') + ') ลบโปรไฟล์แล้วนำเข้าใหม่พร้อมเลือกไฟล์ใบรับรอง/คีย์ไปด้วยกัน'); return }
        if ($c.NeedAuth -and -not (Test-Path $auth)) { Emit 'VPN' @('error', '', 'โปรไฟล์นี้ต้องใช้ชื่อผู้ใช้และรหัสผ่าน'); return }
        if ($c.Blocked.Count) { Log ('⚠ ตัดคำสั่งที่รันโปรแกรมภายนอกได้ออก: ' + ($c.Blocked -join ', ')) }
        $ksOn = Ks-Active
        $cfgText = $c.Text
        if ($ksOn) {
            # ขณะ Kill switch ทำงาน หาชื่อโฮสต์ไม่ได้ จึงเปิดช่องให้เฉพาะ IP ของเซิร์ฟเวอร์ที่โปรไฟล์นี้ใช้ แล้วแทนชื่อด้วย IP
            $lastSrv = ''; try { $lastSrv = "$((Ks-Read).srv)" } catch {}
            $remotes = @([regex]::Matches($cfgText, '(?m)^\s*remote\s+(\S+)'))
            $ipsToAllow = New-Object System.Collections.ArrayList
            foreach ($rm in $remotes) {
                $hn = $rm.Groups[1].Value
                if ($hn -match '^\d{1,3}(\.\d{1,3}){3}$') { [void]$ipsToAllow.Add($hn); continue }
                $gi = $null; try { $gi = [Net.Dns]::GetHostAddresses($hn) | Where-Object { $_.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1 } catch {}
                if ($gi) { [void]$ipsToAllow.Add($gi.ToString()); $cfgText = $cfgText -replace ('(?m)^(\s*remote\s+)' + [regex]::Escape($hn) + '(\s|$)'), ('${1}' + $gi.ToString() + '${2}') }
                elseif ($remotes.Count -eq 1 -and $lastSrv) { [void]$ipsToAllow.Add($lastSrv); $cfgText = $cfgText -replace ('(?m)^(\s*remote\s+)' + [regex]::Escape($hn) + '(\s|$)'), ('${1}' + $lastSrv + '${2}') }
            }
            if ($ipsToAllow.Count) { try { Ks-AllowIps @($ipsToAllow) '' } catch {} }
            Log '… Kill switch ทำงานอยู่ เปิดทางให้เฉพาะเซิร์ฟเวอร์ของโปรไฟล์นี้'
        } else {
            try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $rw = Invoke-RestMethod -Uri 'https://ipwho.is/?fields=success,country_code,connection' -TimeoutSec 4 -ErrorAction Stop
                if ($rw.success) { [IO.File]::WriteAllText((Join-Path (Vpn-Dir) 'real.json'), ((@{ asn = "$($rw.connection.asn)"; isp = "$($rw.connection.isp)"; cc = "$($rw.country_code)" } | ConvertTo-Json)), (New-Object Text.UTF8Encoding($false))) } } catch {}
        }
        [IO.File]::WriteAllText($cfg, $cfgText, (New-Object Text.UTF8Encoding($false)))
        Remove-Item -LiteralPath $log -Force -ErrorAction SilentlyContinue
        $a = @('--config', "`"$cfg`"", '--log', "`"$log`"", '--verb', '3', '--connect-retry-max', '5')
        if ($c.NeedAuth) { $a += @('--auth-user-pass', "`"$auth`"", '--auth-nocache') }
        # OpenVPN 2.6+ ไม่ยอมใช้รหัสแบบเก่า (เช่น AES-128-CBC) ถ้าไม่ระบุ data-ciphers ต่างจาก OpenVPN Connect ที่ยอม จึงเติมให้เพื่อให้เซิร์ฟเวอร์เก่าต่อได้
        if (-not $c.HasDC) {
            $dc = 'AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305:AES-256-CBC:AES-192-CBC:AES-128-CBC'
            if ($c.Cipher -and ($dc -split ':') -notcontains $c.Cipher) { $dc += ':' + $c.Cipher }
            $a += @('--data-ciphers', $dc)
            if ($c.Cipher) { $a += @('--data-ciphers-fallback', $c.Cipher) }
        }
        if ($c.Comp) { $a += @('--allow-compression', 'yes') }
        if ($opt.nodns -eq '1') { $a += '--block-outside-dns' }
        Emit 'VPN' @('connecting', '', "กำลังเชื่อมต่อ $name")
        $p = Start-Process -FilePath $exe -ArgumentList ($a -join ' ') -WorkingDirectory $run -WindowStyle Hidden -PassThru
        Set-Content -Path $pidf -Value $p.Id -Encoding ASCII
        $pos = 0; $ip = ''; $state = 'connecting'; $t0 = Get-Date; $lastMsg = ''; $lastErr = ''; $srvIp = ''; $srvPort = ''
        while (-not $p.HasExited) {
            Start-Sleep -Milliseconds 700
            $lines = @()
            try { $lines = @(Get-Content -LiteralPath $log -Encoding UTF8 -ErrorAction Stop) } catch {}
            for ($i = $pos; $i -lt $lines.Count; $i++) {
                $l = $lines[$i]
                if ($l -match '(DHCP IP/netmask of|net_addr_v4_add:)\s*(\d+\.\d+\.\d+\.\d+)') { $ip = $Matches[2] }
                if ($l -match '(link remote:|connection established with|Peer Connection Initiated with)\s*\[AF_INET\](\d+\.\d+\.\d+\.\d+):(\d+)') { $srvIp = $Matches[2]; $srvPort = $Matches[3] }
                if ($l -match 'Initialization Sequence Completed') {
                    $state = 'connected'
                    if ($c.NeedAuth) { Remove-Item -LiteralPath $auth -Force -ErrorAction SilentlyContinue }
                    $pub = ''; try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $pub = (Invoke-RestMethod -Uri 'https://api.ipify.org' -TimeoutSec 6).ToString().Trim() } catch {}
                    Emit 'VPN' @('connected', $ip, $pub); Log "✔ เชื่อมต่อ VPN แล้ว ($name)"
                    Emit 'VPNSRV' @($srvIp, $srvPort, $ip)
                    if ($opt.ks -eq '1') {
                        try { Ks-On $srvIp $ip ($opt.lan -eq '1') } catch { Emit 'KS' @('error', "เปิด Kill switch ไม่สำเร็จ: $($_.Exception.Message)"); try { Ks-Off $true } catch {} }
                    }
                }
                elseif ($l -match 'AUTH_FAILED') { Emit 'VPN' @('autherr', '', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'); Log '✘ VPN: ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }
                elseif ($l -match 'TLS Error: TLS key negotiation failed|TLS handshake failed') { Emit 'VPN' @('connecting', '', 'ติดต่อเซิร์ฟเวอร์ไม่ได้ (ตรวจที่อยู่/พอร์ต/ไฟร์วอลล์) กำลังลองใหม่'); Log '… VPN: ติดต่อเซิร์ฟเวอร์ไม่ได้ กำลังลองใหม่' }
                elseif ($l -match 'ERROR:|Options error|Exiting due to fatal error') {
                    $msg = ($l -replace '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\s+', '').Trim()
                    if ($msg -ne $lastMsg) { Log ('✘ VPN: ' + $msg); $lastMsg = $msg }
                    if ($msg -match 'cipher') { $lastErr = 'เซิร์ฟเวอร์ใช้รหัสแบบเก่าที่ OpenVPN ไม่ยอมรับ ดูรายละเอียดใน log'; Emit 'VPN' @('error', '', $lastErr) }
                    elseif ($msg -match 'Exiting due to fatal error' -and -not $lastErr) { $lastErr = 'เชื่อมต่อไม่สำเร็จ ดูสาเหตุใน log'; Emit 'VPN' @('error', '', $lastErr) }
                }
                elseif ($l -match 'process restarting|Connection reset|Inactivity timeout') { Emit 'VPN' @('connecting', '', 'การเชื่อมต่อหลุด กำลังต่อใหม่'); Log '… VPN หลุด กำลังต่อใหม่' }
            }
            $pos = $lines.Count
        }
        Emit 'VPN' @($(if ($state -eq 'connected') { 'ended' } else { 'error' }), '', $(if ($lastErr -and $state -ne 'connected') { $lastErr } else { "OpenVPN ปิดตัว (รหัส $($p.ExitCode))" }))
    }
    finally {
        Remove-Item -LiteralPath $auth -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $pidf -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $cfg -Force -ErrorAction SilentlyContinue
    }
}
function Lan-Info {
    $a = Get-LanAdapter
    if (-not $a) { Step 'lan' 'bad' 'พบการ์ด LAN' 'ไม่พบการ์ด LAN (Ethernet) ในเครื่องนี้'; $global:Res.fail++; return }
    Step 'lan' 'ok' 'พบการ์ด LAN' $a.InterfaceDescription; $global:Res.ok++
    if ($a.Status -ne 'Up') { Step 'lan' 'bad' 'เสียบสาย LAN' "สถานะ $($a.Status) ตรวจว่าเสียบสายแน่นทั้งสองด้าน และไฟที่พอร์ตติด"; $global:Res.fail++; return }
    Step 'lan' 'ok' 'เสียบสาย LAN' 'เชื่อมต่ออยู่'; $global:Res.ok++
    $sp = Speed-Mbps $a.LinkSpeed
    if ($sp -ge 1000) { Step 'lan' 'ok' 'ความเร็วลิงก์' "$($a.LinkSpeed)"; $global:Res.ok++ }
    elseif ($sp -gt 0) { Step 'lan' 'warn' 'ความเร็วลิงก์' "$($a.LinkSpeed) ถ้าการ์ดและเราท์เตอร์รองรับ 1 Gbps อาจเป็นเพราะสายชำรุด หัวสายไม่แน่น หรือสายต่ำกว่า Cat5e"; $global:Res.ok++ }
    if ($a.FullDuplex -eq $false) { Step 'lan' 'warn' 'Duplex' 'เป็น Half Duplex ควรเป็น Full ลองตั้ง Speed & Duplex เป็น Auto ในหน้าตั้งค่าการ์ด'; $global:Res.ok++ }
    else { Step 'lan' 'ok' 'Duplex' 'Full Duplex'; $global:Res.ok++ }
    try {
        $st = Get-NetAdapterStatistics -Name $a.Name -ErrorAction Stop
        $err = [int64]$st.ReceivedPacketErrors + [int64]$st.OutboundPacketErrors
        $drop = [int64]$st.ReceivedDiscardedPackets + [int64]$st.OutboundDiscardedPackets
        if ($err -eq 0 -and $drop -eq 0) { Step 'lan' 'ok' 'แพ็กเก็ตเสีย/ถูกทิ้ง' 'ไม่มี'; $global:Res.ok++ }
        else { Step 'lan' 'warn' 'แพ็กเก็ตเสีย/ถูกทิ้ง' "เสีย $err ถูกทิ้ง $drop (นับตั้งแต่เปิดเครื่อง) ถ้าตัวเลขสูงให้ลองเปลี่ยนสายหรือพอร์ต"; $global:Res.ok++ }
    } catch {}
    $gw = Get-GatewayOf $a
    if (-not $gw) { Step 'lan' 'bad' 'เราท์เตอร์' 'ไม่พบ Gateway ของสาย LAN (ยังไม่ได้ IP)'; $global:Res.fail++; return }
    $ms = @(); $lost = 0
    for ($i = 0; $i -lt 10; $i++) {
        $x = Test-Host $gw $null 1000
        if ($x) { $ms += $x.Ms } else { $lost++ }
        Start-Sleep -Milliseconds 150
    }
    if ($ms.Count -eq 0) { Step 'lan' 'bad' "ปิงเราท์เตอร์ $gw" 'ไม่ตอบเลย'; $global:Res.fail++; return }
    $avg = [int][Math]::Round(($ms | Measure-Object -Average).Average); $mx = ($ms | Measure-Object -Maximum).Maximum
    $st = if ($lost -eq 0 -and $avg -le 3) { 'ok' } else { 'warn' }
    Step 'lan' $st "ปิงเราท์เตอร์ $gw" "เฉลี่ย $avg ms สูงสุด $mx ms หาย $lost/10 (สาย LAN ปกติควร 1-2 ms และไม่หาย)"; $global:Res.ok++
}

function Need-Wifi {
    $a = Get-TargetAdapter
    if (-not $a) { $m = Get-LinkMode; throw $(if ($m -eq 'lan') { 'ไม่พบการ์ด LAN ในเครื่องนี้' } elseif ($m -eq 'wifi') { 'ไม่พบการ์ด Wi-Fi ในเครื่องนี้' } else { 'ไม่พบการ์ด Wi-Fi หรือ LAN ในเครื่องนี้' }) }
    return $a
}

# รอให้การ์ดกลับมาเชื่อมต่อก่อนค่อยทำงานต่อ (ใช้กับหน้า IPv4 เพราะงานพวกนี้ต้องมีการเชื่อมต่ออยู่ก่อนถึงจะมี IP ให้ตรวจ/ตั้งได้)
# ถ้าไม่มีสัญญาณอยู่แล้วตั้งแต่แรก (ไม่ใช่เพิ่งหลุด) จะไม่รอค้างนาน ปล่อยให้ฟังก์ชันถัดไปตัดสินใจเอง (ส่วนใหญ่จะข้ามอย่างสุภาพ)
function Wait-WifiLink($sec = 20) {
    $a = Need-Wifi
    if ($a.Status -eq 'Up') { return $a }
    $wd = if (Test-IsLan $a) { 'LAN' } else { 'Wi-Fi' }
    Log "… $wd ยังไม่เชื่อมต่ออยู่ตอนนี้ กำลังรอเชื่อมต่อก่อน (ไม่เกิน $sec วินาที)"
    for ($i = 0; $i -lt $sec; $i++) {
        Start-Sleep -Seconds 1
        $a = Get-TargetAdapter
        if ($a -and $a.Status -eq 'Up') { Log "✔ เชื่อมต่อ $wd กลับมาแล้ว กำลังทำต่อ"; return $a }
    }
    return Need-Wifi
}

function Wait-ProfileConnected($name, $sec = 12) {
    for ($i = 0; $i -lt $sec; $i++) {
        $w = Get-WlanState
        if ($w.Connected -and $w.Profile -eq $name) { return $w }
        Start-Sleep -Milliseconds 1000
    }
    return Get-WlanState
}

function Get-IfaceKey {
    $a = Need-Wifi
    return "HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\$($a.InterfaceGuid)"
}

# ---------- DNS / IP ----------
function Flush-Dns { Clear-DnsClientCache; Log '✔ ล้างแคช DNS แล้ว' }

function Set-Dns($servers, $label) {
    $a = Need-Wifi
    Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses $servers
    Log "✔ ตั้ง DNS = $label ($($servers -join ', ')) บน $($a.Name)"
    Flush-Dns
}

function Reset-DnsAuto {
    $a = Need-Wifi
    Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ResetServerAddresses
    Log "✔ คืนค่า DNS เป็นอัตโนมัติ (จากเราท์เตอร์/ISP) บน $($a.Name)"
    Flush-Dns
}

function Enable-Doh($ip, $template) {
    if (-not (Get-Command Add-DnsClientDohServerAddress -ErrorAction SilentlyContinue)) {
        Step 'doh' 'skip' "DoH $ip" 'ระบบนี้ไม่รองรับ DNS over HTTPS (ต้องใช้ Windows 11 หรือ Windows 10 รุ่นใหม่)'; $global:Res.skip++; return
    }
    $ex = $null
    try { $ex = Get-DnsClientDohServerAddress -ServerAddress $ip -ErrorAction Stop } catch {}
    try {
        if ($ex) { Set-DnsClientDohServerAddress -ServerAddress $ip -DohTemplate $template -AllowFallbackToUdp $true -AutoUpgrade $true -ErrorAction Stop }
        else { Add-DnsClientDohServerAddress -ServerAddress $ip -DohTemplate $template -AllowFallbackToUdp $true -AutoUpgrade $true -ErrorAction Stop }
        Step 'doh' 'ok' "DoH $ip" 'ลงทะเบียนแล้ว'; $global:Res.ok++
    } catch { Step 'doh' 'bad' "DoH $ip" $_.Exception.Message; $global:Res.fail++ }
}

function Renew-Ip {
    $a = Need-Wifi
    if ($a.Status -ne 'Up') { Step 'ip' 'skip' 'ขอ IP ใหม่' 'การ์ด Wi-Fi ยังไม่เชื่อมต่อ จึงไม่มี IP ให้ต่ออายุ'; $global:Res.skip++; return }
    $ifc = Get-NetIPInterface -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue
    if ($ifc -and $ifc.Dhcp -ne 'Enabled') { Step 'ip' 'skip' 'ขอ IP ใหม่' 'เครื่องตั้ง IP ตายตัวอยู่ (ไม่ใช้ DHCP) ใช้ปุ่ม "กลับเป็นอัตโนมัติ" ในหน้า IPv4 ก่อน'; $global:Res.skip++; return }
    Log '… ขอ IP ใหม่ (อาจหลุดสั้นๆ)'
    Run-Native 'ipconfig' @('/release', $a.Name)
    Run-Native 'ipconfig' @('/renew', $a.Name)
    $code = $global:NativeExit
    if ($code -eq 0 -and (Wait-Ipv4 $a 15)) { Step 'ip' 'ok' 'ขอ IP ใหม่'; $global:Res.ok++ }
    else { Step 'ip' 'bad' 'ขอ IP ใหม่' 'ยังไม่ได้ IP จากเราท์เตอร์'; $global:Res.fail++ }
}

function Clear-NetCaches {
    Clear-DnsClientCache
    Run-Native 'netsh' @('int', 'ip', 'delete', 'arpcache')
    Run-Native 'nbtstat' @('-R')
    Log '✔ ล้างแคช DNS / ARP / NetBIOS แล้ว'
}

function Restart-Wifi {
    $a = Need-Wifi
    $wd = if (Test-IsLan $a) { 'LAN' } else { 'Wi-Fi' }
    Log "… รีสตาร์ท $($a.Name) (รอสักครู่)"
    Restart-NetAdapter -Name $a.Name -Confirm:$false -ErrorAction Stop
    for ($i = 0; $i -lt 25; $i++) {
        Start-Sleep -Seconds 1
        if ((Get-NetAdapter -Name $a.Name).Status -eq 'Up') { break }
    }
    if ((Get-NetAdapter -Name $a.Name).Status -ne 'Up') { Step 'wifi' 'bad' "รีสตาร์ทการ์ด $wd" 'การ์ดไม่กลับมาทำงาน ลองปิด-เปิดการ์ดเอง'; $global:Res.fail++; return }
    Log "… รอเชื่อมต่อ $wd และรับ IP"
    if (Wait-Ipv4 $a 25) { Step 'wifi' 'ok' "รีสตาร์ทการ์ด $wd" 'เชื่อมต่อกลับแล้ว'; $global:Res.ok++ }
    else { Step 'wifi' 'warn' "รีสตาร์ทการ์ด $wd" 'การ์ดกลับมาแล้วแต่ยังไม่ได้ IP (ยังไม่เชื่อมต่อ) รอสักครู่หรือเชื่อมต่อเอง'; $global:Res.ok++ }
}

function Restart-WlanSvc {
    Restart-Service -Name WlanSvc -Force -ErrorAction Stop
    Step 'wlan' 'ok' 'รีสตาร์ทบริการ WLAN AutoConfig'; $global:Res.ok++
}

function Reset-Stack {
    Log '… รีเซ็ต Winsock / TCP-IP / พร็อกซี WinHTTP'
    Run-Native 'netsh' @('winsock', 'reset')
    Run-Native 'netsh' @('int', 'ip', 'reset')
    if ($global:NativeExit -ne 0) { Log 'ℹ บางรายการรีเซ็ตไม่ได้ทันที (Access is denied) เป็นเรื่องปกติ จะมีผลหลังรีสตาร์ทเครื่อง' }
    Run-Native 'netsh' @('winhttp', 'reset', 'proxy')
    Flush-Dns
    Log '✔ เสร็จแล้ว  ** ต้องรีสตาร์ทเครื่องเพื่อให้มีผล **'
}

# ---------- พลังงานการ์ด Wi-Fi ----------
$global:PwrSub = '19cbb8fa-5279-450e-9fac-8a3d5fedd0c1'
$global:PwrSet = '12bbebe6-58d6-4636-95bb-3217ef867c03'

function Get-PowerObjs {
    $a = Need-Wifi
    return @(Get-CimInstance -Namespace root\wmi -ClassName MSPower_DeviceEnable -ErrorAction SilentlyContinue | Where-Object { $_.InstanceName -like "$($a.PnPDeviceID)*" })
}
function Get-AdapterClassKey {
    $a = Need-Wifi
    $base = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e972-e325-11ce-bfc1-08002be10318}'
    foreach ($k in (Get-ChildItem $base -ErrorAction SilentlyContinue)) {
        $id = (Get-ItemProperty -Path $k.PSPath -Name NetCfgInstanceId -ErrorAction SilentlyContinue).NetCfgInstanceId
        if ($id -eq $a.InterfaceGuid) { return $k.PSPath }
    }
    return $null
}
function Set-AdapterPowerSave($enable) {
    $objs = Get-PowerObjs
    if ($objs.Count -gt 0) {
        foreach ($o in $objs) { $o.Enable = $enable; Set-CimInstance -InputObject $o -ErrorAction Stop }
        return
    }
    $k = Get-AdapterClassKey
    if (-not $k) { throw 'ไม่รองรับ: ไดรเวอร์การ์ดไม่เปิดให้ตั้งค่า Power Management' }
    if ($enable) { Remove-ItemProperty -Path $k -Name PnPCapabilities -ErrorAction SilentlyContinue }
    else { New-ItemProperty -Path $k -Name PnPCapabilities -Value 24 -PropertyType DWord -Force -ErrorAction Stop | Out-Null }
    Log '   (ตั้งผ่าน registry ของไดรเวอร์ ต้องรีสตาร์ทการ์ด Wi-Fi หรือเครื่องจึงจะมีผล)'
}

# ---------- ตั้งค่าไดรเวอร์การ์ด ----------
function Get-DriverWants {
    if (Test-IsLan (Get-TargetAdapter)) {
        return @(
            @{ N = 'Green Ethernet';             V = '^Disabled' },
            @{ N = 'Energy Efficient Ethernet';  V = '^Disabled' },
            @{ N = 'Energy-Efficient Ethernet';  V = '^Disabled' },
            @{ N = 'Advanced EEE';               V = '^Disabled' },
            @{ N = 'Ultra Low Power';            V = '^Disabled' },
            @{ N = 'Power Saving Mode';          V = '^Disabled' },
            @{ N = 'Gigabit Lite';               V = '^Disabled' },
            @{ N = 'Flow Control';               V = '^Disabled' },
            @{ N = 'Speed & Duplex';             V = 'Auto' }
        )
    }
    return @(
        @{ N = 'Roaming Aggressiveness'; V = '^(1\.\s*)?Lowest' },
        @{ N = 'Throughput Booster';     V = '^Enabled' },
        @{ N = 'U-APSD';                 V = '^Disabled' },
        @{ N = 'Transmit Power';         V = 'Highest' },
        @{ N = 'MIMO Power Save';        V = 'No SMPS' },
        @{ N = 'Packet Coalescing';      V = '^Disabled' },
        @{ N = 'Sleep on WoWLAN';        V = '^Disabled' },
        @{ N = 'Fat Channel Intolerant'; V = '^Disabled' },
        @{ N = 'Channel Width for 5';    V = 'Auto' },
        @{ N = 'Roaming Sensitivity';    V = '^(1\.\s*)?Low' },
        @{ N = 'Preferred Band';         V = 'prefer.*5|5\s*g' },
        @{ N = 'Power Sav';              V = '^(Disabled|Off|None|Max.*Perf)' },
        @{ N = 'Idle Power';             V = '^(Disabled|Off|None)' },
        @{ N = 'OFDMA';                  V = '^Enabled' },
        @{ N = 'MU-MIMO';                V = '^Enabled' },
        @{ N = 'Beamform';               V = '^Enabled' },
        @{ N = 'Wireless Mode';          V = 'ax' }
    )
}

# คืน $true ถ้ามีค่าที่ถูกเปลี่ยนจริง
function Apply-DriverRecommended([bool]$restart) {
    $a = Need-Wifi
    $props = @(Get-NetAdapterAdvancedProperty -Name $a.Name -ErrorAction SilentlyContinue)
    if ($props.Count -eq 0) { Step 'driver' 'skip' 'ตั้งค่าไดรเวอร์การ์ด' 'ไดรเวอร์การ์ดนี้ไม่เปิดตัวเลือกให้ปรับ'; $global:Res.skip++; return $false }
    $changed = 0; $match = 0
    foreach ($w in (Get-DriverWants)) {
        $p = $props | Where-Object { $_.DisplayName -like "*$($w.N)*" } | Select-Object -First 1
        if (-not $p) { continue }
        $val = $p.ValidDisplayValues | Where-Object { $_ -match $w.V } | Select-Object -First 1
        if (-not $val) { continue }
        $match++
        if ($p.DisplayValue -eq $val) { Log "• $($p.DisplayName) = $val (ตั้งไว้แล้ว)"; continue }
        try {
            Set-NetAdapterAdvancedProperty -Name $a.Name -DisplayName $p.DisplayName -DisplayValue $val -NoRestart -ErrorAction Stop
            Step 'driver' 'ok' $p.DisplayName $val; $global:Res.ok++; $changed++
        } catch { Step 'driver' 'bad' $p.DisplayName $_.Exception.Message; $global:Res.fail++ }
    }
    if ($match -eq 0) { Log 'ℹ ไดรเวอร์การ์ดนี้ไม่มีตัวเลือกที่ตรงกับค่าแนะนำ (แต่ละยี่ห้อชื่อไม่เหมือนกัน) — ไปหน้า "ตั้งค่าการ์ด" เพื่อปรับตัวเลือกที่การ์ดมีได้ทุกตัว'; $global:Res.skip++; return $false }
    if ($changed -eq 0) { Log 'ℹ ค่าไดรเวอร์ตรงกับที่แนะนำอยู่แล้ว'; return $false }
    if ($restart) { Restart-Wifi }
    return $true
}

# ---------- วินิจฉัย ----------
function Show-Conn {
    Log '== สถานะการเชื่อมต่อ Wi-Fi =='
    foreach ($l in (Get-Native 'netsh' @('wlan', 'show', 'interfaces'))) { if ($l.Trim()) { Log "   $l" } }
    Log 'เคล็ดลับ: Signal ต่ำกว่า ~60% หรือ Receive/Transmit rate ต่ำมาก = ปัญหาอยู่ที่สัญญาณ ให้ขยับเข้าใกล้เราท์เตอร์'
}

function Scan-Channels {
    Log '== สแกนเครือข่ายรอบข้าง =='
    $out = Get-Native 'netsh' @('wlan', 'show', 'networks', 'mode=bssid')
    $nets = New-Object System.Collections.ArrayList
    $ssid = ''; $bssid = ''; $sig = 0; $band = ''
    foreach ($l in $out) {
        if ($l -match '^\s*SSID\s+\d+\s*:\s*(.*?)\s*$') { $ssid = $Matches[1]; if (-not $ssid) { $ssid = '(ซ่อนชื่อ)' } }
        elseif ($l -match '^\s*BSSID\s+\d+\s*:\s*(\S+)') { $bssid = $Matches[1]; $sig = 0; $band = '' }
        elseif ($l -match '^\s*Signal\s*:\s*(\d+)') { $sig = [int]$Matches[1] }
        elseif ($l -match '^\s*Band\s*:\s*(\S+)') { $band = $Matches[1] }
        elseif ($l -match '^\s*Channel\s*:\s*(\d+)') {
            $c = [int]$Matches[1]
            $b = if ($band) { $band } elseif ($c -le 14) { '2.4' } else { '5' }
            [void]$nets.Add(@{ Ssid = $ssid; Bssid = $bssid; Sig = $sig; Ch = $c; Band = $b })
        }
    }
    if ($nets.Count -eq 0) {
        Log 'อ่านช่องสัญญาณไม่ได้ (อาจเพราะภาษาของระบบ หรือยังไม่เปิดตำแหน่งที่ตั้งของ Windows) ผลดิบ:'
        foreach ($l in $out) { if ($l.Trim()) { Log "   $l" } }
        return
    }
    $w = Get-WlanState
    Emit 'CUR' @("$($w.Ssid)", "$($w.Channel)", "$($w.Signal)")
    foreach ($n in $nets) { Emit 'NET' @($n.Ssid, $n.Bssid, $n.Sig, $n.Ch, $n.Band) }
    $others = @($nets | Where-Object { $_.Ssid -ne $w.Ssid })
    function Score($list, $c, $wide) {
        $t = 0.0
        foreach ($n in $list) { $d = [math]::Abs($n.Ch - $c); if ($d -lt $wide) { $t += ($n.Sig / 100.0) * (1 - $d / $wide) } }
        return [math]::Round($t, 2)
    }
    $n24 = @($others | Where-Object { $_.Ch -le 14 -and $_.Band -match '2' })
    $best = 1; $bs = 999
    foreach ($c in 1, 6, 11) { $sc = Score $n24 $c 5; if ($sc -lt $bs) { $bs = $sc; $best = $c } }
    $curS = ''; if ($w.Channel -and $w.Channel -le 14) { $curS = Score $n24 $w.Channel 5 }
    Emit 'CHREC' @('2.4', $best, $bs, $(if ($w.Channel -and $w.Channel -le 14) { $w.Channel } else { '' }), $curS)
    Log ("→ ย่าน 2.4GHz: แนะนำช่อง $best (รบกวนจากเครือข่ายอื่น = $bs)" + $(if ($curS -ne '') { " ตอนนี้ใช้ช่อง $($w.Channel) (= $curS)" } else { '' }))
    $n5 = @($others | Where-Object { $_.Ch -gt 14 -and $_.Band -match '5' })
    if ($n5.Count -gt 0 -or ($w.Channel -and $w.Channel -gt 14)) {
        $best5 = 36; $bs5 = 999
        foreach ($c in 36, 40, 44, 48, 149, 153, 157, 161) { $sc = Score $n5 $c 1; if ($sc -lt $bs5) { $bs5 = $sc; $best5 = $c } }
        $cur5 = ''; if ($w.Channel -and $w.Channel -gt 14) { $cur5 = Score $n5 $w.Channel 1 }
        Emit 'CHREC' @('5', $best5, $bs5, $(if ($w.Channel -and $w.Channel -gt 14) { $w.Channel } else { '' }), $cur5)
        Log "→ ย่าน 5GHz: แนะนำช่อง $best5 (เลือกจากช่องที่ไม่ต้องหลบเรดาร์)"
    }
    Log 'การเปลี่ยนช่องต้องไปตั้งที่หน้าเว็บของเราท์เตอร์ (ไม่สามารถตั้งจากคอมได้)'
}

function Test-Ping {
    $a = Need-Wifi
    $gw = $null
    try { $gw = (Get-NetIPConfiguration -InterfaceIndex $a.ifIndex).IPv4DefaultGateway.NextHop } catch {}
    $targets = @(
        @{ N = 'เราท์เตอร์ (gateway)'; H = $gw },
        @{ N = 'Cloudflare'; H = '1.1.1.1' },
        @{ N = 'Google'; H = '8.8.8.8' }
    )
    foreach ($t in $targets) {
        if (-not $t.H) { continue }
        Log "→ $($t.N) [$($t.H)]"
        $r = Get-Native 'ping' @('-n', '5', $t.H)
        foreach ($l in ($r | Select-Object -Last 3)) { if ($l.Trim()) { Log "   $l" } }
    }
    Log 'อ่านผล: ping ไปเราท์เตอร์สูง/แกว่ง = ปัญหาที่สัญญาณ Wi-Fi | ไปเราท์เตอร์ต่ำแต่ปลายทางสูง = ปัญหาที่ ISP'
}

function Test-Speed {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    $tmp = Join-Path $env:TEMP 'wb_speed.bin'
    Log '… ทดสอบดาวน์โหลด 25 MB จาก Cloudflare (หน้าต่างอาจค้างชั่วคราว)'
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Invoke-WebRequest -Uri 'https://speed.cloudflare.com/__down?bytes=25000000' -OutFile $tmp -UseBasicParsing -TimeoutSec 90
    $sw.Stop()
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    $mbps = [math]::Round((25000000 * 8 / 1000000) / $sw.Elapsed.TotalSeconds, 1)
    Log "✔ ความเร็วดาวน์โหลดประมาณ $mbps Mbps (ใช้เวลา $([math]::Round($sw.Elapsed.TotalSeconds,1)) วินาที)"
}

function Test-DnsSpeed {
    Log '== เทียบความเร็ว DNS (อาจใช้เวลา 20-40 วินาที) =='
    $domains = 'google.com', 'facebook.com', 'youtube.com', 'wikipedia.org', 'line.me', 'shopee.co.th', 'lazada.co.th', 'sanook.com'
    $servers = @(
        @{ N = 'DNS ปัจจุบัน'; S = $null },
        @{ N = 'Cloudflare 1.1.1.1'; S = '1.1.1.1' },
        @{ N = 'Google 8.8.8.8'; S = '8.8.8.8' },
        @{ N = 'Quad9 9.9.9.9'; S = '9.9.9.9' }
    )
    $res = @()
    foreach ($sv in $servers) {
        if (-not $sv.S) { Clear-DnsClientCache }
        $times = @()
        foreach ($d in $domains) {
            try {
                $t = Measure-Command {
                    if ($sv.S) { Resolve-DnsName $d -Server $sv.S -Type A -DnsOnly -ErrorAction Stop | Out-Null }
                    else { Resolve-DnsName $d -Type A -DnsOnly -NoHostsFile -ErrorAction Stop | Out-Null }
                }
                $times += $t.TotalMilliseconds
            } catch {}
        }
        if ($times.Count -gt 0) {
            $avg = [math]::Round(($times | Measure-Object -Average).Average, 0)
            $res += [pscustomobject]@{ Name = $sv.N; Avg = $avg; Ok = $times.Count }
        } else { Log "   $($sv.N): ใช้ไม่ได้/ไม่ตอบสนอง" }
    }
    foreach ($r in ($res | Sort-Object Avg)) { Log ("   {0,-22} เฉลี่ย {1,5} ms  ({2}/{3} สำเร็จ)" -f $r.Name, $r.Avg, $r.Ok, $domains.Count) }
    if ($res.Count -gt 0) { Log ("→ เร็วสุดในรอบนี้: " + (($res | Sort-Object Avg | Select-Object -First 1).Name)) }
}

function Show-Proxy {
    Log '== สถานะพร็อกซี =='
    $ie = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
    Log "   ProxyEnable=$($ie.ProxyEnable)  ProxyServer=$($ie.ProxyServer)  AutoConfigURL=$($ie.AutoConfigURL)"
    foreach ($l in (Get-Native 'netsh' @('winhttp', 'show', 'proxy'))) { if ($l.Trim()) { Log "   $l" } }
    Log 'ถ้าเห็นพร็อกซีที่ไม่ได้ตั้งเอง อาจเป็นสาเหตุที่เน็ตช้า (ถ้าอยู่ในเครือข่ายองค์กรอย่าเพิ่งลบ)'
}

function Show-AdapterInfo {
    $a = Need-Wifi
    Log '== ข้อมูลการ์ด Wi-Fi =='
    $s = Get-NetAdapter -Name $a.Name | Format-List Name, InterfaceDescription, Status, LinkSpeed, MacAddress, DriverVersionString, DriverDate | Out-String
    foreach ($l in ($s -split "`r?`n")) { if ($l.Trim()) { Log "   $l" } }
    Log 'ถ้าไดรเวอร์เก่ามาก ลองอัปเดตจากเว็บผู้ผลิต (Intel/Realtek/MediaTek หรือยี่ห้อโน้ตบุ๊ก)'
}

function Show-WlanReport {
    Log '… สร้างรายงาน WLAN (ใช้เวลาสักครู่)'
    Run-Native 'netsh' @('wlan', 'show', 'wlanreport')
    $f = 'C:\ProgramData\Microsoft\Windows\WlanReport\wlan-report-latest.html'
    if (Test-Path $f) { Start-Process $f; Log '✔ เปิดรายงานในเบราว์เซอร์แล้ว' }
}

# ---------- IPv4: ตั้งอัตโนมัติ / ตรวจ / หา IP ที่เหมาะ ----------
$global:RecIp = $null; $global:RecPrefix = 24; $global:RecGw = $null

function Get-IpClass($ip) {
    if ($ip -match '^10\.' -or $ip -match '^192\.168\.' -or $ip -match '^172\.(1[6-9]|2\d|3[01])\.') { return 'private' }
    if ($ip -match '^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.') { return 'cgnat' }
    if ($ip -match '^169\.254\.') { return 'apipa' }
    return 'public'
}

function Get-Ipv4Ctx {
    $a = Need-Wifi
    $all = @(Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue)
    $good = $all | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
    $gw = $null
    try { $gw = (Get-NetIPConfiguration -InterfaceIndex $a.ifIndex).IPv4DefaultGateway.NextHop } catch {}
    return @{ Adapter = $a; All = $all; Ip = $good; Gateway = $gw }
}

function Set-Ipv4Auto {
    $a = Need-Wifi
    Log "== ตั้ง IPv4 เป็นอัตโนมัติ (DHCP) บน $($a.Name) =="
    Set-NetIPInterface -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -Dhcp Enabled
    Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.PrefixOrigin -eq 'Manual' } | Remove-NetIPAddress -Confirm:$false
    Get-NetRoute -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Where-Object { $_.Protocol -eq 'NetMgmt' } | Remove-NetRoute -Confirm:$false
    Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ResetServerAddresses
    Log '✔ ตั้ง IP และ DNS เป็นอัตโนมัติแล้ว กำลังขอ IP ใหม่จากเราท์เตอร์…'
    Renew-Ip
    $got = $null
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Seconds 1
        $got = Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -eq 'Dhcp' }
        if ($got) { break }
    }
    if ($got) { Log '✔ ได้รับ IP จากเราท์เตอร์แล้ว' } else { Log '⚠ ยังไม่ได้ IP ภายใน 20 วินาที ลองกด "รีสตาร์ทการ์ด Wi-Fi" ในหน้าโหมดด่วน' }
}

function Check-Ipv4 {
    $c = Get-Ipv4Ctx
    $a = $c.Adapter
    Log "== ตรวจ IPv4 ของ $($a.Name) =="
    if (-not $c.Ip) {
        if ($c.All.Count -gt 0) { Log '✘ ได้ IP แบบ 169.254.x.x (APIPA) แปลว่าไม่ได้รับ IP จากเราท์เตอร์ ลองรีสตาร์ท Wi-Fi หรือเราท์เตอร์' }
        else { Log '✘ ไม่มี IPv4 (ยังไม่ได้เชื่อมต่อ Wi-Fi?)' }
        return
    }
    $ip = $c.Ip
    $cfg = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "InterfaceIndex=$($a.ifIndex)"
    $mode = if ($ip.PrefixOrigin -eq 'Dhcp') { 'อัตโนมัติ (DHCP)' } else { 'กำหนดเอง (Static)' }
    Log "   IP ของเครื่อง : $($ip.IPAddress) /$($ip.PrefixLength)   วิธีได้ IP: $mode"
    Log "   Gateway       : $($c.Gateway)"
    if ($cfg -and $cfg.DHCPEnabled) { Log "   DHCP server   : $($cfg.DHCPServer)   ต่ออายุ: $($cfg.DHCPLeaseObtained) → $($cfg.DHCPLeaseExpires)" }

    $problems = 0
    if ("$($ip.AddressState)" -eq 'Duplicate') { Log '✘ IP ซ้ำกับอุปกรณ์อื่น (IP conflict) กด "ตั้งเป็นอัตโนมัติ" เพื่อขอ IP ใหม่'; $problems++ }
    $cls = Get-IpClass $ip.IPAddress
    if ($cls -eq 'private') { Log '✔ เป็น IP ภายในบ้านตามปกติ' }
    elseif ($cls -eq 'cgnat') { Log 'ℹ เป็นช่วง 100.64.x.x (CGNAT ของผู้ให้บริการ) พบได้ในบางเครือข่าย' }
    else { Log 'ℹ ได้ IP สาธารณะตรงๆ แปลว่าอาจต่อกับโมเด็มโดยตรง ไม่ผ่านเราท์เตอร์' }
    if ($ip.PrefixOrigin -ne 'Dhcp' -and -not $c.Gateway) { Log '✘ ตั้ง IP เองแต่ไม่มี Gateway เน็ตจะออกไม่ได้'; $problems++ }

    if ($c.Gateway) {
        $txt = (Get-Native 'ping' @('-n', '5', '-w', '1000', $c.Gateway)) -join ' '
        if ($txt -match 'Lost = (\d+)') {
            $lost = [int]$Matches[1]
            $avg = $null
            if ($txt -match 'Average = (\d+)ms') { $avg = [int]$Matches[1] }
            Log "   ping เราท์เตอร์: เฉลี่ย $avg ms, หาย $lost/5"
            if ($lost -ge 1 -or ($avg -ne $null -and $avg -gt 20)) { Log '⚠ ลิงก์ไปเราท์เตอร์ไม่นิ่ง ปัญหามักอยู่ที่สัญญาณ Wi-Fi ไม่ใช่เลข IP'; $problems++ }
            else { Log '✔ ลิงก์ไปเราท์เตอร์ดี' }
        } else { Log '   (อ่านผล ping ไม่ได้ อาจเพราะภาษาของระบบ)' }
    }

    Log '… ตรวจเส้นทางออกเน็ต (หา NAT ซ้อน)'
    $hops = @()
    foreach ($l in (Get-Native 'tracert' @('-d', '-h', '3', '-w', '700', '1.1.1.1'))) {
        if ($l -match '^\s*([1-3])\s+.*?(\d{1,3}(?:\.\d{1,3}){3})\s*$') { $hops += $Matches[2] }
    }
    $priv = @($hops | Where-Object { (Get-IpClass $_) -eq 'private' }).Count
    if ($priv -ge 2) { Log '⚠ เส้นทางผ่าน IP ภายใน 2 ชั้นขึ้นไป อาจมี NAT ซ้อน (โมเด็ม + เราท์เตอร์ต่างทำ NAT) ทำให้ ping สูงขึ้นเล็กน้อยและเกมบางเกม/ฟอร์เวิร์ดพอร์ตมีปัญหา แก้ที่โมเด็มด้วยการตั้ง Bridge Mode'; $problems++ }
    else { Log '✔ ไม่พบสัญญาณ NAT ซ้อน' }

    if ($problems -eq 0) { Log 'สรุป: IP ของคุณปกติดี ใช้แบบอัตโนมัติต่อไปได้เลย' }
    else { Log "สรุป: พบข้อสังเกต $problems ข้อ ดูข้อความด้านบน" }
}

function Scan-Ipv4 {
    $c = Get-Ipv4Ctx
    if (-not $c.Ip) { Log '✘ ยังไม่มี IPv4 ที่ใช้งานได้'; return }
    $a = $c.Adapter
    $my = $c.Ip.IPAddress
    $o = $my.Split('.')
    $base = "$($o[0]).$($o[1]).$($o[2])"
    Log "== สแกนวง $base.0/24 เพื่อหา IP ที่ว่าง (ประมาณ 5-15 วินาที) =="
    $tasks = @()
    foreach ($i in 1..254) {
        $p = New-Object System.Net.NetworkInformation.Ping
        $tasks += $p.SendPingAsync("$base.$i", 800)
    }
    try { [void][System.Threading.Tasks.Task]::WaitAll([System.Threading.Tasks.Task[]]$tasks, 20000) } catch {}
    $used = New-Object 'System.Collections.Generic.HashSet[int]'
    for ($k = 0; $k -lt 254; $k++) {
        $t = $tasks[$k]
        if ($t.IsCompleted -and -not $t.IsFaulted -and -not $t.IsCanceled -and "$($t.Result.Status)" -eq 'Success') { [void]$used.Add($k + 1) }
    }
    $nb = Get-NetNeighbor -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -like "$base.*" -and ("$($_.State)" -notin 'Unreachable', 'Incomplete') }
    foreach ($n in $nb) { $v = [int]($n.IPAddress.Split('.')[3]); if ($v -ge 1 -and $v -le 254) { [void]$used.Add($v) } }
    [void]$used.Add([int]$o[3])
    if ($c.Gateway -and ($c.Gateway -like "$base.*")) { [void]$used.Add([int]($c.Gateway.Split('.')[3])) }

    Log "พบ IP ที่มีอุปกรณ์ใช้อยู่ $($used.Count) ตัว  |  ว่างประมาณ $(254 - $used.Count) ตัว"
    Log ("   ใช้อยู่: " + ((($used | Sort-Object) | ForEach-Object { "$base.$_" }) -join ', '))

    $range = 200..250
    $cands = @(foreach ($n in $range) { if (-not $used.Contains($n)) { $d = 254; foreach ($u in $used) { $x = [math]::Abs($u - $n); if ($x -lt $d) { $d = $x } }; [pscustomobject]@{ N = $n; D = $d } } })
    if ($cands.Count -eq 0) {
        $cands = @(foreach ($n in 2..254) { if (-not $used.Contains($n)) { $d = 254; foreach ($u in $used) { $x = [math]::Abs($u - $n); if ($x -lt $d) { $d = $x } }; [pscustomobject]@{ N = $n; D = $d } } })
    }
    if ($cands.Count -eq 0) { Log '✘ ไม่พบ IP ว่างในวงนี้'; return }
    $top = @($cands | Sort-Object @{ Expression = 'D'; Descending = $true }, @{ Expression = 'N'; Descending = $false } | Select-Object -First 3)
    $global:RecIp = "$base.$($top[0].N)"
    $global:RecPrefix = $c.Ip.PrefixLength
    $global:RecGw = $c.Gateway
    Log '→ IP ที่แนะนำ (อยู่ห่างจากอุปกรณ์อื่นมากที่สุด จึงโอกาสชนกับ DHCP ต่ำ):'
    foreach ($t in $top) { Log "   $base.$($t.N)   (ห่างจากอุปกรณ์ที่ใกล้สุด $($t.D) เลข)" }
    Log 'ข้อเท็จจริง: เลข IP ไม่ได้ทำให้เน็ตเร็วขึ้น ใช้ "อัตโนมัติ" ดีที่สุดสำหรับคนส่วนใหญ่'
    Log 'ใช้ IP ตายตัวเฉพาะเมื่อจำเป็น เช่น ทำเซิร์ฟเวอร์/กล้อง/ฟอร์เวิร์ดพอร์ต และตั้งนอกช่วงที่เราท์เตอร์แจก (ผมเดาช่วงแจกจากอุปกรณ์ที่พบเท่านั้น ถ้าชนกันให้กลับไปใช้อัตโนมัติ)'
}

# ---------- เครื่องมือ ----------
function Open-Regedit($key) {
    $p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Applets\Regedit'
    if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
    Set-ItemProperty -Path $p -Name LastKey -Value $key
    Start-Process regedit.exe
    Log "✔ เปิด regedit ที่ $key (ถ้า regedit เปิดอยู่แล้ว ให้ปิดแล้วกดใหม่)"
}

function Open-Gpedit {
    if (Test-Path "$env:windir\System32\gpedit.msc") { Start-Process gpedit.msc; Log '✔ เปิด gpedit.msc แล้ว' }
    else { Log 'ℹ Windows รุ่น Home ไม่มี gpedit.msc แต่โปรแกรมนี้เขียนค่านโยบายเข้า registry โดยตรง ใช้หน้า "ปรับแต่งขั้นสูง" ได้เหมือนกัน' }
}

function New-RestorePoint {
    try {
        Enable-ComputerRestore -Drive "$env:SystemDrive\" -ErrorAction SilentlyContinue
        Checkpoint-Computer -Description 'WiFi Booster' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop
        Log '✔ สร้างจุดคืนค่าระบบ (System Restore Point) แล้ว'
    } catch { Log "ℹ สร้างจุดคืนค่าไม่ได้: $($_.Exception.Message) (Windows จำกัดให้สร้างได้ 1 ครั้งต่อ 24 ชม. หรืออาจยังไม่เปิด System Protection)" }
}

function Restore-Backup {
    $last = Get-ChildItem $global:BackupRoot -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $last) { Log 'ยังไม่มีไฟล์สำรอง'; return }
    Log "== นำค่าสำรองล่าสุดกลับ: $($last.Name) =="
    foreach ($f in (Get-ChildItem $last.FullName -Filter *.reg)) {
        foreach ($l in (Get-Native 'reg.exe' @('import', $f.FullName))) { if ($l.Trim()) { Log "   $l" } }
    }
    Log 'หมายเหตุ: ค่าที่เพิ่งถูกสร้างใหม่ (ไม่เคยมีมาก่อน) จะไม่ถูกลบด้วยวิธีนี้ ให้ใช้ปุ่ม "ยกเลิก" ในหน้าปรับแต่งขั้นสูงแทน'
}

# =====================================================================
#  ระบบ Tweak (netsh / registry / group policy)
# =====================================================================
$global:Tweaks = New-Object System.Collections.ArrayList

function Add-Tweak($id, $group, $name, $risk, $desc, $reg, $apply, $revert, $check) {
    [void]$global:Tweaks.Add(@{ Id = $id; Group = $group; Name = $name; Risk = $risk; Desc = $desc; Reg = $reg; Apply = $apply; Revert = $revert; Check = $check })
}
function New-RegVal($path, $name, $val, $def) { return @{ Path = $path; Name = $name; Value = $val; Default = $def } }

function Apply-Tweak($t) {
    if ($t.Reg) {
        foreach ($r in $t.Reg) {
            if (-not (Test-Path -Path $r.Path)) { New-Item -Path $r.Path -Force -ErrorAction Stop | Out-Null }
            New-ItemProperty -Path $r.Path -Name $r.Name -Value $r.Value -PropertyType DWord -Force -ErrorAction Stop | Out-Null
        }
    }
    if ($t.Apply) { & $t.Apply }
}

function Revert-Tweak($t) {
    if ($t.Reg) {
        foreach ($r in $t.Reg) {
            if ($null -eq $r.Default) { Remove-ItemProperty -Path $r.Path -Name $r.Name -ErrorAction SilentlyContinue }
            else {
                if (-not (Test-Path -Path $r.Path)) { New-Item -Path $r.Path -Force | Out-Null }
                New-ItemProperty -Path $r.Path -Name $r.Name -Value $r.Default -PropertyType DWord -Force | Out-Null
            }
        }
    }
    if ($t.Revert) { & $t.Revert }
}

function Test-Tweak($t) {
    try {
        if ($t.Reg) {
            foreach ($r in $t.Reg) {
                $v = (Get-ItemProperty -Path $r.Path -Name $r.Name -ErrorAction Stop).($r.Name)
                if ($v -ne $r.Value) { return $false }
            }
            return $true
        }
        if ($t.Check) { return [bool](& $t.Check) }
    } catch { return $false }
    return $false
}

function Backup-Tweaks($list) {
    $dir = Join-Path $global:BackupRoot (Get-Date -Format 'yyyyMMdd-HHmmss')
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $n = 0
    foreach ($t in $list) {
        if ($t.Reg) {
            foreach ($r in $t.Reg) {
                if (Test-Path -Path $r.Path) {
                    $native = $r.Path -replace '^HKLM:\\', 'HKLM\'
                    $n++
                    $file = Join-Path $dir ("{0:D2}.reg" -f $n)
                    Get-Native 'reg.exe' @('export', $native, $file, '/y') | Out-Null
                }
            }
        }
    }
    Get-Native 'netsh' @('int', 'tcp', 'show', 'global') | Out-File (Join-Path $dir 'tcp-global.txt')
    $global:LastBackup = $dir
    Log "💾 สำรองค่าเดิมไว้ที่ $dir"
}

function Apply-One($t) {
    $why = Get-Unsupported $t
    if ($why) { Step 'tweak' 'skip' $t.Name "ไม่รองรับ: $why"; $global:Res.skip++; return }
    try {
        Apply-Tweak $t
        if (($t.Reg -or $t.Check) -and -not (Test-Tweak $t)) { Step 'tweak' 'warn' $t.Name 'สั่งแล้วแต่ยังตรวจไม่พบค่าใหม่ อาจต้องรีสตาร์ท Wi-Fi/เครื่องก่อนจึงเห็นผล' }
        else { Step 'tweak' 'ok' $t.Name }
        $global:Res.ok++
    } catch {
        $m = $_.Exception.Message
        if ($m -like 'ไม่รองรับ*') { Step 'tweak' 'skip' $t.Name $m; $global:Res.skip++ }
        else { Step 'tweak' 'bad' $t.Name $m; $global:Res.fail++ }
    }
}

function Revert-One($t) {
    try { Revert-Tweak $t; Step 'tweak' 'ok' "ยกเลิก: $($t.Name)"; $global:Res.ok++ }
    catch { Step 'tweak' 'bad' "ยกเลิก: $($t.Name)" $_.Exception.Message; $global:Res.fail++ }
}

function Apply-Ids($ids) {
    $list = @($global:Tweaks | Where-Object { $ids -contains $_.Id })
    Backup-Tweaks $list
    foreach ($t in $list) { Apply-One $t }
}

function Refresh-Tweaks {
    foreach ($t in $global:Tweaks) { Emit 'STATUS' @($t.Id, [int](Test-Tweak $t)) }
}

$TCP = 'TCP/IP (netsh)'
$ADP = 'การ์ด Wi-Fi / อะแดปเตอร์'
$REG = 'Registry (regedit)'
$GPO = 'Group Policy (gpedit)'
$SAFE = 'ปลอดภัย'; $MID = 'ปานกลาง'; $ADV = 'ขั้นสูง'

# ---------- TCP/IP ----------
Add-Tweak 'tcp_autotune' $TCP 'ปิด Receive Window Auto-Tuning' $MID 'ใช้แก้ปัญหาเมื่อโหลดช้า/ค้างผิดปกติกับเราท์เตอร์หรือไฟร์วอลล์บางรุ่น แต่ปกติควรเปิดไว้ (ปิดแล้วความเร็วโหลดสูงสุดอาจลดลง) ใช้เมื่อสงสัยว่าเป็นสาเหตุเท่านั้น' $null `
    { Run-Strict 'netsh' @('int','tcp','set','global','autotuninglevel=disabled') } `
    { Run-Strict 'netsh' @('int','tcp','set','global','autotuninglevel=normal') } `
    { (Get-Native 'netsh' @('int','tcp','show','global')) -match 'Auto-Tuning Level\s*:\s*disabled' }

Add-Tweak 'tcp_heur' $TCP 'ปิด Window Scaling Heuristics' $SAFE 'ไม่ให้ Windows ลดค่า auto-tuning เองโดยพลการ เป็นการปรับที่นิยมและความเสี่ยงต่ำ' $null `
    { Run-Strict 'netsh' @('int','tcp','set','heuristics','disabled') } `
    { Run-Strict 'netsh' @('int','tcp','set','heuristics','enabled') } `
    { (Get-Native 'netsh' @('int','tcp','show','heuristics')) -match 'heuristics\s*:\s*disabled' }

Add-Tweak 'tcp_rsc' $TCP 'ปิด Receive Segment Coalescing (RSC)' $MID 'ลดความหน่วง (latency) เหมาะกับเล่นเกม/วิดีโอคอล แลกกับ CPU ที่ทำงานเพิ่มเล็กน้อย' $null `
    { Run-Strict 'netsh' @('int','tcp','set','global','rsc=disabled') } `
    { Run-Strict 'netsh' @('int','tcp','set','global','rsc=enabled') } `
    { (Get-Native 'netsh' @('int','tcp','show','global')) -match 'Receive Segment Coalescing State\s*:\s*disabled' }

Add-Tweak 'tcp_ecn' $TCP 'เปิด ECN (Explicit Congestion Notification)' $ADV 'ลด packet loss เมื่อเครือข่ายคับคั่ง ถ้าเราท์เตอร์/ISP รองรับ แต่บางเครือข่ายอาจมีปัญหา เปิดแล้วเว็บบางแห่งไม่ติดให้ยกเลิก' $null `
    { Run-Strict 'netsh' @('int','tcp','set','global','ecncapability=enabled') } `
    { Run-Strict 'netsh' @('int','tcp','set','global','ecncapability=disabled') } `
    { (Get-Native 'netsh' @('int','tcp','show','global')) -match 'ECN Capability\s*:\s*enabled' }

Add-Tweak 'tunnels_off' $TCP 'ปิดอุโมงค์ IPv6 (Teredo / 6to4 / ISATAP)' $SAFE 'ตัวเหล่านี้ไม่จำเป็นกับคนส่วนใหญ่ ปิดแล้วลดภาระและลดโอกาสเกิดดีเลย์ตอนเชื่อมต่อ' $null `
    { Run-Strict 'netsh' @('int','teredo','set','state','disabled'); Run-Native 'netsh' @('int','6to4','set','state','disabled'); Run-Native 'netsh' @('int','isatap','set','state','disabled') } `
    { Run-Strict 'netsh' @('int','teredo','set','state','default'); Run-Native 'netsh' @('int','6to4','set','state','default'); Run-Native 'netsh' @('int','isatap','set','state','default') } `
    { (Get-Native 'netsh' @('int','teredo','show','state')) -match 'Type\s*:\s*disabled' }

# ---------- อะแดปเตอร์ ----------
Add-Tweak 'wifi_power' $ADP 'การ์ด Wi-Fi โหมดประสิทธิภาพสูงสุด (แผนพลังงาน)' $SAFE 'ปิดการประหยัดพลังงานของการ์ด Wi-Fi ในแผนพลังงานปัจจุบัน ช่วยลดอาการหน่วง/หลุดบนโน้ตบุ๊ก แลกกับแบตหมดเร็วขึ้นเล็กน้อย' $null `
    { Net-Ok 'powercfg' @('/setacvalueindex','SCHEME_CURRENT',$global:PwrSub,$global:PwrSet,'0'); Net-Ok 'powercfg' @('/setdcvalueindex','SCHEME_CURRENT',$global:PwrSub,$global:PwrSet,'0'); Net-Ok 'powercfg' @('/setactive','SCHEME_CURRENT') } `
    { Net-Ok 'powercfg' @('/setacvalueindex','SCHEME_CURRENT',$global:PwrSub,$global:PwrSet,'0'); Net-Ok 'powercfg' @('/setdcvalueindex','SCHEME_CURRENT',$global:PwrSub,$global:PwrSet,'1'); Net-Ok 'powercfg' @('/setactive','SCHEME_CURRENT') } `
    { ((Get-Native 'powercfg' @('/q','SCHEME_CURRENT',$global:PwrSub,$global:PwrSet)) -match 'Current DC Power Setting Index:\s*0x00000000') }

Add-Tweak 'adapter_power' $ADP 'ห้าม Windows ปิดการ์ด Wi-Fi เพื่อประหยัดพลังงาน' $SAFE 'เทียบเท่าการติ๊กออกที่ "Allow the computer to turn off this device to save power" ใน Device Manager แก้อาการเน็ตหลุดหลังพักเครื่อง/ช้าเป็นช่วงๆ' $null `
    { Set-AdapterPowerSave $false } `
    { Set-AdapterPowerSave $true } `
    { $o = Get-PowerObjs; if ($o.Count -gt 0) { -not ($o.Enable -contains $true) } else { $k = Get-AdapterClassKey; if (-not $k) { $false } else { (((Get-ItemProperty -Path $k -Name PnPCapabilities -ErrorAction SilentlyContinue).PnPCapabilities -band 24) -eq 24) } } }

Add-Tweak 'nagle_off' $ADP 'ปิด Nagle Algorithm (TcpAckFrequency / TCPNoDelay)' $MID 'ลด ping ในเกมและแอปที่ส่งแพ็กเก็ตเล็กถี่ๆ ตั้งค่าเฉพาะการ์ด Wi-Fi นี้ ผลกับดาวน์โหลดทั่วไปแทบไม่มี' $null `
    { $p = Get-IfaceKey; New-ItemProperty -Path $p -Name TcpAckFrequency -Value 1 -PropertyType DWord -Force | Out-Null; New-ItemProperty -Path $p -Name TCPNoDelay -Value 1 -PropertyType DWord -Force | Out-Null } `
    { $p = Get-IfaceKey; Remove-ItemProperty -Path $p -Name TcpAckFrequency -ErrorAction SilentlyContinue; Remove-ItemProperty -Path $p -Name TCPNoDelay -ErrorAction SilentlyContinue } `
    { $p = Get-IfaceKey; (Get-ItemProperty -Path $p -Name TCPNoDelay -ErrorAction Stop).TCPNoDelay -eq 1 }

Add-Tweak 'lso_off' $ADP 'ปิด Large Send Offload (LSO)' $MID 'บางไดรเวอร์ Wi-Fi มีบั๊กกับ LSO ทำให้เน็ตสะดุด/ช้าเป็นช่วงๆ ปิดแล้วมักเสถียรขึ้น' $null `
    { $a = Need-Wifi; Disable-NetAdapterLso -Name $a.Name -ErrorAction Stop } `
    { $a = Need-Wifi; Enable-NetAdapterLso -Name $a.Name -ErrorAction Stop } `
    { $a = Need-Wifi; $l = Get-NetAdapterLso -Name $a.Name -ErrorAction Stop; (-not $l.IPv4Enabled) -and (-not $l.IPv6Enabled) }

Add-Tweak 'ipv6_off' $ADP 'ปิด IPv6 บนการ์ดที่ใช้งาน' $ADV 'แก้ปัญหากรณีเครือข่ายมี IPv6 ที่เสีย ทำให้เว็บโหลดช้า/ค้างช่วงแรก แต่บริการบางตัวใช้ IPv6 อยู่ ปิดเฉพาะเมื่อสงสัยว่าเป็นสาเหตุ' $null `
    { $a = Need-Wifi; Disable-NetAdapterBinding -Name $a.Name -ComponentID ms_tcpip6 -ErrorAction Stop } `
    { $a = Need-Wifi; Enable-NetAdapterBinding -Name $a.Name -ComponentID ms_tcpip6 -ErrorAction Stop } `
    { $a = Need-Wifi; -not (Get-NetAdapterBinding -Name $a.Name -ComponentID ms_tcpip6).Enabled }

Add-Tweak 'netbios_off' $ADP 'ปิด NetBIOS over TCP/IP บนการ์ดที่ใช้งาน' $MID 'ลดแพ็กเก็ตกระจายและความล่าช้าตอนแปลงชื่อ แต่ถ้าใช้แชร์ไฟล์/เครื่องพิมพ์แบบเก่าในวงแลน อาจหาเครื่องไม่เจอ' $null `
    { $a = Need-Wifi; $c = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "InterfaceIndex=$($a.ifIndex)"; Invoke-CimMethod -InputObject $c -MethodName SetTcpipNetbios -Arguments @{ TcpipNetbiosOptions = [uint32]2 } | Out-Null } `
    { $a = Need-Wifi; $c = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "InterfaceIndex=$($a.ifIndex)"; Invoke-CimMethod -InputObject $c -MethodName SetTcpipNetbios -Arguments @{ TcpipNetbiosOptions = [uint32]0 } | Out-Null } `
    { $a = Need-Wifi; (Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "InterfaceIndex=$($a.ifIndex)").TcpipNetbiosOptions -eq 2 }

# ---------- Registry ----------
$MM = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Multimedia\SystemProfile'
Add-Tweak 'net_throttle' $REG 'ปิด Network Throttling (NetworkThrottlingIndex)' $MID 'ค่าเริ่มต้นของ Windows จำกัดการรับแพ็กเก็ตเพื่อช่วยงานมัลติมีเดียไม่ให้สะดุด ปิดแล้วเหมาะกับเกม/ดาวน์โหลด (ผลจริงมักน้อยบนเครื่องรุ่นใหม่)' @((New-RegVal $MM 'NetworkThrottlingIndex' -1 10)) $null $null $null
Add-Tweak 'sys_resp' $REG 'SystemResponsiveness = 0' $MID 'ให้โปรแกรมเบื้องหน้า (เช่นเกม) ได้ทรัพยากรมากขึ้นเมื่อเทียบกับงานเบื้องหลัง (ผลน้อย ปรับเพื่อความเต็มที่เท่านั้น)' @((New-RegVal $MM 'SystemResponsiveness' 0 20)) $null $null $null
Add-Tweak 'dns_neg' $REG 'ไม่แคชผลค้นหา DNS ที่ล้มเหลว (MaxNegativeCacheTtl = 0)' $SAFE 'ถ้า DNS ล้มเหลวชั่วคราว Windows จะจำว่าเว็บนั้นเข้าไม่ได้นานถึง 15 นาที ตั้งเป็น 0 ทำให้ลองใหม่ได้ทันที' @((New-RegVal 'HKLM:\SYSTEM\CurrentControlSet\Services\Dnscache\Parameters' 'MaxNegativeCacheTtl' 0 $null)) $null $null $null
Add-Tweak 'wifi_sense' $REG 'ปิดการเชื่อมต่อ Wi-Fi ที่แนะนำ/ฮอตสปอตเปิดอัตโนมัติ' $SAFE 'ป้องกันไม่ให้เครื่องไปจับ Wi-Fi สาธารณะที่ช้าแทนเครือข่ายหลัก' @((New-RegVal 'HKLM:\SOFTWARE\Microsoft\WcmSvc\wifinetworkmanager\config' 'AutoConnectAllowedOEM' 0 $null)) $null $null $null

# ---------- Group Policy ----------
$DO = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DeliveryOptimization'
Add-Tweak 'psched' $GPO 'QoS: Limit reservable bandwidth = 0%' $SAFE 'นโยบายยอดนิยมที่ในทางปฏิบัติ Windows ไม่ได้กันแบนด์วิดท์ 20% ไว้อยู่แล้ว (ตำนานที่แพร่หลาย) ผลแทบไม่มี แต่ไม่เป็นอันตราย' @((New-RegVal 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Psched' 'NonBestEffortLimit' 0 $null)) $null $null $null
Add-Tweak 'do_p2p' $GPO 'Delivery Optimization: ปิดการแชร์อัปเดตให้เครื่องอื่น (HTTP only)' $SAFE 'ไม่ให้ Windows ใช้เน็ตของคุณส่งไฟล์อัปเดตให้คนอื่น ลดการใช้อัปโหลดเบื้องหลังได้จริง' @((New-RegVal $DO 'DODownloadMode' 0 $null)) $null $null $null
Add-Tweak 'do_bw' $GPO 'Delivery Optimization: จำกัด Windows Update ไม่เกิน 30% (พื้นหลัง) / 50% (เบื้องหน้า)' $SAFE 'ไม่ให้การอัปเดต Windows/Store กินเน็ตจนเครื่องอื่นหรือการใช้งานของคุณช้า' @((New-RegVal $DO 'DOPercentageMaxBackgroundBandwidth' 30 $null), (New-RegVal $DO 'DOPercentageMaxForegroundBandwidth' 50 $null)) $null $null $null
Add-Tweak 'bg_apps' $GPO 'ห้ามแอป Store ทำงานเบื้องหลัง' $MID 'ลดการใช้เน็ตเบื้องหลัง แต่แอปบางตัวอาจไม่แจ้งเตือนเมื่อไม่ได้เปิดอยู่' @((New-RegVal 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\AppPrivacy' 'LetAppsRunInBackground' 2 $null)) $null $null $null
Add-Tweak 'store_auto' $GPO 'ปิดการอัปเดตแอป Microsoft Store อัตโนมัติ' $MID 'ลดการดาวน์โหลดเบื้องหลัง ต้องไปกดอัปเดตแอปเองเป็นระยะ' @((New-RegVal 'HKLM:\SOFTWARE\Policies\Microsoft\WindowsStore' 'AutoDownload' 2 $null)) $null $null $null
Add-Tweak 'onedrive_off' $GPO 'ปิดการซิงก์ไฟล์ OneDrive' $MID 'หยุด OneDrive ซิงก์ที่กินเน็ต แต่ไฟล์จะไม่ถูกสำรองขึ้นคลาวด์ ใช้ชั่วคราวหรือถ้าไม่ได้ใช้' @((New-RegVal 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\OneDrive' 'DisableFileSyncNGSC' 1 $null)) $null $null $null
Add-Tweak 'maps_off' $GPO 'ปิดการดาวน์โหลด/อัปเดตแผนที่ออฟไลน์อัตโนมัติ' $SAFE 'ประหยัดเน็ตเบื้องหลังเล็กน้อย' @((New-RegVal 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Maps' 'AutoDownloadAndUpdateMapData' 0 $null)) $null $null $null
Add-Tweak 'llmnr_off' $GPO 'ปิด LLMNR (Multicast name resolution)' $SAFE 'ลดดีเลย์ตอนแปลงชื่อเมื่อ DNS ตอบช้า และเพิ่มความปลอดภัยบนเครือข่ายสาธารณะ' @((New-RegVal 'HKLM:\SOFTWARE\Policies\Microsoft\Windows NT\DNSClient' 'EnableMulticast' 0 $null)) $null $null $null

# =====================================================================
#  ชุดโหมด (Preset)
# =====================================================================
$global:PresetBalanced = @('wifi_power', 'do_p2p', 'llmnr_off', 'netbios_off', 'dns_neg', 'wifi_sense', 'tunnels_off')
$global:PresetGame     = @('nagle_off', 'net_throttle', 'sys_resp', 'tcp_rsc', 'tcp_heur', 'wifi_power', 'adapter_power', 'do_bw', 'netbios_off', 'llmnr_off', 'dns_neg')
$global:PresetStable   = @('lso_off', 'adapter_power', 'wifi_power', 'tunnels_off', 'dns_neg')
$global:PresetSave     = @('do_p2p', 'do_bw', 'bg_apps', 'store_auto', 'onedrive_off', 'maps_off')

function Revert-All {
    Log '== ยกเลิกการปรับแต่งทั้งหมดที่ใช้อยู่ =='
    $n = 0
    foreach ($t in $global:Tweaks) {
        if (Test-Tweak $t) {
            Revert-One $t; $n++
        }
    }
    try { Reset-DnsAuto } catch {}
    Log "เสร็จแล้ว (ยกเลิก $n รายการ)"
    Refresh-Tweaks
}

# =====================================================================
#  ตรวจว่าเครื่องนี้รองรับอะไรบ้าง (Probes) — คืนค่า $null = รองรับ, ข้อความ = เหตุผลที่ไม่รองรับ
# =====================================================================
$global:Probes = @{}
function Netsh-Ok($a) { $o = Get-Native 'netsh' $a; return (($global:NativeExit -eq 0) -and (($o -join '').Trim().Length -gt 0)) }
$global:Probes['tcp_autotune'] = { if (-not (Netsh-Ok @('int','tcp','show','global'))) { 'อ่านค่า TCP ของ Windows ไม่ได้' } }
$global:Probes['tcp_heur']     = { if (-not (Netsh-Ok @('int','tcp','show','heuristics'))) { 'Windows รุ่นนี้ไม่มีตัวเลือก heuristics' } }
$global:Probes['tcp_rsc']      = { if (-not (Netsh-Ok @('int','tcp','show','global'))) { 'อ่านค่า TCP ของ Windows ไม่ได้' } }
$global:Probes['tcp_ecn']      = { if (-not (Netsh-Ok @('int','tcp','show','global'))) { 'อ่านค่า TCP ของ Windows ไม่ได้' } }
$global:Probes['tunnels_off']  = { if (-not (Netsh-Ok @('int','teredo','show','state'))) { 'Windows รุ่นนี้ไม่มี Teredo' } }
$global:Probes['wifi_power']   = {
    if (Test-IsLan (Get-TargetAdapter)) { return 'ใช้กับ Wi-Fi เท่านั้น (ตอนนี้ใช้สาย LAN)' }
    $o = Get-Native 'powercfg' @('/q', 'SCHEME_CURRENT', $global:PwrSub, $global:PwrSet)
    if ($global:NativeExit -ne 0 -or -not (($o -join ' ') -match 'Power Setting Index')) { 'แผนพลังงานของเครื่องนี้ไม่มีตัวเลือก Wireless Adapter Settings (เครื่องแบบ Modern Standby มักเป็นแบบนี้)' }
}
$global:Probes['adapter_power'] = { if (((Get-PowerObjs).Count -eq 0) -and (-not (Get-AdapterClassKey))) { 'ไดรเวอร์การ์ดไม่เปิดให้ตั้งค่า Power Management' } }
$global:Probes['lso_off'] = {
    $a = Need-Wifi
    $l = $null
    try { $l = Get-NetAdapterLso -Name $a.Name -ErrorAction Stop } catch {}
    if (-not $l) { 'การ์ด Wi-Fi นี้ไม่มีฟีเจอร์ LSO ให้ปรับ' }
}
$global:Probes['ipv6_off'] = {
    $a = Need-Wifi
    if (-not (Get-NetAdapterBinding -Name $a.Name -ComponentID ms_tcpip6 -ErrorAction SilentlyContinue)) { 'ไม่พบ IPv6 บนการ์ดนี้' }
}
$global:Probes['nagle_off'] = { if (-not (Test-Path (Get-IfaceKey))) { 'ไม่พบคีย์ TCP/IP ของการ์ดนี้' } }
$global:Probes['netbios_off'] = {
    $a = Need-Wifi
    if (-not (Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "InterfaceIndex=$($a.ifIndex)" -ErrorAction SilentlyContinue)) { 'อ่านค่า NetBIOS ของการ์ดไม่ได้' }
}

function Get-Unsupported($t) {
    $p = $global:Probes[$t.Id]
    if (-not $p) { return $null }
    try { $r = & $p; if ($r) { return "$r" } } catch { return "$($_.Exception.Message)" }
    return $null
}

function Send-Support {
    foreach ($t in $global:Tweaks) {
        $why = Get-Unsupported $t
        Emit 'SUPPORT' @($t.Id, $(if ($why) { 0 } else { 1 }), $why)
    }
}

function Send-Caps {
    $a = Get-TargetAdapter
    Emit 'CAP' @('wifi', [int][bool]$a, $(if ($a) { $a.InterfaceDescription } else { 'ไม่พบการ์ดเครือข่ายที่เลือก (Wi-Fi หรือ LAN)' }))
    if (Test-IsLan $a) { Emit 'CAP' @('wlan', 1, '') }
    else {
        $wl = Get-Native 'netsh' @('wlan', 'show', 'interfaces')
        Emit 'CAP' @('wlan', [int]($global:NativeExit -eq 0), $(if ($global:NativeExit -eq 0) { '' } else { 'บริการ WLAN AutoConfig ไม่ทำงาน' }))
    }
    Send-Link
    $doh = [bool](Get-Command Add-DnsClientDohServerAddress -ErrorAction SilentlyContinue)
    Emit 'CAP' @('doh', [int]$doh, $(if ($doh) { '' } else { 'ต้องใช้ Windows 11 หรือ Windows 10 รุ่นใหม่' }))
    $n = 0
    if ($a) { try { $n = @(Get-NetAdapterAdvancedProperty -Name $a.Name -ErrorAction Stop).Count } catch {} }
    Emit 'CAP' @('driver', [int]($n -gt 0), $(if ($n -gt 0) { "$n ตัวเลือก" } else { 'ไดรเวอร์การ์ดนี้ไม่เปิดตัวเลือกให้ปรับ' }))
    $tc = [bool](Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue)
    Emit 'CAP' @('conn', [int]$tc, $(if ($tc) { '' } else { 'ไม่มีคำสั่งดูการเชื่อมต่อ' }))
    $dhcp = $false
    if ($a) { try { $dhcp = ((Get-NetIPInterface -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction Stop).Dhcp -eq 'Enabled') } catch {} }
    Emit 'CAP' @('dhcp', [int]$dhcp, $(if ($dhcp) { 'อัตโนมัติ (DHCP)' } else { 'ตั้ง IP ตายตัวอยู่' }))
    $adb = Find-Adb
    Emit 'CAP' @('adb', [int][bool]$adb, $(if ($adb) { $adb } else { 'ไม่พบ adb.exe' }))
    Emit 'CAP' @('home', 1, "$env:WB_HOME")
}

# สถานะที่ใช้ในเช็คลิสต์ (นอกเหนือจาก tweak)
function Send-Checks {
    $dnsOk = 0
    try {
        $a = Get-TargetAdapter
        if ($a) {
            $s = @((Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction Stop).ServerAddresses)
            if ($s -contains '1.1.1.1') { $dnsOk = 1 }
        }
    } catch {}
    Emit 'CHK' @('dns', $dnsOk)
    $drv = 0
    try {
        $a = Get-TargetAdapter
        if ($a) {
            $props = @(Get-NetAdapterAdvancedProperty -Name $a.Name -ErrorAction Stop)
            $hits = 0; $good = 0
            foreach ($w in (Get-DriverWants)) {
                $p = $props | Where-Object { $_.DisplayName -like "*$($w.N)*" } | Select-Object -First 1
                if (-not $p) { continue }
                $val = $p.ValidDisplayValues | Where-Object { $_ -match $w.V } | Select-Object -First 1
                if ($val) { $hits++; if ($p.DisplayValue -eq $val) { $good++ } }
            }
            if ($hits -eq 0) { $drv = -1 } elseif ($good -eq $hits) { $drv = 1 }
        }
    } catch { $drv = -1 }
    Emit 'CHK' @('driver', $drv)
    $wd = Test-Path (Join-Path $global:DataRoot 'watchdog.on')
    Emit 'CHK' @('watchdog', [int]$wd)
    Emit 'CHK' @('monitor', [int](Test-Path (Join-Path $global:DataRoot 'monitor.on')))
}

# =====================================================================
#  Wi-Fi Watchdog: ดูแลการเชื่อมต่อ ถ้าหลุดจะพยายามต่อใหม่ให้ทันที
# =====================================================================
function Wd($state, $msg) { Emit 'WD' @($state, $msg) }

function Get-WlanState {
    $r = @{ Connected = $false; Profile = $null; Ssid = $null; Signal = $null; Channel = $null }
    $o = Get-Native 'netsh' @('wlan', 'show', 'interfaces')
    if ($global:NativeExit -ne 0) { return $r }
    foreach ($l in $o) {
        if ($l -match '^\s*State\s*:\s*(.+?)\s*$') { $r.Connected = ($Matches[1] -match '^connected$') }
        elseif ($l -match '^\s*Profile\s*:\s*(.+?)\s*$') { $r.Profile = $Matches[1] }
        elseif ($l -match '^\s*SSID\s*:\s*(.+?)\s*$') { $r.Ssid = $Matches[1] }
        elseif ($l -match '^\s*Signal\s*:\s*(\d+)%') { $r.Signal = [int]$Matches[1] }
        elseif ($l -match '^\s*Channel\s*:\s*(\d+)') { $r.Channel = [int]$Matches[1] }
    }
    return $r
}

function Get-GatewayOf($a) {
    try { return (Get-NetIPConfiguration -InterfaceIndex $a.ifIndex -ErrorAction Stop).IPv4DefaultGateway.NextHop } catch { return $null }
}

function Run-Watchdog($interval) {
    # baseline = เพดานเวลาตรวจซ้ำตามปกติ (ตรวจสำรองเผื่อเน็ตหลุดแบบที่ Windows ไม่แจ้งเหตุการณ์ เช่น ต่อเราท์เตอร์ได้แต่ออกเน็ตไม่ได้)
    # การตอบสนองหลักมาจากเหตุการณ์เปลี่ยนแปลงเครือข่ายของ Windows ทำให้ตรวจทันทีที่หลุด ไม่ต้องวนถี่ๆ ประหยัดแรม/ซีพียู
    $iv = 30
    if ($interval -match '^\d+$') { $iv = [Math]::Min(120, [Math]::Max(20, [int]$interval)) }
    Log "🛡 Watchdog เริ่มทำงาน (ตอบสนองทันทีเมื่อเน็ตหลุด + ตรวจสำรองทุก $iv วินาที)"
    Wd 'start' "ตอบสนองทันทีเมื่อหลุด (ตรวจสำรองทุก $iv วิ)"
    $targetFile = Join-Path $global:DataRoot 'wifi-target.txt'
    $wake = New-Object System.Threading.ManualResetEventSlim($false)
    $onChange = { try { $wake.Set() } catch {} }
    try {
        [System.Net.NetworkInformation.NetworkChange]::add_NetworkAddressChanged($onChange)
        [System.Net.NetworkInformation.NetworkChange]::add_NetworkAvailabilityChanged({ param($s, $e) try { $wake.Set() } catch {} })
    } catch { Log "🛡 ไม่สามารถฟังเหตุการณ์เปลี่ยนแปลงเครือข่ายได้ จะใช้การตรวจตามรอบแทน: $($_.Exception.Message)" }
    $lastProfile = $null; $bad = 0; $level = 0; $prev = ''; $lastSp = 0
    while ($true) {
        $state = 'ok'; $msg = 'เชื่อมต่อปกติ'
        try {
            $a = Get-TargetAdapter
            if (-not $a) { $state = 'noadapter'; $msg = 'ไม่พบการ์ดเครือข่าย'; $bad = 0 }
            else {
                $isLan = Test-IsLan $a
                $w = if ($isLan) { @{ Connected = ($a.Status -eq 'Up'); Profile = $null; Ssid = 'สาย LAN'; Signal = $null } } else { Get-WlanState }
                if ($w.Profile) { $lastProfile = $w.Profile }
                if ($isLan -and $a.Status -eq 'Up') {
                    $sp = Speed-Mbps $a.LinkSpeed
                    if ($lastSp -gt 0 -and $sp -gt 0 -and $sp -lt $lastSp) {
                        Log "🛡 ความเร็วลิงก์ LAN ตกจาก $lastSp เหลือ $sp Mbps (ตรวจสาย/หัวสาย) ลองรีสตาร์ทการ์ดเพื่อต่อรองความเร็วใหม่"
                        Wd 'fixing' 'รีสตาร์ทการ์ด LAN (ความเร็วตก)'
                        try { Restart-NetAdapter -Name $a.Name -Confirm:$false -ErrorAction Stop; Start-Sleep -Seconds 8 } catch {}
                        $sp = Speed-Mbps (Get-NetAdapter -Name $a.Name -ErrorAction SilentlyContinue).LinkSpeed
                    }
                    if ($sp -gt 0) { $lastSp = $sp }
                }
                $gw = Get-GatewayOf $a
                $gwOk = $false; $netOk = $false
                if ($w.Connected -and $a.Status -eq 'Up') {
                    if ($gw) { $gwOk = (Test-Reach $gw 1500) }
                    $netOk = (Test-Reach '1.1.1.1' 1500) -or (Test-Reach '8.8.8.8' 1500)
                    if (-not $gwOk -and $gw) { $gwOk = (Test-Reach $gw 2500) }
                }
                if ($w.Connected -and $netOk) { $state = 'ok'; $msg = "เชื่อมต่อปกติ ($($w.Ssid))"; $bad = 0; $level = 0 }
                elseif ($w.Connected -and $gwOk -and -not $netOk) { $state = 'isp'; $msg = 'ต่อเราท์เตอร์ได้ แต่ออกอินเทอร์เน็ตไม่ได้ (อาจเป็นที่ผู้ให้บริการ)'; $bad++ }
                else { $state = 'down'; $msg = $(if ($isLan) { 'สาย LAN หลุดหรือเน็ตใช้ไม่ได้' } else { 'หลุดจาก Wi-Fi หรือเน็ตใช้ไม่ได้' }); $bad++ }
            }
        } catch { $state = 'error'; $msg = $_.Exception.Message }

        if ($state -ne $prev) { Wd $state $msg; if ($state -ne 'ok' -or $prev) { Log "🛡 $msg" }; $prev = $state }

        if ($state -in 'down', 'isp' -and $bad -ge 2) {
            $level++
            try {
                $a = Need-Wifi
                if ($state -eq 'isp') {
                    if ($level -le 2) { Wd 'fixing' 'ขอ IP ใหม่ + ล้าง DNS'; Log '🛡 ลองขอ IP ใหม่และล้างแคช DNS'; Get-Native 'ipconfig' @('/renew', $a.Name) | Out-Null; Clear-DnsClientCache }
                }
                elseif (Test-IsLan $a) {
                    if ($a.Status -ne 'Up') {
                        if ($level -ge 2) {
                            Wd 'fixing' 'เปิดการ์ด LAN ใหม่'; Log '🛡 เปิดการ์ด LAN ใหม่ (ถ้ายังไม่ได้ ให้ตรวจว่าเสียบสายแน่น)'
                            try { Enable-NetAdapter -Name $a.Name -Confirm:$false -ErrorAction Stop } catch { Restart-NetAdapter -Name $a.Name -Confirm:$false -ErrorAction SilentlyContinue }
                            Start-Sleep -Seconds 6
                        }
                        else { Log '🛡 สาย LAN ไม่เชื่อมต่อ ตรวจสายและพอร์ตเราท์เตอร์' }
                    }
                    else {
                        if ($level -ge 3) { Wd 'fixing' 'รีสตาร์ทการ์ด LAN'; Log '🛡 รีสตาร์ทการ์ด LAN'; Restart-NetAdapter -Name $a.Name -Confirm:$false -ErrorAction SilentlyContinue; Start-Sleep -Seconds 6 }
                        Wd 'fixing' 'ขอ IP ใหม่ + ล้าง DNS'; Log '🛡 ขอ IP ใหม่และล้างแคช DNS'
                        Get-Native 'ipconfig' @('/renew', $a.Name) | Out-Null; Clear-DnsClientCache
                    }
                }
                else {
                    $prof = $null
                    if (Test-Path -LiteralPath $targetFile) { try { $prof = (Get-Content -LiteralPath $targetFile -Raw -ErrorAction Stop).Trim() } catch {} }
                    if (-not $prof) { $prof = $lastProfile }
                    if (-not $prof) { foreach ($l in (Get-Native 'netsh' @('wlan', 'show', 'profiles'))) { if ($l -match ':\s*(.+?)\s*$' -and $l -match 'Profile') { $prof = $Matches[1]; break } } }
                    if ($a.Status -ne 'Up' -and $level -ge 2) {
                        Wd 'fixing' 'เปิดการ์ด Wi-Fi ใหม่'; Log '🛡 รีสตาร์ทการ์ด Wi-Fi'
                        try { Enable-NetAdapter -Name $a.Name -Confirm:$false -ErrorAction Stop } catch { Restart-NetAdapter -Name $a.Name -Confirm:$false -ErrorAction SilentlyContinue }
                        Start-Sleep -Seconds 6
                    }
                    elseif ($level -ge 4) {
                        Wd 'fixing' 'รีสตาร์ทบริการ WLAN'; Log '🛡 รีสตาร์ทบริการ WLAN AutoConfig'
                        Restart-Service -Name WlanSvc -Force -ErrorAction SilentlyContinue
                        Start-Sleep -Seconds 6
                    }
                    if ($prof) {
                        Wd 'fixing' "เชื่อมต่อ $prof ใหม่"; Log "🛡 สั่งเชื่อมต่อ $prof"
                        Get-Native 'netsh' @('wlan', 'connect', "name=$prof", "interface=$($a.Name)") | Out-Null
                    }
                    else { Log '🛡 ไม่พบโปรไฟล์ Wi-Fi ที่เคยบันทึกไว้ให้เชื่อมต่อ' }
                }
                Start-Sleep -Seconds 8
                if ($level -ge 6) { $level = 2 }
            } catch { Log "🛡 ซ่อมไม่สำเร็จ: $($_.Exception.Message)" }
        }
        # นอนรอเฉยๆ จนกว่า Windows จะแจ้งว่าเครือข่ายเปลี่ยน (ตื่นทันที) หรือครบรอบตรวจสำรอง $iv วินาที
        $wake.Reset()
        $wake.Wait($iv * 1000) | Out-Null
    }
}

# =====================================================================
#  เช็คปิงผ่านเกม: เลือกโปรแกรมที่กำลังเปิด แล้ววัดปิงไปยังเซิร์ฟเวอร์ที่โปรแกรมนั้นต่ออยู่จริง
# =====================================================================
function Test-Host($ip, $port, $ms) {
    try {
        $r = (New-Object System.Net.NetworkInformation.Ping).Send($ip, $ms)
        if ($r.Status -eq 'Success') { return @{ Ms = [int]$r.RoundtripTime; How = 'ICMP' } }
    } catch {}
    if ($port) {
        try {
            $sw = [Diagnostics.Stopwatch]::StartNew()
            $c = New-Object System.Net.Sockets.TcpClient
            $t = $c.ConnectAsync($ip, [int]$port)
            if ($t.Wait($ms) -and $c.Connected) { $sw.Stop(); $c.Close(); return @{ Ms = [int][Math]::Max(1, $sw.ElapsedMilliseconds); How = 'TCP' } }
            $c.Close()
        } catch {}
    }
    return $null
}

function Get-RemoteEps($procId) {
    $eps = @()
    try {
        $eps = @(Get-NetTCPConnection -OwningProcess $procId -State Established -ErrorAction Stop | Where-Object {
            $_.RemoteAddress -notmatch '^(127\.|0\.|::1|fe80|::)' -and $_.RemoteAddress -notmatch ':'
        })
    } catch {}
    return $eps
}

function List-Games {
    $self = $PID
    $n = 0
    foreach ($p in (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Sort-Object ProcessName)) {
        if ($p.Id -eq $self -or $p.ProcessName -in 'explorer', 'ApplicationFrameHost', 'TextInputHost', 'SystemSettings', 'WiFiBoosterPro', 'msedgewebview2') { continue }
        $eps = Get-RemoteEps $p.Id
        $uniq = @($eps | Select-Object -ExpandProperty RemoteAddress -Unique).Count
        Emit 'GAME' @($p.Id, $p.ProcessName, $p.MainWindowTitle, $uniq)
        $n++
    }
    Log "พบโปรแกรมที่เปิดอยู่ $n รายการ"
}

function Ping-Game($procId) {
    $p = Get-Process -Id ([int]$procId) -ErrorAction SilentlyContinue
    if (-not $p) { throw 'ไม่พบโปรแกรมนี้แล้ว (อาจปิดไปแล้ว) กด "รีเฟรชรายการ"' }
    Log "== เช็คปิงของ $($p.ProcessName) (PID $($p.Id)) =="
    $eps = Get-RemoteEps $p.Id
    $targets = @()
    foreach ($g in ($eps | Group-Object RemoteAddress | Sort-Object Count -Descending | Select-Object -First 4)) {
        $targets += @{ Ip = $g.Name; Port = ($g.Group | Select-Object -First 1).RemotePort; Label = $g.Name }
    }
    $mode = 'game'
    if ($targets.Count -eq 0) {
        $mode = 'fallback'
        Log 'ℹ โปรแกรมนี้ไม่มีการเชื่อมต่อแบบ TCP ที่มองเห็นได้ (เกมส่วนใหญ่ที่ใช้ UDP จะซ่อนที่อยู่เซิร์ฟเวอร์ไว้)'
        Log '   จะวัดคุณภาพเส้นทางไปยังเราท์เตอร์และอินเทอร์เน็ตแทน ซึ่งเป็นตัวบอกว่าเน็ตเราพร้อมเล่นหรือไม่'
        $a = Get-TargetAdapter
        $gw = if ($a) { Get-GatewayOf $a } else { $null }
        if ($gw) { $targets += @{ Ip = $gw; Port = $null; Label = "เราท์เตอร์ $gw" } }
        $targets += @{ Ip = '1.1.1.1'; Port = 443; Label = 'Cloudflare 1.1.1.1' }
        $targets += @{ Ip = '8.8.8.8'; Port = 443; Label = 'Google 8.8.8.8' }
    }
    $stat = @{}
    foreach ($t in $targets) { $stat[$t.Ip] = New-Object System.Collections.ArrayList }
    $rounds = 10
    for ($i = 1; $i -le $rounds; $i++) {
        foreach ($t in $targets) {
            $r = Test-Host $t.Ip $t.Port 1000
            if ($r) { [void]$stat[$t.Ip].Add($r.Ms); Emit 'GPING' @($t.Ip, $r.Ms, $t.Label, $i, $rounds) }
            else { Emit 'GPING' @($t.Ip, -1, $t.Label, $i, $rounds) }
        }
        Start-Sleep -Milliseconds 400
    }
    $worst = 0; $anyOk = $false
    foreach ($t in $targets) {
        $v = @($stat[$t.Ip])
        $loss = [int][Math]::Round(100 * ($rounds - $v.Count) / $rounds)
        if ($v.Count -eq 0) { Log "✘ $($t.Label): ไม่ตอบกลับ (เซิร์ฟเวอร์อาจบล็อก ping)"; continue }
        $anyOk = $true
        $avg = [int][Math]::Round(($v | Measure-Object -Average).Average)
        $min = ($v | Measure-Object -Minimum).Minimum; $max = ($v | Measure-Object -Maximum).Maximum
        $jit = $max - $min
        if ($avg -gt $worst) { $worst = $avg }
        $icon = if ($loss -gt 0 -or $avg -gt 100) { '⚠' } else { '✔' }
        Log ("$icon $($t.Label): เฉลี่ย $avg ms (ต่ำสุด $min / สูงสุด $max, แกว่ง $jit ms) สูญหาย $loss%")
    }
    if ($anyOk) {
        $verdict = if ($worst -le 40) { 'ดีมาก เล่นเกมแข่งขันได้สบาย' } elseif ($worst -le 80) { 'ใช้ได้ เล่นทั่วไปได้' } elseif ($worst -le 150) { 'ค่อนข้างสูง อาจรู้สึกหน่วง' } else { 'สูงมาก ควรเปลี่ยนไปใช้ 5GHz / ย้ายเข้าใกล้เราท์เตอร์ / ใช้สาย LAN' }
        Log "สรุป: $verdict"
        Emit 'GSUM' @($worst, $verdict, $mode)
    }
}

# =====================================================================
#  ปิงเกมสดต่อเนื่อง + ประวัติรายเกม
# =====================================================================
function Gm-HistFile { Join-Path $global:DataRoot 'game-history.json' }
function Gm-ReadHist {
    $h = @{}
    try {
        $f = Gm-HistFile
        if (Test-Path $f) {
            $o = (Get-Content -Raw -Encoding UTF8 $f) | ConvertFrom-Json
            foreach ($pr in $o.PSObject.Properties) { $h[$pr.Name] = @($pr.Value) }
        }
    } catch {}
    return $h
}
function Gm-SaveSession($name, $sess) {
    try {
        New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null
        $h = Gm-ReadHist
        $list = @()
        if ($h.ContainsKey($name)) { $list = @($h[$name] | Where-Object { $_.t -ne $sess.t }) }
        $list += $sess
        if ($list.Count -gt 30) { $list = @($list | Select-Object -Last 30) }
        $h[$name] = $list
        $out = [ordered]@{}
        foreach ($k in $h.Keys) { $out[$k] = @($h[$k]) }
        [IO.File]::WriteAllText((Gm-HistFile), ($out | ConvertTo-Json -Depth 5 -Compress), (New-Object Text.UTF8Encoding($false)))
    } catch {}
}
function Gm-Hist {
    $h = Gm-ReadHist
    $out = [ordered]@{}
    foreach ($k in $h.Keys) { $out[$k] = @($h[$k]) }
    Emit 'GMH' @(($out | ConvertTo-Json -Depth 5 -Compress))
}
function Gm-HistClear { try { Remove-Item (Gm-HistFile) -Force -ErrorAction SilentlyContinue } catch {}; Emit 'GMH' @('{}') }

function Run-GameMon($procId) {
    $pidn = 0
    if (-not [int]::TryParse("$procId", [ref]$pidn)) { Emit 'GM' @('end', 'bad'); return }
    $p = Get-Process -Id $pidn -ErrorAction SilentlyContinue
    if (-not $p) { Emit 'GM' @('end', 'gone'); return }
    $name = $p.ProcessName
    $a = Get-TargetAdapter
    $gw = if ($a) { Get-GatewayOf $a } else { $null }
    $startTs = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $n = 0; $sum = 0.0; $max = 0; $lost = 0; $spikes = 0; $tick = 0
    $srv = $null; $srvPort = $null; $srvLabel = ''
    Emit 'GM' @('start', $pidn, $name)
    while ($true) {
        $t0 = Get-Date
        if (-not (Get-Process -Id $pidn -ErrorAction SilentlyContinue)) {
            Gm-SaveSession $name ([ordered]@{ t = $startTs; dur = ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $startTs); n = $n; avg = $(if ($n) { [int][Math]::Round($sum / $n) } else { 0 }); max = $max; loss = $lost; spikes = $spikes })
            Emit 'GM' @('end', 'gone'); return
        }
        if ($tick % 5 -eq 0) {
            $eps = @(Get-RemoteEps $pidn)
            $top = $eps | Group-Object RemoteAddress | Sort-Object Count -Descending | Select-Object -First 1
            if ($top) { $srv = $top.Name; $srvPort = ($top.Group | Select-Object -First 1).RemotePort; $srvLabel = $srv } else { $srv = $null }
            if (-not $gw -and $a) { $gw = Get-GatewayOf $a }
        }
        $g = -2; $r = -1; $nn = -1
        if ($srv) { $x = Test-Host $srv $srvPort 800; $g = if ($x) { $x.Ms } else { -1 } }
        if ($gw) { $x = Test-Host $gw $null 800; if ($x) { $r = $x.Ms } }
        $x = Test-Host '1.1.1.1' 443 800
        if (-not $x) { $x = Test-Host '8.8.8.8' 443 800 }
        if ($x) { $nn = $x.Ms }
        $main = if ($g -ne -2) { $g } else { $nn }
        $n++
        if ($main -lt 0) { $lost++ } else { $sum += $main; if ($main -gt $max) { $max = $main } }
        Emit 'GM' @('s', [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(), $g, $r, $nn, $srvLabel)
        $tick++
        if ($tick % 5 -eq 0) {
            $ok = $n - $lost
            Gm-SaveSession $name ([ordered]@{ t = $startTs; dur = ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $startTs); n = $n; avg = $(if ($ok -gt 0) { [int][Math]::Round($sum / $ok) } else { 0 }); max = $max; loss = $lost; spikes = $spikes })
        }
        if ($main -gt 150) { $spikes++ }
        $left = 1000 - [int]((Get-Date) - $t0).TotalMilliseconds
        if ($left -gt 20) { Start-Sleep -Milliseconds $left }
    }
}

# =====================================================================
#  IPv4: ตรวจละเอียดก่อนตั้ง IP ตายตัว
# =====================================================================
function ConvertTo-UInt($ip) { $b = ([System.Net.IPAddress]::Parse($ip)).GetAddressBytes(); [Array]::Reverse($b); return [BitConverter]::ToUInt32($b, 0) }

function Precheck-Ip($ip) {
    $bad = 0; $warn = 0
    $parsed = $null
    if (-not [System.Net.IPAddress]::TryParse("$ip", [ref]$parsed) -or $parsed.AddressFamily -ne 'InterNetwork') { Step 'ipchk' 'bad' 'รูปแบบ IP' "'$ip' ไม่ใช่ IPv4 ที่ถูกต้อง"; return 1 }
    Step 'ipchk' 'ok' 'รูปแบบ IP ถูกต้อง' $ip
    $c = Get-Ipv4Ctx
    if (-not $c.Ip) { Step 'ipchk' 'bad' 'เชื่อมต่อเครือข่ายอยู่' 'ยังไม่มี IPv4 ปัจจุบัน — ต้องต่อเน็ตให้ได้ก่อน'; return 1 }
    Step 'ipchk' 'ok' 'เชื่อมต่อเครือข่ายอยู่' "IP ตอนนี้ $($c.Ip.IPAddress)/$($c.Ip.PrefixLength) ($($c.Ip.PrefixOrigin))"
    if (-not $c.Gateway) { Step 'ipchk' 'bad' 'มี Gateway' 'ไม่พบ Gateway ของเครือข่าย'; return 1 }
    $gw = $c.Gateway; $pre = [int]$c.Ip.PrefixLength
    $mask = if ($pre -eq 0) { [uint32]0 } else { [uint32]([uint64]4294967295 -shl (32 - $pre) -band 4294967295) }
    $net = (ConvertTo-UInt $c.Ip.IPAddress) -band $mask
    $isIn = ((ConvertTo-UInt $ip) -band $mask) -eq $net
    if ($isIn) { Step 'ipchk' 'ok' 'อยู่วงเครือข่ายเดียวกัน' "/$pre ตรงกับเราท์เตอร์ $gw" } else { Step 'ipchk' 'bad' 'อยู่วงเครือข่ายเดียวกัน' 'IP นี้อยู่นอกวงของเราท์เตอร์ จะออกเน็ตไม่ได้'; $bad++ }
    $uip = ConvertTo-UInt $ip
    if ($uip -eq $net -or $uip -eq ($net -bor ((-bnot $mask) -band 4294967295))) { Step 'ipchk' 'bad' 'ไม่ใช่ที่อยู่เครือข่าย/Broadcast' 'ห้ามใช้ค่านี้'; $bad++ }
    if ($ip -eq $gw) { Step 'ipchk' 'bad' 'ไม่ซ้ำกับ Gateway' 'เป็น IP ของเราท์เตอร์เอง'; $bad++ }
    elseif ($isIn) { Step 'ipchk' 'ok' 'ไม่ซ้ำกับ Gateway' }
    if ($ip -eq $c.Ip.IPAddress) { Step 'ipchk' 'ok' 'เป็น IP ที่ใช้อยู่แล้ว' 'ไม่ต้องเปลี่ยนก็ได้ (ตั้งตายตัวเพื่อกันถูกแจกซ้ำ)' }
    else {
        $replied = (Test-Reach $ip 800) -or (Test-Reach $ip 800)
        $nb = $null
        try { $nb = Get-NetNeighbor -IPAddress $ip -ErrorAction Stop | Where-Object { $_.State -in 'Reachable', 'Stale', 'Permanent', 'Delay', 'Probe' -and $_.LinkLayerAddress -and $_.LinkLayerAddress -notmatch '^(00-00-00-00-00-00|FF-FF-FF-FF-FF-FF)$' } | Select-Object -First 1 } catch {}
        if ($replied -or $nb) { Step 'ipchk' 'bad' 'ยังไม่มีเครื่องอื่นใช้ IP นี้' "มีเครื่องตอบกลับที่ IP นี้แล้ว $(if ($nb) { '(MAC ' + $nb.LinkLayerAddress + ')' }) — ถ้าตั้งจะ IP ชนกัน"; $bad++ }
        else { Step 'ipchk' 'ok' 'ยังไม่มีเครื่องอื่นใช้ IP นี้' 'ไม่ตอบ ping และไม่พบใน ARP' }
    }
    $last = [int](($ip -split '\.')[3])
    if ($isIn -and $pre -eq 24 -and $last -lt 200) { Step 'ipchk' 'warn' 'อยู่นอกช่วง DHCP โดยทั่วไป' "เลข $last อาจอยู่ในช่วงที่เราท์เตอร์แจกอัตโนมัติ (มักเป็น 100–199) แนะนำใช้ 200–250 หรือจอง IP ที่หน้าเราท์เตอร์"; $warn++ }
    elseif ($isIn) { Step 'ipchk' 'ok' 'อยู่นอกช่วง DHCP โดยทั่วไป' "เลข $last" }
    $gwOk = Test-Reach $gw 1500
    if ($gwOk) { Step 'ipchk' 'ok' 'เราท์เตอร์ตอบสนอง' $gw } else { Step 'ipchk' 'bad' 'เราท์เตอร์ตอบสนอง' "ping $gw ไม่ผ่าน"; $bad++ }
    if (Test-Reach '1.1.1.1' 1500) { Step 'ipchk' 'ok' 'ออกอินเทอร์เน็ตได้ก่อนเปลี่ยน' } else { Step 'ipchk' 'warn' 'ออกอินเทอร์เน็ตได้ก่อนเปลี่ยน' 'ตอนนี้เน็ตยังใช้ไม่ได้อยู่ ผลทดสอบหลังตั้งอาจไม่ชัด'; $warn++ }
    $w = Get-WlanState
    if ($w.Signal -ne $null) { if ($w.Signal -ge 60) { Step 'ipchk' 'ok' 'สัญญาณ Wi-Fi' "$($w.Signal)%" } else { Step 'ipchk' 'warn' 'สัญญาณ Wi-Fi' "$($w.Signal)% ค่อนข้างอ่อน การตั้ง IP ไม่ช่วยเรื่องนี้ ควรขยับเข้าใกล้เราท์เตอร์"; $warn++ } }
    Emit 'IPCHK' @($ip, $bad, $warn)
    return $bad
}

function Apply-StaticRec {
    if (-not $global:RecIp) { Log 'ต้องกด "สแกนหา IP ว่าง" ก่อน เพื่อให้ได้ IP ที่แนะนำ'; return }
    Log "== ตรวจก่อนตั้ง IP $($global:RecIp) =="
    $bad = Precheck-Ip $global:RecIp
    if ($bad -gt 0) { Log "✘ ไม่ตั้ง IP นี้: พบปัญหา $bad ข้อ ตามรายการด้านบน (ยังไม่ได้เปลี่ยนอะไรในเครื่อง)"; return }
    $c = Get-Ipv4Ctx
    $a = $c.Adapter; $gw = $c.Gateway
    $oldDns = @((Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue).ServerAddresses)
    Log "… กำลังตั้ง IP ตายตัว (ถ้าออกเน็ตไม่ได้ จะย้อนกลับเป็นอัตโนมัติให้เอง)"
    $okNet = $false
    try {
        Set-NetIPInterface -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -Dhcp Disabled
        Get-NetRoute -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Remove-NetRoute -Confirm:$false
        Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Remove-NetIPAddress -Confirm:$false
        New-NetIPAddress -InterfaceIndex $a.ifIndex -IPAddress $global:RecIp -PrefixLength $global:RecPrefix -DefaultGateway $gw -ErrorAction Stop | Out-Null
        Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses @($gw, '1.1.1.1')
        for ($i = 0; $i -lt 12 -and -not $okNet; $i++) {
            Start-Sleep -Seconds 1
            if ($i -ge 2) { $okNet = (Test-Reach $gw 1000) -and ((Test-Reach '1.1.1.1' 1500) -or (Test-Reach '8.8.8.8' 1500)) }
        }
    } catch { Log "✘ ตั้งค่าไม่สำเร็จ: $($_.Exception.Message)" }
    if ($okNet) { Log "✔ ตั้ง IP = $($global:RecIp)/$($global:RecPrefix)  Gateway = $gw  DNS = $gw, 1.1.1.1 และทดสอบออกเน็ตผ่านแล้ว"; $global:Res.ok++ }
    else {
        Log '✘ ตั้ง IP แล้วออกเน็ตไม่ได้ กำลังย้อนกลับเป็นอัตโนมัติ (DHCP)…'
        $global:Res.fail++
        Set-Ipv4Auto
    }
}

# =====================================================================
#  มือถือผ่านสาย USB (adb)
# =====================================================================
$global:PkgName = 'com.wifibooster.pro'
$global:AdbSerial = $null

function Find-Adb {
    $c = New-Object System.Collections.ArrayList
    if ($env:WB_HOME) {
        [void]$c.Add((Join-Path $env:WB_HOME 'platform-tools\adb.exe'))
        [void]$c.Add((Join-Path $env:WB_HOME 'adb.exe'))
        [void]$c.Add((Join-Path $env:WB_HOME '..\platform-tools\adb.exe'))
        [void]$c.Add((Join-Path $env:WB_HOME '..\..\platform-tools\adb.exe'))
    }
    if ($env:LOCALAPPDATA) { [void]$c.Add((Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe')) }
    foreach ($p in $c) { if (Test-Path -LiteralPath $p) { return (Resolve-Path -LiteralPath $p).Path } }
    $g = Get-Command adb.exe -ErrorAction SilentlyContinue
    if ($g) { return $g.Source }
    return $null
}

function Adb-Run([string[]]$a) {
    $adb = Find-Adb
    if (-not $adb) { throw 'ไม่พบ adb.exe' }
    $full = @()
    if ($global:AdbSerial) { $full += @('-s', $global:AdbSerial) }
    $full += $a
    return (Get-Native $adb $full)
}

function Find-Apk {
    foreach ($d in @($env:WB_HOME, (Join-Path $env:WB_HOME '..'), (Join-Path $env:WB_HOME '..\..\dist'))) {
        if ($d) { $f = Join-Path $d 'WiFiBoosterPro.apk'; if (Test-Path -LiteralPath $f) { return (Resolve-Path -LiteralPath $f).Path } }
    }
    return $null
}

# เริ่มเซิร์ฟเวอร์ adb แบบแยกท่อ stdout ไม่งั้น adb ที่ค้างอยู่เบื้องหลังจะถือท่อไว้ ทำให้โปรแกรมรอไม่จบ
function Start-AdbServer($adb) {
    try { Start-Process -FilePath "$env:windir\System32\cmd.exe" -ArgumentList ('/c ""' + $adb + '" start-server >nul 2>&1"') -WindowStyle Hidden -Wait } catch {}
}

function Phone-Status([bool]$quiet) {
    $r = @{ State = 'noadb'; Serial = ''; Model = ''; Android = ''; Installed = 0; Granted = 0 }
    $adb = Find-Adb
    if (-not $adb) {
        Step 'phone' 'bad' 'โปรแกรม adb' 'ไม่พบ adb.exe — วางโฟลเดอร์ platform-tools ไว้ข้างไฟล์ .exe หรือกดดาวน์โหลดจากหน้านี้'
        Emit 'PHONE' @('noadb', '', '', '', 0, 0); return $r
    }
    Step 'phone' 'ok' 'โปรแกรม adb' $adb
    Start-AdbServer $adb
    $lines = Get-Native $adb @('devices', '-l')
    $devs = @()
    foreach ($l in $lines) {
        if ($l -match '^(\S+)\s+(device|unauthorized|offline|no permissions[^\s]*|recovery|sideload)\b(.*)$') { $devs += @{ Serial = $Matches[1]; State = $Matches[2]; Rest = $Matches[3].Trim() } }
    }
    if ($devs.Count -eq 0) {
        Step 'phone' 'bad' 'พบมือถือ' 'ไม่พบเครื่องที่ต่อสาย ลอง: (1) ใช้สายที่ส่งข้อมูลได้ (2) เปลี่ยนโหมด USB เป็น "ถ่ายโอนไฟล์" (3) เปิด USB debugging (4) ติดตั้งไดรเวอร์ USB ของยี่ห้อมือถือ'
        Emit 'PHONE' @('none', '', '', '', 0, 0); $r.State = 'none'; return $r
    }
    $d = $devs | Where-Object { $_.State -eq 'device' } | Select-Object -First 1
    if (-not $d) {
        $d = $devs[0]
        if ($d.State -eq 'unauthorized') { Step 'phone' 'bad' 'พบมือถือ' "เจอเครื่อง $($d.Serial) แต่ยังไม่อนุญาต — ดูหน้าจอมือถือ แล้วแตะ 'อนุญาต/Allow' ที่ป๊อปอัป 'Allow USB debugging?' (ติ๊ก 'อนุญาตเสมอ' ด้วย)" }
        elseif ($d.State -eq 'offline') { Step 'phone' 'bad' 'พบมือถือ' 'เครื่องขึ้นสถานะ offline — ถอดสาย ปิด-เปิด USB debugging แล้วเสียบใหม่' }
        else { Step 'phone' 'bad' 'พบมือถือ' "สถานะเครื่อง: $($d.State) — ใช้งานไม่ได้ในสถานะนี้" }
        Emit 'PHONE' @($d.State, $d.Serial, '', '', 0, 0); $r.State = $d.State; return $r
    }
    $global:AdbSerial = $d.Serial
    $r.Serial = $d.Serial; $r.State = 'device'
    if ($devs.Count -gt 1) { Step 'phone' 'warn' 'พบมือถือหลายเครื่อง' "ใช้เครื่อง $($d.Serial) (ถ้าไม่ใช่เครื่องที่ต้องการ ให้ถอดสายเครื่องอื่นออก)" }
    $model = ((Adb-Run @('shell', 'getprop', 'ro.product.model')) -join '').Trim()
    $brand = ((Adb-Run @('shell', 'getprop', 'ro.product.manufacturer')) -join '').Trim()
    $ver = ((Adb-Run @('shell', 'getprop', 'ro.build.version.release')) -join '').Trim()
    $r.Model = "$brand $model".Trim(); $r.Android = $ver
    Step 'phone' 'ok' 'เชื่อมต่อมือถือสำเร็จ' "$($r.Model) · Android $ver · $($d.Serial)"
    $pk = (Adb-Run @('shell', 'pm', 'list', 'packages', $global:PkgName)) -join "`n"
    $r.Installed = [int]($pk -match "package:$([regex]::Escape($global:PkgName))\s*$|package:$([regex]::Escape($global:PkgName))\r?\n|package:$([regex]::Escape($global:PkgName))$")
    if ($r.Installed) {
        Step 'phone' 'ok' 'ติดตั้งแอป WiFi Booster Pro บนมือถือแล้ว'
        $dump = (Adb-Run @('shell', 'dumpsys', 'package', $global:PkgName)) -join "`n"
        $r.Granted = [int]($dump -match 'android\.permission\.WRITE_SECURE_SETTINGS: granted=true')
        if ($r.Granted) { Step 'phone' 'ok' 'สิทธิ์ WRITE_SECURE_SETTINGS' 'ให้สิทธิ์แล้ว (โหมดตั้ง DNS ตรงใช้งานได้)' }
        else { Step 'phone' 'warn' 'สิทธิ์ WRITE_SECURE_SETTINGS' 'ยังไม่ได้ให้สิทธิ์ — กด "ให้สิทธิ์"' }
    }
    else { Step 'phone' 'warn' 'ติดตั้งแอป WiFi Booster Pro บนมือถือแล้ว' 'ยังไม่พบแอปในมือถือ — กด "ติดตั้งแอป"' }
    if ($brand -match 'Xiaomi|Redmi|POCO' -and -not $r.Granted) { Log 'ℹ มือถือ Xiaomi/Redmi/POCO: ต้องเปิด "USB debugging (Security settings)" ใน ตัวเลือกนักพัฒนา และล็อกอิน Mi Account ก่อน จึงจะให้สิทธิ์ผ่าน adb ได้' }
    Emit 'PHONE' @('device', $r.Serial, $r.Model, $r.Android, $r.Installed, $r.Granted)
    return $r
}

function Phone-Install {
    $r = Phone-Status $true
    if ($r.State -ne 'device') { $global:Res.fail++; return }
    $apk = Find-Apk
    if (-not $apk) { Step 'phone' 'bad' 'ไฟล์ WiFiBoosterPro.apk' 'ไม่พบไฟล์ .apk ข้างโปรแกรม — คัดลอก WiFiBoosterPro.apk มาไว้โฟลเดอร์เดียวกับ .exe'; $global:Res.fail++; return }
    Log "… กำลังติดตั้ง $apk (รอสักครู่)"
    $out = Adb-Run @('install', '-r', $apk)
    foreach ($l in $out) { if ($l.Trim()) { Log "   $l" } }
    if (($out -join ' ') -match 'Success') { Step 'phone' 'ok' 'ติดตั้งแอปสำเร็จ'; $global:Res.ok++ }
    else {
        $m = ($out -join ' ')
        $hint = if ($m -match 'INSTALL_FAILED_USER_RESTRICTED') { 'มือถือ Xiaomi/Oppo/Vivo: เปิด "ติดตั้งผ่าน USB" ในตัวเลือกนักพัฒนา แล้วกดยอมรับบนมือถือ' } elseif ($m -match 'INSTALL_FAILED_UPDATE_INCOMPATIBLE') { 'ลายเซ็นไม่ตรงกับแอปเดิม ให้ถอนการติดตั้งแอปเก่าบนมือถือก่อน' } elseif ($m -match 'INSTALL_FAILED_OLDER_SDK') { 'Android ของมือถือเก่าเกินไป (ต้อง 6.0 ขึ้นไป)' } else { 'ดูข้อความด้านบน' }
        Step 'phone' 'bad' 'ติดตั้งแอปไม่สำเร็จ' $hint; $global:Res.fail++
    }
    [void](Phone-Status $true)
}

function Phone-Grant {
    $r = Phone-Status $true
    if ($r.State -ne 'device') { $global:Res.fail++; return }
    if (-not $r.Installed) { Step 'phone' 'bad' 'ให้สิทธิ์' 'ต้องติดตั้งแอปบนมือถือก่อน'; $global:Res.fail++; return }
    $out = Adb-Run @('shell', 'pm', 'grant', $global:PkgName, 'android.permission.WRITE_SECURE_SETTINGS')
    foreach ($l in $out) { if ($l.Trim()) { Log "   $l" } }
    $dump = (Adb-Run @('shell', 'dumpsys', 'package', $global:PkgName)) -join "`n"
    if ($dump -match 'android\.permission\.WRITE_SECURE_SETTINGS: granted=true') { Step 'phone' 'ok' 'ให้สิทธิ์สำเร็จ' 'ตรวจยืนยันจากมือถือแล้ว'; $global:Res.ok++ }
    else {
        $m = $out -join ' '
        $hint = if ($m -match 'SecurityException|GRANT_RUNTIME_PERMISSIONS' -and ($m -match 'Oppo' -or $r.Model -match 'realme|oppo|oneplus')) { 'มือถือ Realme/Oppo/OnePlus: เข้า ตั้งค่า > ตัวเลือกนักพัฒนา เลื่อนลงล่างสุด เปิด "ปิดใช้งานการตรวจสอบสิทธิ์ (Disable permission monitoring)" แล้วกดให้สิทธิ์ใหม่ (ถ้าไม่เจอ ให้ปิด-เปิด USB debugging แล้วเสียบสายใหม่)' } elseif ($m -match 'SecurityException|GRANT_RUNTIME_PERMISSIONS') { 'มือถือไม่ยอมให้ adb ให้สิทธิ์: Xiaomi/Redmi/POCO ให้เปิด "USB debugging (Security settings)" แล้วลองใหม่ / ยี่ห้ออื่นดูตัวเลือก "Disable permission monitoring"' } elseif ($m -match 'Unknown permission|not a changeable') { 'Android รุ่นนี้ไม่รู้จักสิทธิ์นี้' } else { 'ดูข้อความ adb ด้านบน' }
        Step 'phone' 'bad' 'ให้สิทธิ์ไม่สำเร็จ' $hint; $global:Res.fail++
    }
    [void](Phone-Status $true)
}

function Phone-All {
    $r = Phone-Status $true
    if ($r.State -ne 'device') { $global:Res.fail++; return }
    if (-not $r.Installed) { Phone-Install; $r = Phone-Status $true; if (-not $r.Installed) { return } }
    if (-not $r.Granted) { Phone-Grant } else { $global:Res.ok++ }
}

function Phone-Launch {
    $r = Phone-Status $true
    if ($r.State -ne 'device' -or -not $r.Installed) { return }
    [void](Adb-Run @('shell', 'monkey', '-p', $global:PkgName, '-c', 'android.intent.category.LAUNCHER', '1'))
    Step 'phone' 'ok' 'สั่งเปิดแอปบนมือถือแล้ว'
}

# =====================================================================
#  บันทึกคุณภาพเน็ตเป็นระยะ (ประวัติ/กราฟ)
# =====================================================================
$global:HistFile = Join-Path $global:DataRoot 'history.csv'

function Run-Monitor($interval) {
    $iv = 30
    if ($interval -match '^\d+$') { $iv = [Math]::Min(300, [Math]::Max(10, [int]$interval)) }
    New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null
    try {
        if (Test-Path $global:HistFile) {
            $all = [IO.File]::ReadAllLines($global:HistFile)
            if ($all.Count -gt 30000) { [IO.File]::WriteAllLines($global:HistFile, ($all | Select-Object -Last 20000)) }
        }
    } catch {}
    Emit 'MON' @('start', $iv)
    while ($true) {
        try {
            $a = Get-TargetAdapter
            $w = if (Test-IsLan $a) { @{ Connected = ($a.Status -eq 'Up'); Signal = $null } } else { Get-WlanState }
            $sig = if ($w.Signal -ne $null) { $w.Signal } else { -1 }
            $gms = -1; $nms = -1
            if ($a) {
                $gw = Get-GatewayOf $a
                if ($gw) { $r = Test-Host $gw $null 1000; if ($r) { $gms = $r.Ms } }
            }
            $r = Test-Host '1.1.1.1' 443 1500
            if (-not $r) { $r = Test-Host '8.8.8.8' 443 1500 }
            if ($r) { $nms = $r.Ms }
            $ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
            $conn = [int]$w.Connected
            try { [IO.File]::AppendAllText($global:HistFile, "$ts,$sig,$gms,$nms,$conn`n") } catch {}
            Emit 'MON' @('sample', $ts, $sig, $gms, $nms)
        } catch { Emit 'MON' @('error', $_.Exception.Message) }
        Start-Sleep -Seconds $iv
    }
}

function Load-History($hours) {
    $hr = 6
    if ($hours -match '^\d+$') { $hr = [Math]::Min(168, [Math]::Max(1, [int]$hours)) }
    $cut = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $hr * 3600
    $rows = New-Object System.Collections.ArrayList
    try {
        if (Test-Path $global:HistFile) {
            foreach ($l in [IO.File]::ReadAllLines($global:HistFile)) {
                $f = $l.Split(',')
                if ($f.Count -ge 5 -and $f[0] -match '^\d+$' -and [long]$f[0] -ge $cut) { [void]$rows.Add(@([long]$f[0], [int]$f[1], [int]$f[2], [int]$f[3], [int]$f[4])) }
            }
        }
    } catch { Log "อ่านประวัติไม่ได้: $($_.Exception.Message)" }
    if ($rows.Count -eq 0) { Emit 'HSUM' @(0, 0, 0, 0, 0, 0, 0, 0); return }
    $size = [Math]::Ceiling($rows.Count / 120.0)
    for ($i = 0; $i -lt $rows.Count; $i += $size) {
        $end = [Math]::Min($rows.Count, $i + $size) - 1
        $sg = @(); $gw = @(); $nt = @(); $drops = 0
        for ($k = $i; $k -le $end; $k++) {
            $x = $rows[$k]
            if ($x[1] -ge 0) { $sg += $x[1] }
            if ($x[2] -ge 0) { $gw += $x[2] }
            if ($x[3] -ge 0) { $nt += $x[3] } else { $drops++ }
        }
        $avg = { param($v) if ($v.Count) { [int][Math]::Round(($v | Measure-Object -Average).Average) } else { -1 } }
        Emit 'HIST' @($rows[$i][0], (& $avg $sg), (& $avg $gw), (& $avg $nt), $drops)
    }
    $ok = @($rows | Where-Object { $_[3] -ge 0 } | ForEach-Object { $_[3] })
    $drop = $rows.Count - $ok.Count
    $sgv = @($rows | Where-Object { $_[1] -ge 0 } | ForEach-Object { $_[1] })
    $avgN = 0; $p95 = 0; $maxN = 0
    if ($ok.Count) {
        $avgN = [int][Math]::Round(($ok | Measure-Object -Average).Average)
        $sorted = @($ok | Sort-Object)
        $p95 = $sorted[[Math]::Min($sorted.Count - 1, [int][Math]::Floor($sorted.Count * 0.95))]
        $maxN = $sorted[$sorted.Count - 1]
    }
    $avgS = if ($sgv.Count) { [int][Math]::Round(($sgv | Measure-Object -Average).Average) } else { -1 }
    Emit 'HSUM' @($rows.Count, $drop, $avgN, $p95, $maxN, $avgS, $rows[0][0], $rows[$rows.Count - 1][0])
}


# =====================================================================
#  ตัวรับคำสั่ง
# =====================================================================
$CF = @('1.1.1.1', '1.0.0.1')
function Sel-Tweaks($csv) { $ids = "$csv" -split ','; return @($global:Tweaks | Where-Object { $ids -contains $_.Id }) }
function Load-Driver {
    $a = Need-Wifi
    $props = @(Get-NetAdapterAdvancedProperty -Name $a.Name)
    foreach ($p in $props) { Emit 'DRV' (@($p.DisplayName, $p.DisplayValue) + @($p.ValidDisplayValues)) }
    $used = @{}
    foreach ($w in (Get-DriverWants)) {
        $p = $props | Where-Object { $_.DisplayName -like "*$($w.N)*" -and -not $used.ContainsKey($_.DisplayName) } | Select-Object -First 1
        if (-not $p) { continue }
        $val = $p.ValidDisplayValues | Where-Object { $_ -match $w.V } | Select-Object -First 1
        if (-not $val) { continue }
        $used[$p.DisplayName] = 1
        Emit 'DRVREC' @($p.DisplayName, $val)
    }
}
function Load-Profiles {
    $found = 0
    $lines = Get-Native 'netsh' @('wlan', 'show', 'profiles')
    foreach ($l in $lines) {
        if ($l -match '^\s*(All User Profile|User Profile)\s*:\s*(.+?)\s*$') { Emit 'PROF' @($Matches[2]); $found++ }
    }
    if ($found -eq 0) {
        # Windows ภาษาอื่น: ชื่อหัวข้อไม่ใช่ภาษาอังกฤษ ใช้รูปแบบ "<ช่องว่าง> ป้ายชื่อ : ชื่อโปรไฟล์"
        foreach ($l in $lines) { if ($l -match '^\s{2,}[^:]+:\s*(\S.*?)\s*$') { Emit 'PROF' @($Matches[1]) } }
    }
    $w = Get-WlanState
    Emit 'WLAN' @([int]$w.Connected, "$($w.Profile)", "$($w.Signal)")
    $tf = Join-Path $global:DataRoot 'wifi-target.txt'
    $tgt = ''
    if (Test-Path -LiteralPath $tf) { try { $tgt = (Get-Content -LiteralPath $tf -Raw -ErrorAction Stop).Trim() } catch {} }
    Emit 'WTARGET' @($tgt)
}

$action = $env:WB_ACTION
$a1 = $env:WB_A1
$a2 = $env:WB_A2
try {
    switch ($action) {
        'info'      { $a = Get-TargetAdapter; if ($a) { Emit 'ADAPTER' @($a.InterfaceDescription, $a.Status, $(if (Test-IsLan $a) { 'lan' } else { 'wifi' })) } else { Emit 'ADAPTER' @('ไม่พบการ์ดเครือข่าย', '-', 'none') }; Send-Link }
        'upd_check' { Check-Update $a1 }
        'upd_install' { Upd-Install }
        'nt_run' { Run-Traffic }
        'nt_kill' { Nt-Kill $a1 }
        'gm_run' { Run-GameMon $a1 }
        'gm_hist' { Gm-Hist }
        'gm_hist_clear' { Gm-HistClear }
        'nt_rule_set' { Nt-RuleSet $a1 }
        'nt_rule_del' { Nt-RuleDel $a1 }
        'nt_quota_reset' { Nt-QuotaReset $a1 }
        'nt_rules_clear' { Nt-RulesClear }
        'nt_rules_list' { Nt-List }
        'nt_select' { Nt-Select $a1 }
        'tool_check' { Tool-Check $a1 }
        'tool_install' { Tool-Install $a1 }
        'preflight' { Run-Preflight }
        'diag_all' { Run-DiagAll }
        'bloat_run' { Run-Bloat }
        'adb_install' { Adb-Install }
        'fastcli_install' { Tool-Install 'fastcli' }
        'speed_test' { Speed-Test $a1 $a2 }
        'speed_hist' { Speed-Hist }
        'dev_scan' { Dev-Scan }
        'dev_vendor' { Dev-Vendor }
        'dev_name' { Dev-Name $a1 $a2 }
        'dev_list' { Dev-Emit }
        'report_info' { Run-Report }
        'link_get'  { Send-Link }
        'link_set'  {
            if ($a1 -notin 'auto', 'wifi', 'lan') { throw 'โหมดการ์ดไม่ถูกต้อง' }
            if (-not (Test-Path $global:DataRoot)) { New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null }
            Set-Content -Path $global:LinkFile -Value $a1 -Encoding ASCII
            Log "✔ เลือกการ์ดที่ใช้: $a1"; Send-Link
        }
        'lan_info'  { Lan-Info }
        'tweaks'    {
            foreach ($t in $global:Tweaks) { Emit 'TWEAK' @($t.Id, $t.Group, $t.Name, $t.Risk, $t.Desc) }
            Emit 'PRESET' @('balanced', ($global:PresetBalanced -join ','))
            Emit 'PRESET' @('game', ($global:PresetGame -join ','))
            Emit 'PRESET' @('stable', ($global:PresetStable -join ','))
            Emit 'PRESET' @('save', ($global:PresetSave -join ','))
            Send-Support; Refresh-Tweaks; Send-Checks
        }
        'caps'      { Send-Caps; Send-Checks }
        'checks'    { Refresh-Tweaks; Send-Checks }
        'wd_pref'   { New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null; $f = Join-Path $global:DataRoot 'watchdog.on'; if ($a1 -eq 'on') { Set-Content -Path $f -Value '1' } else { Remove-Item -Path $f -ErrorAction SilentlyContinue }; Log "ตั้ง Watchdog = $a1" }
        'wd_run'    { Run-Watchdog $a1 }
        'vpn_run'   { Run-Vpn $a1 }
        'vg_fetch'  { Vpn-GateFetch }
        'vg_add'    { Vpn-GateAdd $a1 }
        'ks_off'    { Ks-Off $false }
        'ks_status' { Ks-Status }
        'ks_recover' { Ks-Recover }
        'vpn_guifix' { Vpn-GuiFix }
        'vpn_dnsleak' { Vpn-DnsLeak }
        'vpn_env'   { Vpn-Env }
        'vpn_ping'  { Vpn-Ping $a1 }
        'vpn_geo'   { Vpn-GeoAll }
        'vpn_list'  { Vpn-List }
        'vpn_del'   { Vpn-Delete $a1; Vpn-List }
        'mon_run'   { Run-Monitor $a1 }
        'mon_pref'  { New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null; $f = Join-Path $global:DataRoot 'monitor.on'; if ($a1 -eq 'on') { Set-Content -Path $f -Value '1' } else { Remove-Item -Path $f -ErrorAction SilentlyContinue } }
        'hist_load' { Load-History $a1 }
        'hist_clear' { Remove-Item -Path $global:HistFile -ErrorAction SilentlyContinue; Log '✔ ล้างประวัติแล้ว' }
        'game_list' { List-Games }
        'game_ping' { Ping-Game $a1 }
        'ip_precheck' { [void](Wait-WifiLink); $global:RecIp = $a1; [void](Precheck-Ip $a1) }
        'phone_status'  { [void](Phone-Status $false) }
        'phone_install' { Phone-Install }
        'phone_grant'   { Phone-Grant }
        'phone_all'     { Phone-All }
        'phone_launch'  { Phone-Launch }
        'quick'     { Log '== โหมดด่วน =='; Clear-NetCaches; Renew-Ip }
        'balanced'  { Log '== โหมดสมดุล =='; Apply-Ids $global:PresetBalanced; Set-Dns $CF 'Cloudflare' }
        'game'      { Log '== โหมดเล่นเกม =='; Apply-Ids $global:PresetGame; Set-Dns $CF 'Cloudflare'; Log 'ลองรีสตาร์ท Wi-Fi/เครื่องเพื่อให้ครบทุกค่า' }
        'stable'    { Log '== โหมดแก้ไม่เสถียร =='; Apply-Ids $global:PresetStable; Restart-WlanSvc; [void](Apply-DriverRecommended $true) }
        'save'      { Log '== โหมดประหยัดเน็ต =='; Apply-Ids $global:PresetSave }
        'deep'      { Log '== ล้างลึก =='; Reset-Stack }
        'allsafe'   { Log '== ทำทุกอย่าง =='; Apply-Ids ($global:PresetBalanced + $global:PresetStable); Set-Dns $CF 'Cloudflare'; [void](Apply-DriverRecommended $false); Restart-Wifi }
        'revertall' { Revert-All }
        'restartwifi' { Restart-Wifi }
        'dns_cf'    { Set-Dns $CF 'Cloudflare' }
        'dns_google'{ Set-Dns @('8.8.8.8', '8.8.4.4') 'Google' }
        'dns_quad9' { Set-Dns @('9.9.9.9', '149.112.112.112') 'Quad9' }
        'dns_doh'   { Set-Dns $CF 'Cloudflare'; foreach ($ip in $CF) { Enable-Doh $ip 'https://cloudflare-dns.com/dns-query' } }
        'dns_auto'  { Reset-DnsAuto }
        'dns_bench' { Test-DnsSpeed }
        'dns_flush' { Flush-Dns }
        'dns_show'  { $a = Need-Wifi; Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex | Where-Object { $_.AddressFamily -eq 2 } | ForEach-Object { Log "   DNS IPv4: $(if ($_.ServerAddresses) { $_.ServerAddresses -join ', ' } else { '(อัตโนมัติ)' })" } }
        'tw_apply'  { $sel = Sel-Tweaks $a1; Backup-Tweaks $sel; foreach ($t in $sel) { Apply-One $t }; Refresh-Tweaks; Log 'บางค่าต้องรีสตาร์ทเครื่องหรือเชื่อมต่อ Wi-Fi ใหม่จึงจะเห็นผล' }
        'tw_revert' { foreach ($t in (Sel-Tweaks $a1)) { Revert-One $t }; Refresh-Tweaks }
        'tw_status' { Refresh-Tweaks }
        'drv_load'  { Load-Driver }
        'drv_set'   {
            $a = Need-Wifi
            try {
                Set-NetAdapterAdvancedProperty -Name $a.Name -DisplayName $a1 -DisplayValue $a2 -ErrorAction Stop
                Start-Sleep -Seconds 3
                $now = (Get-NetAdapterAdvancedProperty -Name $a.Name -DisplayName $a1 -ErrorAction SilentlyContinue).DisplayValue
                if ($now -eq $a2) { Step 'driver' 'ok' $a1 $a2; $global:Res.ok++ } else { Step 'driver' 'warn' $a1 "สั่งแล้วแต่ค่าที่อ่านกลับมาเป็น '$now'"; $global:Res.ok++ }
            } catch { Step 'driver' 'bad' $a1 $_.Exception.Message; $global:Res.fail++ }
            Load-Driver
        }
        'drv_rec'   { Log '== ตั้งค่าไดรเวอร์ตามที่แนะนำ =='; [void](Apply-DriverRecommended $true); Load-Driver }
        'drv_reset' { $a = Need-Wifi; Reset-NetAdapterAdvancedProperty -Name $a.Name -DisplayName '*' -ErrorAction Stop; Step 'driver' 'ok' 'รีเซ็ตค่าไดรเวอร์เป็นค่าเริ่มต้น'; $global:Res.ok++; Start-Sleep -Seconds 3; Load-Driver }
        'prof_load' { Load-Profiles }
        'prof_top'  {
            $a = Need-Wifi
            Run-Native 'netsh' @('wlan', 'set', 'profileorder', "name=$a1", "interface=$($a.Name)", 'priority=1')
            New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null
            Set-Content -Path (Join-Path $global:DataRoot 'wifi-target.txt') -Value $a1 -Encoding UTF8
            Run-Native 'netsh' @('wlan', 'connect', "name=$a1", "interface=$($a.Name)")
            Log "กำลังเชื่อมต่อ $a1 และตั้งเป็นอันดับ 1…"
            $w = Wait-ProfileConnected $a1
            if ($w.Connected -and $w.Profile -eq $a1) { Log "✔ เชื่อมต่อ $a1 แล้ว ตั้งเป็นเครือข่ายเป้าหมายให้ระบบต่ออัตโนมัติเลือกตัวนี้เมื่อหลุด" }
            else { Log "⚠ ยังเชื่อมต่อ $a1 ไม่สำเร็จ (ลองใหม่อีกครั้ง หรือตรวจรหัสผ่าน/ระยะสัญญาณ)" }
            Load-Profiles
        }
        'prof_auto' { Run-Native 'netsh' @('wlan', 'set', 'profileparameter', "name=$a1", 'connectionmode=auto'); Load-Profiles }
        'prof_manual' { Run-Native 'netsh' @('wlan', 'set', 'profileparameter', "name=$a1", 'connectionmode=manual'); Load-Profiles }
        'prof_unmetered' { Run-Native 'netsh' @('wlan', 'set', 'profileparameter', "name=$a1", 'cost=Unrestricted'); Load-Profiles }
        'prof_key'  { $k = (Get-Native 'netsh' @('wlan', 'show', 'profile', "name=$a1", 'key=clear')) | Where-Object { $_ -match 'Key Content' }; if ($k) { Log "รหัสผ่านของ $a1 : $(($k -split ':', 2)[1].Trim())" } else { Log "ℹ ไม่พบรหัสผ่านของ $a1" }; Load-Profiles }
        'prof_del'  { Run-Native 'netsh' @('wlan', 'delete', 'profile', "name=$a1"); Load-Profiles }
        'prof_connect' {
            $a = Need-Wifi
            New-Item -ItemType Directory -Path $global:DataRoot -Force | Out-Null
            Set-Content -Path (Join-Path $global:DataRoot 'wifi-target.txt') -Value $a1 -Encoding UTF8
            $r = Run-Native 'netsh' @('wlan', 'connect', "name=$a1", "interface=$($a.Name)")
            Log "กำลังเชื่อมต่อ $a1…"
            $w = Wait-ProfileConnected $a1
            if ($w.Connected -and $w.Profile -eq $a1) { Log "✔ เชื่อมต่อ $a1 แล้ว ตั้งเป็นเครือข่ายเป้าหมายให้ระบบต่ออัตโนมัติเลือกตัวนี้เมื่อหลุด" }
            else { Log "⚠ ยังเชื่อมต่อ $a1 ไม่สำเร็จ (ลองใหม่อีกครั้ง หรือตรวจรหัสผ่าน/ระยะสัญญาณ)" }
            Load-Profiles
        }
        'wlansvc'   { Restart-WlanSvc }
        'ip_all'    { [void](Wait-WifiLink); Set-Ipv4Auto; Check-Ipv4; Scan-Ipv4 }
        'ip_check'  { [void](Wait-WifiLink); Check-Ipv4 }
        'ip_scan'   { [void](Wait-WifiLink); Scan-Ipv4 }
        'ip_static' { [void](Wait-WifiLink); $c = Get-Ipv4Ctx; if (-not $c.Ip) { throw 'ยังไม่มี IPv4' }; $global:RecIp = $a1; $global:RecPrefix = $c.Ip.PrefixLength; Apply-StaticRec }
        'ip_auto'   { [void](Wait-WifiLink); Set-Ipv4Auto; Check-Ipv4 }
        'conn'      { Show-Conn }
        'channels'  { Scan-Channels }
        'ping'      { Test-Ping }
        'speed'     { Test-Speed }
        'wlanreport'{ Show-WlanReport }
        'adapter'   { Show-AdapterInfo }
        'proxy'     { Show-Proxy }
        'proxyreset'{ Run-Native 'netsh' @('winhttp', 'reset', 'proxy') }
        'reg_tcpip' { Open-Regedit 'Computer\HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters' }
        'reg_policy'{ Open-Regedit 'Computer\HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Microsoft\Windows' }
        'gpedit'    { Open-Gpedit }
        'devmgmt'   { Start-Process devmgmt.msc }
        'ncpa'      { Start-Process ncpa.cpl }
        'services'  { Start-Process services.msc }
        'wifisettings' { Start-Process 'ms-settings:network-wifi' }
        'restorepoint' { New-RestorePoint }
        'backupdir' { New-Item -ItemType Directory -Path $global:BackupRoot -Force | Out-Null; Start-Process explorer.exe $global:BackupRoot }
        'restorebackup' { Restore-Backup }
        default     { throw "ไม่รู้จักคำสั่ง: $action" }
    }
    if ($global:RecIp -and $action -in 'ip_all', 'ip_scan') { Emit 'REC' @($global:RecIp) }
    if ($action -notin 'wd_run', 'mon_run', 'vpn_run', 'nt_run', 'gm_run') { Send-Result }
} catch {
    Log "✘ ผิดพลาด: $($_.Exception.Message)"
    exit 1
}
