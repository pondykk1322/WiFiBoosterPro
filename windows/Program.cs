using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("WiFi Booster Pro")]
[assembly: AssemblyProduct("WiFi Booster Pro")]
[assembly: AssemblyVersion("5.8.8.0")]

namespace WiFiBooster
{
    // ข้อความ UI ฝั่ง C# (กล่องโต้ตอบ/ถาดระบบ) สองภาษา ภาษาเริ่มต้นคือไทย
    static class L
    {
        public static bool En;
        static readonly Dictionary<string, string> D = new Dictionary<string, string> {
            { "โปรแกรมต้องใช้สิทธิ์ผู้ดูแลระบบ (Administrator) จึงจะปรับค่าเครือข่ายได้", "The app needs Administrator rights to change network settings" },
            { "เปิดหน้าต่าง", "Open window" },
            { "ออกจากโปรแกรม", "Quit" },
            { "ยังทำงานอยู่เบื้องหลัง คลิกขวาที่ไอคอนเพื่อเปิดหรือออก", "Still running in the background. Right-click the icon to open or quit" },
            { "กำลังทำงานอยู่ ต้องการปิดโปรแกรมใช่หรือไม่?", "The app is busy. Close it anyway?" },
            { "เปิดหน้าจอโปรแกรมไม่ได้\n\n", "The app screen could not be opened\n\n" },
            { "\n\nลองปิดโปรแกรมนี้ที่ค้างอยู่ใน Task Manager (WiFi Booster Pro และ msedgewebview2) แล้วเปิดใหม่\nหรือติดตั้ง Microsoft Edge WebView2 Runtime (ตัวติดตั้ง Setup.exe มีให้ในตัว)", "\n\nTry closing any stuck copy in Task Manager (WiFi Booster Pro and msedgewebview2), then reopen it\nor install Microsoft Edge WebView2 Runtime (the Setup.exe installer includes it)" },
            { "\n\nสร้างไฟล์รายงานไว้ให้แล้ว ส่งไฟล์นี้มาได้เลย:\n", "\n\nA report file was created for you. Please send this file:\n" },
            { "เชื่อมต่อ VPN", "Connect VPN" },
            { "ยังไม่มีโปรไฟล์ VPN (เพิ่มได้ในหน้า VPN)", "No VPN profiles yet (add one on the VPN page)" },
            { "กำลังเชื่อมต่อ VPN: ", "Connecting VPN: " },
            { "เลือกไฟล์ .ovpn และไฟล์ใบรับรอง/คีย์ที่เกี่ยวข้อง", "Choose the .ovpn file and any related certificate/key files" },
            { "ไฟล์ OpenVPN และใบรับรอง", "OpenVPN and certificate files" },
            { "ทุกไฟล์", "All files" },
            { "เลือกรูปภาพ / GIF", "Choose image / GIF" },
            { "ไฟล์รูปภาพ", "Image files" }
        };
        public static void Init()
        {
            try { foreach (string line in File.ReadAllLines(Path.Combine(MainForm.DataDir(), "prefs.txt"), Encoding.UTF8)) if (line.Trim() == "lang=en") En = true; } catch (Exception) { }
        }
        public static string T(string s) { string r; return (En && D.TryGetValue(s, out r)) ? r : s; }
    }

    static class Program
    {
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main(string[] args)
        {
            L.Init();
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
            {
                try
                {
                    ProcessStartInfo p = new ProcessStartInfo(Application.ExecutablePath);
                    p.Arguments = string.Join(" ", args);
                    p.Verb = "runas";
                    p.UseShellExecute = true;
                    Process.Start(p);
                }
                catch (Exception) { MessageBox.Show(L.T("โปรแกรมต้องใช้สิทธิ์ผู้ดูแลระบบ (Administrator) จึงจะปรับค่าเครือข่ายได้"), "WiFi Booster Pro"); }
                return;
            }
            Application.Run(new MainForm(Array.IndexOf(args, "--tray") >= 0));
        }
    }

    // หน้าต่างแสดง UI (HTML/CSS/JS) และรันคำสั่ง PowerShell ให้
    class MainForm : Form
    {
        WebView2 web = new WebView2();
        bool busy, loaded;
        readonly Dictionary<string, Process> bg = new Dictionary<string, Process>();
        readonly object wdLock = new object();
        readonly HashSet<string> bgStopping = new HashSet<string>();
        readonly Dictionary<string, string> bgInterval = new Dictionary<string, string>();

        NotifyIcon tray;
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
        const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20, DWMWA_CAPTION_COLOR = 35, DWMWA_TEXT_COLOR = 36, DWMWA_BORDER_COLOR = 34;
        // ทำให้แถบหัวหน้าต่างเป็นธีมมืดเข้ากับตัวแอป (รองรับ Windows 11; บน Windows 10 ไม่มีผลแต่ไม่พัง)
        void ApplyDarkTitleBar()
        {
            try
            {
                int on = 1; DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref on, 4);
                int cap = ColorTranslator.ToWin32(Color.FromArgb(14, 22, 42)); DwmSetWindowAttribute(Handle, DWMWA_CAPTION_COLOR, ref cap, 4);
                int txt = ColorTranslator.ToWin32(Color.FromArgb(226, 232, 245)); DwmSetWindowAttribute(Handle, DWMWA_TEXT_COLOR, ref txt, 4);
                int brd = ColorTranslator.ToWin32(Color.FromArgb(30, 41, 66)); DwmSetWindowAttribute(Handle, DWMWA_BORDER_COLOR, ref brd, 4);
            }
            catch (Exception) { }
        }
        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); ApplyDarkTitleBar(); }

        // เมนูคลิกขวาที่ไอคอนถาดระบบ: ธีมมืดเรียบคลีนแบบเดียวกับตัวแอป (แนวเดียวกับเมนูของ Discord แต่ไม่ก็อปของเขา)
        static readonly Color TrayBg = Color.FromArgb(22, 30, 50), TrayHover = Color.FromArgb(37, 48, 77), TrayInk = Color.FromArgb(226, 232, 245), TrayMuted = Color.FromArgb(140, 152, 180);
        class TrayColors : ProfessionalColorTable
        {
            public override Color ToolStripDropDownBackground { get { return TrayBg; } }
            public override Color ImageMarginGradientBegin { get { return TrayBg; } }
            public override Color ImageMarginGradientMiddle { get { return TrayBg; } }
            public override Color ImageMarginGradientEnd { get { return TrayBg; } }
            public override Color MenuBorder { get { return Color.FromArgb(44, 56, 86); } }
            public override Color MenuItemBorder { get { return Color.Transparent; } }
            public override Color MenuItemSelected { get { return TrayHover; } }
            public override Color MenuItemSelectedGradientBegin { get { return TrayHover; } }
            public override Color MenuItemSelectedGradientEnd { get { return TrayHover; } }
            public override Color MenuItemPressedGradientBegin { get { return TrayHover; } }
            public override Color MenuItemPressedGradientEnd { get { return TrayHover; } }
            public override Color SeparatorDark { get { return Color.FromArgb(44, 56, 86); } }
            public override Color SeparatorLight { get { return Color.FromArgb(44, 56, 86); } }
        }
        class TrayRenderer : ToolStripProfessionalRenderer
        {
            public TrayRenderer() : base(new TrayColors()) { RoundedEdges = false; }
            protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
            {
                e.TextColor = e.Item.Enabled ? TrayInk : TrayMuted;
                base.OnRenderItemText(e);
            }
            protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
            {
                Rectangle b = e.Item.ContentRectangle;
                using (Pen p = new Pen(Color.FromArgb(44, 56, 86))) e.Graphics.DrawLine(p, b.Left + 10, b.Height / 2, b.Right - 10, b.Height / 2);
            }
            protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e) { }
        }
        ContextMenuStrip BuildTrayMenu()
        {
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Renderer = new TrayRenderer();
            menu.BackColor = TrayBg;
            menu.ForeColor = TrayInk;
            menu.Font = new Font("Segoe UI", 9.5f);
            menu.ShowImageMargin = false;
            menu.Padding = new Padding(6, 10, 6, 10);

            Panel headPanel = new Panel { Size = new Size(206, 46), BackColor = TrayBg, Margin = new Padding(0) };
            try
            {
                if (Icon != null)
                {
                    PictureBox pic = new PictureBox { Image = Icon.ToBitmap(), SizeMode = PictureBoxSizeMode.Zoom, Size = new Size(30, 30), Location = new Point(10, 8), BackColor = Color.Transparent };
                    headPanel.Controls.Add(pic);
                }
            }
            catch (Exception) { }
            Label t1 = new Label { Text = "WiFi Booster Pro", ForeColor = TrayInk, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), AutoSize = true, Location = new Point(48, 7), BackColor = Color.Transparent };
            Label t2 = new Label { Text = L.T("เร่งความเร็ว Wi-Fi"), ForeColor = TrayMuted, Font = new Font("Segoe UI", 8.25f), AutoSize = true, Location = new Point(48, 24), BackColor = Color.Transparent };
            headPanel.Controls.Add(t1); headPanel.Controls.Add(t2);
            ToolStripControlHost headHost = new ToolStripControlHost(headPanel) { Margin = new Padding(0), Padding = new Padding(0), AutoSize = false };
            menu.Items.Add(headHost);
            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem vpnIt = new ToolStripMenuItem(L.T("เชื่อมต่อ VPN")) { Padding = new Padding(8, 5, 8, 5) };
            vpnIt.DropDown.Renderer = new TrayRenderer();
            vpnIt.DropDown.BackColor = TrayBg;
            vpnIt.DropDown.ForeColor = TrayInk;
            vpnIt.DropDown.Font = menu.Font;
            vpnIt.DropDownOpening += delegate { PopulateVpnMenu(vpnIt); };
            menu.Items.Add(vpnIt);
            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem openIt = new ToolStripMenuItem(L.T("เปิดหน้าต่าง")) { Padding = new Padding(8, 5, 8, 5) };
            openIt.Click += delegate { ShowMain(); };
            ToolStripMenuItem quitIt = new ToolStripMenuItem(L.T("ออกจากโปรแกรม")) { Padding = new Padding(8, 5, 8, 5) };
            quitIt.Click += delegate { Quit(); };
            menu.Items.Add(openIt);
            menu.Items.Add(quitIt);
            menu.Opening += delegate
            {
                using (GraphicsPath gp = RoundRect(new Rectangle(0, 0, menu.Width, menu.Height), 10)) menu.Region = new Region(gp);
            };
            return menu;
        }
        // เติมเมนูย่อย "เชื่อมต่อ VPN" ด้วยโปรไฟล์ .ovpn ที่ผู้ใช้เคยนำเข้าไว้เท่านั้น (ไม่ใช่รายชื่อ VPN Gate สาธารณะ)
        void PopulateVpnMenu(ToolStripMenuItem vpnIt)
        {
            vpnIt.DropDownItems.Clear();
            string[] files;
            try { files = Directory.GetFiles(VpnDir(), "*.ovpn"); } catch (Exception) { files = new string[0]; }
            Array.Sort(files, StringComparer.OrdinalIgnoreCase);
            if (files.Length == 0)
            {
                vpnIt.DropDownItems.Add(new ToolStripMenuItem(L.T("ยังไม่มีโปรไฟล์ VPN (เพิ่มได้ในหน้า VPN)")) { Enabled = false });
                return;
            }
            Dictionary<string, string> flags = ReadVpnFlags();
            foreach (string f in files)
            {
                string name = Path.GetFileNameWithoutExtension(f);
                if (!VpnName.IsMatch(name)) continue;
                ToolStripMenuItem it = new ToolStripMenuItem(name);
                string code;
                if (flags.TryGetValue(name, out code))
                {
                    Image img = LoadFlag(code);
                    if (img != null) it.Image = img;
                }
                it.Click += delegate { VpnStart(new Dictionary<string, object> { { "name", name } }); ShowConnectBalloon(name); };
                vpnIt.DropDownItems.Add(it);
            }
        }
        // อ่านรหัสประเทศล่าสุดต่อโปรไฟล์ที่ engine.ps1 บันทึกไว้ (vpn\flags.tsv) เพื่อแสดงธงโดยไม่ต้องรอ WebView โหลด
        Dictionary<string, string> ReadVpnFlags()
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            try
            {
                string f = Path.Combine(VpnDir(), "flags.tsv");
                if (File.Exists(f))
                    foreach (string line in File.ReadAllLines(f, Encoding.UTF8))
                    {
                        int i = line.IndexOf('\t');
                        if (i > 0) d[line.Substring(0, i)] = line.Substring(i + 1).Trim();
                    }
            }
            catch (Exception) { }
            return d;
        }
        static readonly Dictionary<string, Image> flagCache = new Dictionary<string, Image>();
        static Image LoadFlag(string code)
        {
            if (string.IsNullOrEmpty(code)) return null;
            code = code.ToLowerInvariant();
            Image cached;
            if (flagCache.TryGetValue(code, out cached)) return cached;
            Image img = null;
            try
            {
                string p = Path.Combine(HomeDir(), "flags", code + ".png");
                if (File.Exists(p)) img = Image.FromFile(p);
            }
            catch (Exception) { }
            flagCache[code] = img;
            return img;
        }
        void ShowConnectBalloon(string name)
        {
            try { tray.BalloonTipTitle = "WiFi Booster Pro"; tray.BalloonTipText = L.T("กำลังเชื่อมต่อ VPN: ") + name; tray.ShowBalloonTip(2500); } catch (Exception) { }
        }
        static GraphicsPath RoundRect(Rectangle r, int radius)
        {
            GraphicsPath p = new GraphicsPath();
            int d = radius * 2;
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }
        bool reallyQuit, trayStart;
        readonly object prefLock = new object();

        // แบบพกพา: ถ้ามีไฟล์ portable.txt ข้างโปรแกรม จะเก็บข้อมูลไว้ในโฟลเดอร์ Data ข้างโปรแกรมแทน
        static bool Portable() { return File.Exists(Path.Combine(HomeDir(), "portable.txt")); }

        internal static string DataDir()
        {
            if (Portable()) return Path.Combine(HomeDir(), "Data");
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WiFiBoosterPro");
        }

        // โฟลเดอร์แยกต่างหากสำหรับรูปพื้นหลังที่ผู้ใช้เลือกเองเท่านั้น (map เป็น virtual host ให้ WebView2 โหลดได้
        // จึงต้องแยกจาก DataDir() หลัก เพื่อไม่ให้ไฟล์อื่น เช่น prefs.txt หรือใบรับรอง VPN ถูกเปิดให้หน้าเว็บอ่านได้ไปด้วย)
        internal static string BgDir() { return Path.Combine(DataDir(), "bg"); }

        // เก็บค่าตั้งค่าของโปรแกรม (ธีม ฯลฯ) เป็นไฟล์ข้อความ key=value เพราะหน้าเว็บที่ฝังไว้ใช้ localStorage ไม่ได้
        Dictionary<string, string> ReadPrefs()
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            try
            {
                string f = Path.Combine(DataDir(), "prefs.txt");
                if (File.Exists(f))
                    foreach (string line in File.ReadAllLines(f, Encoding.UTF8))
                    {
                        int i = line.IndexOf('=');
                        if (i > 0 && Regex.IsMatch(line.Substring(0, i), "^[a-z0-9._]{1,30}$") && Regex.IsMatch(line.Substring(i + 1), "^[A-Za-z0-9._:,/ -]{0,60}$"))
                            d[line.Substring(0, i)] = line.Substring(i + 1);
                    }
            }
            catch (Exception) { }
            return d;
        }

        void SetPref(string k, string v)
        {
            if (k == null || v == null || !Regex.IsMatch(k, "^[a-z0-9._]{1,30}$") || !Regex.IsMatch(v, "^[A-Za-z0-9._:,/ -]{0,60}$")) return;
            if (k == "lang") L.En = v == "en";
            lock (prefLock)
            {
                try
                {
                    Dictionary<string, string> d = ReadPrefs();
                    d[k] = v;
                    Directory.CreateDirectory(DataDir());
                    List<string> lines = new List<string>();
                    foreach (KeyValuePair<string, string> kv in d) lines.Add(kv.Key + "=" + kv.Value);
                    File.WriteAllLines(Path.Combine(DataDir(), "prefs.txt"), lines.ToArray(), Encoding.UTF8);
                }
                catch (Exception) { }
            }
        }

        // พื้นหลังแอปแบบรูปภาพ/GIF ที่ผู้ใช้เลือกเอง (ตั้งค่า > รูปลักษณ์ > พื้นหลัง)
        // เก็บเป็นไฟล์จริงในโฟลเดอร์ข้อมูลของโปรแกรม ไม่ใช่ pref ข้อความ เพราะรูปภาพใหญ่เกินขีดจำกัดของ SetPref
        void SetBgImage(Dictionary<string, object> m)
        {
            try
            {
                string ext = m.ContainsKey("ext") ? Convert.ToString(m["ext"]) : "";
                string b64 = m.ContainsKey("val") ? Convert.ToString(m["val"]) : "";
                if (!Regex.IsMatch(ext, "^(png|jpg|jpeg|gif|webp)$")) { Send("line", "✘ ไม่รองรับไฟล์รูปภาพชนิดนี้"); return; }
                if (string.IsNullOrEmpty(b64) || b64.Length > 16000000) { Send("line", "✘ ไฟล์รูปใหญ่เกินไป (ไม่เกิน 12 MB)"); return; }
                byte[] bytes;
                try { bytes = Convert.FromBase64String(b64); } catch (Exception) { Send("line", "✘ อ่านไฟล์รูปไม่สำเร็จ"); return; }
                Directory.CreateDirectory(BgDir());
                foreach (string f in Directory.GetFiles(BgDir(), "background.*")) { try { File.Delete(f); } catch (Exception) { } }
                File.WriteAllBytes(Path.Combine(BgDir(), "background." + ext), bytes);
                SetPref("bg.ext", ext);
                SetPref("bg.on", "1");
                Post("bg", ext, true);
            }
            catch (Exception ex) { Send("line", "✘ ตั้งพื้นหลังไม่สำเร็จ: " + ex.Message); }
        }
        void ClearBgImage()
        {
            try { foreach (string f in Directory.GetFiles(BgDir(), "background.*")) { try { File.Delete(f); } catch (Exception) { } } } catch (Exception) { }
            SetPref("bg.on", "0");
            Post("bg", "", true);
        }

        bool BgAlive()
        {
            lock (wdLock)
            {
                foreach (KeyValuePair<string, Process> kv in bg)
                    try { if (kv.Value != null && !kv.Value.HasExited) return true; } catch (Exception) { }
            }
            return false;
        }

        void ShowMain()
        {
            Show();
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
        }

        void Quit()
        {
            reallyQuit = true;
            Close();
        }

        static int RunHidden(string exe, string args)
        {
            try
            {
                ProcessStartInfo p = new ProcessStartInfo(exe, args);
                p.CreateNoWindow = true;
                p.UseShellExecute = false;
                p.RedirectStandardOutput = true;
                p.RedirectStandardError = true;
                using (Process pr = Process.Start(p))
                {
                    pr.StandardOutput.ReadToEnd();
                    pr.StandardError.ReadToEnd();
                    pr.WaitForExit(20000);
                    return pr.ExitCode;
                }
            }
            catch (Exception) { return -1; }
        }

        // เปิดอัตโนมัติผ่าน Windows Startup จริง (HKCU Run key) ขึ้นในรายการ Startup Apps ของ Windows
        // (Settings > Apps > Startup) แทน Task Scheduler เดิม
        const string RunValueName = "WiFiBoosterPro";
        static Microsoft.Win32.RegistryKey RunKey(bool write)
        {
            return Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", write);
        }
        void FixAutostartPath()
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    string want = "\"" + Application.ExecutablePath + "\" --tray";
                    object cur;
                    using (Microsoft.Win32.RegistryKey k = RunKey(false)) { cur = k == null ? null : k.GetValue(RunValueName); }
                    if (cur == null) return; // ยังไม่ได้เปิดใช้งาน ไม่ต้องทำอะไร
                    string curS = ("" + cur);
                    if (curS.IndexOf(Application.ExecutablePath, StringComparison.OrdinalIgnoreCase) >= 0) return;
                    using (Microsoft.Win32.RegistryKey k = RunKey(true)) { if (k != null) k.SetValue(RunValueName, want); }
                }
                catch (Exception) { }
            });
        }

        // เปิดเว็บเครื่องมือวัดความเร็วในเบราว์เซอร์ปกติ เฉพาะรายการที่กำหนดไว้ตายตัวนี้ (หน้าเว็บส่งมาแค่ชื่อรหัส ไม่ใช่ URL)
        static readonly Dictionary<string, string> ExtLinks = new Dictionary<string, string>
        {
            { "speedtest", "https://www.speedtest.net/" },
            { "fast", "https://fast.com/" },
            { "google", "https://www.google.com/search?q=internet+speed+test" },
            { "cloudflare", "https://speed.cloudflare.com/" },
            { "waveform", "https://www.waveform.com/tools/bufferbloat" },
            { "testmy", "https://testmy.net/" },
            { "fastcli", "https://github.com/sindresorhus/fast-cli" }
        };
        void OpenExt(string id)
        {
            string url;
            if (id == null || !ExtLinks.TryGetValue(id, out url)) return;
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch (Exception) { }
        }

        void Autostart(string mode)
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    if (mode == "on")
                    {
                        using (Microsoft.Win32.RegistryKey k = RunKey(true)) { if (k != null) k.SetValue(RunValueName, "\"" + Application.ExecutablePath + "\" --tray"); }
                    }
                    else if (mode == "off")
                    {
                        using (Microsoft.Win32.RegistryKey k = RunKey(true)) { if (k != null && k.GetValue(RunValueName) != null) k.DeleteValue(RunValueName); }
                    }
                }
                catch (Exception) { }
                bool on = false;
                try { using (Microsoft.Win32.RegistryKey k = RunKey(false)) { on = k != null && k.GetValue(RunValueName) != null; } } catch (Exception) { }
                Post("autostart", on ? "on" : "off", true);
            });
        }

        public MainForm(bool startInTray)
        {
            trayStart = startInTray;
            Text = "WiFi Booster Pro";
            BackColor = Color.FromArgb(11, 18, 34);
            float scale;
            using (Graphics g = CreateGraphics()) scale = g.DpiX / 96f;
            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            Size = new Size(Math.Min((int)(1200 * scale), area.Width), Math.Min((int)(820 * scale), area.Height));
            MinimumSize = new Size(Math.Min((int)(820 * scale), area.Width), Math.Min((int)(600 * scale), area.Height));
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); }
            catch (Exception) { }
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = BackColor;
            Controls.Add(web);
            Load += delegate { Start(); };
            tray = new NotifyIcon();
            tray.Icon = Icon ?? SystemIcons.Application;
            tray.Text = "WiFi Booster Pro";
            ContextMenuStrip menu = BuildTrayMenu();
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { ShowMain(); };
            tray.Visible = true;
            if (trayStart)
            {
                // ห้ามซ่อนหน้าต่างระหว่างที่ WebView2 กำลังเริ่มทำงาน จะเกิด E_ABORT: โปร่งใสไว้ก่อน แล้วค่อยซ่อนเมื่อพร้อม
                ShowInTaskbar = false;
                Opacity = 0;
                hidePending = true;
            }
            FormClosing += delegate(object o, FormClosingEventArgs e)
            {
                // ถ้ามีงานเบื้องหลัง (Watchdog / บันทึกคุณภาพ / โปรไฟล์ตามโปรแกรม) ทำงานอยู่ ให้ย่อเก็บไว้ที่ถาดระบบแทนการปิด
                if (!reallyQuit && e.CloseReason == CloseReason.UserClosing && BgAlive())
                {
                    e.Cancel = true;
                    Hide(); // ย่อเก็บไว้ที่ถาดระบบเงียบๆ ไม่แจ้งเตือน
                    return;
                }
                if (busy && MessageBox.Show(L.T("กำลังทำงานอยู่ ต้องการปิดโปรแกรมใช่หรือไม่?"), Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) e.Cancel = true;
                else { StopWatchdog(); RestoreKillSwitch(); tray.Visible = false; tray.Dispose(); }
            };
        }

        static string Resource(string name)
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using (StreamReader r = new StreamReader(s, Encoding.UTF8)) return r.ReadToEnd();
        }

        string Page()
        {
            Dictionary<string, string> pd = ReadPrefs();
            if (Portable()) pd["portable"] = "1";
            pd["ver"] = System.Reflection.Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
            pd["bg.dir"] = "https://wbpbg.local"; // virtual host ที่ map ไปที่ BgDir() จริง (ดู SetVirtualHostNameToFolderMapping)
            string prefs = new JavaScriptSerializer().Serialize(pd).Replace("<", "\\u003c");
            return Resource("index.html")
                .Replace("<link rel=\"stylesheet\" href=\"ui.css\">", "<script>window.__prefs=" + prefs + ";</script><style>" + Resource("ui.css") + "</style>")
                .Replace("<script src=\"lang-en.js\"></script>", "<script>" + Resource("lang-en.js") + "</script>")
                .Replace("<script src=\"i18n.js\"></script>", "<script>" + Resource("i18n.js") + "</script>")
                .Replace("<script src=\"ui.js\"></script>", "<script>" + Resource("ui.js") + "</script>")
                .Replace("<script src=\"flags.js\"></script>", "<script>" + Resource("flags.js") + "</script>")
                .Replace("<script src=\"app.js\"></script>", "<script>" + Resource("app.js") + "</script>");
        }

        // สร้าง WebView2 ใหม่ทุกครั้งที่ลองซ้ำ เพราะตัวที่ล้มเหลวแล้วใช้ต่อไม่ได้
        WebView2 NewWeb()
        {
            WebView2 w = new WebView2();
            w.Dock = DockStyle.Fill;
            w.DefaultBackgroundColor = BackColor;
            return w;
        }

        bool hidePending;

        void FinishTrayStart()
        {
            if (!hidePending) return;
            hidePending = false;
            try { Hide(); } catch (Exception) { }
            Opacity = 1; ShowInTaskbar = true;
        }

        async void Start()
        {
            string baseDir = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string[] dirs = new string[] {
                Path.Combine(baseDir, "WiFiBoosterPro"),
                Path.Combine(baseDir, "WiFiBoosterPro", "wv2b"),
                Path.Combine(Path.GetTempPath(), "WiFiBoosterPro-wv2"),
                Path.Combine(Path.GetTempPath(), "WiFiBoosterPro-wv2-" + Guid.NewGuid().ToString("N"))
            };
            Exception last = null;
            for (int i = 0; i < dirs.Length + 1; i++)
            {
                try
                {
                    if (i > 0)
                    {
                        // ลองใหม่: สร้างตัวแสดงผลใหม่ แล้วเปลี่ยนโฟลเดอร์ข้อมูลของ WebView2
                        await System.Threading.Tasks.Task.Delay(700);
                        Controls.Remove(web);
                        try { web.Dispose(); } catch (Exception) { }
                        web = NewWeb();
                        Controls.Add(web);
                        web.BringToFront();
                    }
                    string data = dirs[Math.Min(i, dirs.Length - 1)];
                    try { Directory.CreateDirectory(data); } catch (Exception) { }
                    CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, data, null);
                    await web.EnsureCoreWebView2Async(env);
                    CoreWebView2Settings s = web.CoreWebView2.Settings;
                    s.AreDefaultContextMenusEnabled = false;
                    s.AreDevToolsEnabled = false;
                    s.IsStatusBarEnabled = false;
                    s.IsZoomControlEnabled = false;
                    // แสดงเฉพาะหน้าที่ฝังมากับโปรแกรม ห้ามนำทางไปที่อื่น
                    web.CoreWebView2.NavigationStarting += delegate(object o, CoreWebView2NavigationStartingEventArgs e)
                    {
                        if (loaded) e.Cancel = true;
                        loaded = true;
                    };
                    web.CoreWebView2.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
                    web.CoreWebView2.WebMessageReceived += OnMessage;
                    // หน้าแอปโหลดด้วย NavigateToString (origin เป็น null) ซึ่ง Chromium/WebView2 จะบล็อกไม่ให้โหลดไฟล์ผ่าน file:// เสมอ
                    // (นี่คือสาเหตุจริงที่รูปพื้นหลังที่ผู้ใช้เลือกไม่เคยแสดงผลเลยทุกรอบที่ผ่านมา) ต้อง map โฟลเดอร์เก็บรูปพื้นหลัง
                    // ให้เป็น virtual host (เหมือนเสิร์ฟผ่าน https) แทน ถึงจะโหลดได้จริงจากหน้าที่โหลดด้วย NavigateToString
                    try
                    {
                        Directory.CreateDirectory(BgDir());
                        web.CoreWebView2.SetVirtualHostNameToFolderMapping("wbpbg.local", BgDir(), CoreWebView2HostResourceAccessKind.Allow);
                    }
                    catch (Exception) { }
                    web.CoreWebView2.NavigateToString(Page());
                    FixAutostartPath();
                    FinishTrayStart();
                    return;
                }
                catch (Exception ex)
                {
                    last = ex;
                    if (IsDisposed || Disposing) return;
                }
            }
            hidePending = false; Opacity = 1; ShowInTaskbar = true;
            string rep = StartupReport(last, dirs);
            MessageBox.Show(this, L.T("เปิดหน้าจอโปรแกรมไม่ได้\n\n") + (last == null ? "" : last.Message) +
                L.T("\n\nลองปิดโปรแกรมนี้ที่ค้างอยู่ใน Task Manager (WiFi Booster Pro และ msedgewebview2) แล้วเปิดใหม่\nหรือติดตั้ง Microsoft Edge WebView2 Runtime (ตัวติดตั้ง Setup.exe มีให้ในตัว)") +
                (rep == null ? "" : L.T("\n\nสร้างไฟล์รายงานไว้ให้แล้ว ส่งไฟล์นี้มาได้เลย:\n") + rep), Text);
            Close();
        }

        void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                Dictionary<string, object> m = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(e.TryGetWebMessageAsString());
                string cmd = (string)m["cmd"];
                if (cmd == "savelog") SaveLog((string)m["text"]);
                if (cmd == "upd_apply") { ApplyUpdate(); return; }
                if (cmd == "openext") { OpenExt(m.ContainsKey("id") ? (string)m["id"] : null); return; }
                if (cmd == "report") { MakeReport(m.ContainsKey("text") ? (string)m["text"] : ""); return; }
                if (cmd == "wd_start") { StartBg("wd", "wd_run", m.ContainsKey("a1") ? (string)m["a1"] : "10"); return; }
                if (cmd == "vpn_save") { VpnSave(m); return; }
                if (cmd == "vpn_start") { VpnStart(m); return; }
                if (cmd == "vpn_install") { InstallOpenVpn(); return; }
                if (cmd == "vpn_stop") { StopBg("vpn"); return; }
                if (cmd == "wd_stop") { StopBg("wd"); return; }
                if (cmd == "pref") { SetPref(m.ContainsKey("key") ? (string)m["key"] : null, m.ContainsKey("val") ? (string)m["val"] : null); return; }
                if (cmd == "bg_set") { SetBgImage(m); return; }
                if (cmd == "bg_clear") { ClearBgImage(); return; }
                if (cmd == "pick_vpn") { PickVpnFiles(); return; }
                if (cmd == "pick_bg") { PickBgImage(); return; }
                if (cmd == "autostart") { Autostart(m.ContainsKey("a1") ? (string)m["a1"] : "query"); return; }
                if (cmd == "mon_start") { StartBg("mon", "mon_run", m.ContainsKey("a1") ? (string)m["a1"] : "30"); return; }
                if (cmd == "mon_stop") { StopBg("mon"); return; }
                if (cmd == "nt_start") { StartBg("nt", "nt_run", "1"); return; }
                if (cmd == "nt_stop") { StopBg("nt"); return; }
                if (cmd == "gm_start") { string gp = m.ContainsKey("a1") ? Convert.ToString(m["a1"]) : ""; if (Regex.IsMatch(gp, "^[0-9]{1,9}$")) { StopBg("gm"); StartBg("gm", "gm_run", null, gp); } return; }
                if (cmd == "gm_stop") { StopBg("gm"); return; }
                if (cmd == "balloon") { string bt = m.ContainsKey("title") ? (string)m["title"] : ""; string bx = m.ContainsKey("text") ? (string)m["text"] : ""; if (bt.Length > 60) bt = bt.Substring(0, 60); if (bx.Length > 200) bx = bx.Substring(0, 200); try { tray.ShowBalloonTip(6000, bt, bx, ToolTipIcon.Warning); } catch { } return; }
                if (cmd != "run") return;
                if (busy) { Send("line", "⚠ กำลังทำงานอื่นอยู่ รอให้เสร็จก่อน"); Post("rejected", "", false); return; }
                string action = (string)m["action"], a1 = (string)m["a1"], a2 = (string)m["a2"];
                if (!Regex.IsMatch(action, "^[a-z0-9_]+$")) return;
                busy = true;
                Thread t = new Thread(delegate() { Execute(action, a1, a2); });
                t.IsBackground = true;
                t.Start();
            }
            catch (Exception ex) { Send("line", "✘ " + ex.Message); }
        }

        void Send(string type, string text) { Post(type, text, true); }

        void Post(string type, string text, bool ok)
        {
            Dictionary<string, object> m = new Dictionary<string, object>();
            m["t"] = type;
            m["s"] = text;
            m["ok"] = ok;
            try
            {
                BeginInvoke((MethodInvoker)delegate
                {
                    if (type == "done") busy = false;
                    if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(m));
                });
            }
            catch (InvalidOperationException) { }
        }

        void PostObj(Dictionary<string, object> m)
        {
            try
            {
                BeginInvoke((MethodInvoker)delegate
                {
                    if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(m));
                });
            }
            catch (InvalidOperationException) { }
        }

        // เลือกไฟล์ .ovpn/ใบรับรอง ด้วยกล่องเลือกไฟล์จริงของ Windows (เชื่อถือได้กว่า input[type=file] ที่ซ่อนไว้ใน WebView2)
        void PickVpnFiles()
        {
            try
            {
                using (OpenFileDialog dlg = new OpenFileDialog())
                {
                    dlg.Title = L.T("เลือกไฟล์ .ovpn และไฟล์ใบรับรอง/คีย์ที่เกี่ยวข้อง");
                    dlg.Filter = L.T("ไฟล์ OpenVPN และใบรับรอง") + "|*.ovpn;*.crt;*.key;*.pem;*.p12;*.pfx|" + L.T("ทุกไฟล์") + "|*.*";
                    dlg.Multiselect = true;
                    if (dlg.ShowDialog(this) != DialogResult.OK) { PostObj(new Dictionary<string, object> { { "t", "picked_vpn" }, { "files", new object[0] } }); return; }
                    List<object> outFiles = new List<object>();
                    foreach (string path in dlg.FileNames)
                    {
                        try
                        {
                            FileInfo fi = new FileInfo(path);
                            bool bin = Regex.IsMatch(fi.Extension, "^\\.(p12|pfx)$", RegexOptions.IgnoreCase);
                            long cap = bin ? 65536 : 262144;
                            if (fi.Length > cap) { Send("line", "✘ " + fi.Name + " ใหญ่เกินไป"); continue; }
                            Dictionary<string, object> fo = new Dictionary<string, object>();
                            fo["name"] = fi.Name;
                            fo["size"] = fi.Length;
                            if (bin) fo["b64"] = Convert.ToBase64String(File.ReadAllBytes(path));
                            else fo["text"] = File.ReadAllText(path, Encoding.UTF8);
                            outFiles.Add(fo);
                        }
                        catch (Exception ex) { Send("line", "✘ อ่านไฟล์ไม่สำเร็จ: " + ex.Message); }
                    }
                    PostObj(new Dictionary<string, object> { { "t", "picked_vpn" }, { "files", outFiles } });
                }
            }
            catch (Exception ex) { Send("line", "✘ เปิดหน้าต่างเลือกไฟล์ไม่สำเร็จ: " + ex.Message); }
        }

        // เลือกรูปพื้นหลังด้วยกล่องเลือกไฟล์จริงของ Windows เช่นกัน แล้วตั้งค่าให้ทันที (ไม่ต้องผ่าน base64 จากฝั่งเว็บ)
        void PickBgImage()
        {
            try
            {
                using (OpenFileDialog dlg = new OpenFileDialog())
                {
                    dlg.Title = L.T("เลือกรูปภาพ / GIF");
                    dlg.Filter = L.T("ไฟล์รูปภาพ") + "|*.png;*.jpg;*.jpeg;*.gif;*.webp";
                    dlg.Multiselect = false;
                    if (dlg.ShowDialog(this) != DialogResult.OK) return;
                    string path = dlg.FileName;
                    string ext = Path.GetExtension(path).TrimStart('.').ToLowerInvariant();
                    if (!Regex.IsMatch(ext, "^(png|jpg|jpeg|gif|webp)$")) { Send("line", "✘ รองรับเฉพาะ PNG, JPG, GIF, WebP"); return; }
                    FileInfo fi = new FileInfo(path);
                    if (fi.Length > 12 * 1024 * 1024) { Send("line", "✘ ไฟล์รูปใหญ่เกินไป (ไม่เกิน 12 MB)"); return; }
                    Directory.CreateDirectory(BgDir());
                    foreach (string f in Directory.GetFiles(BgDir(), "background.*")) { try { File.Delete(f); } catch (Exception) { } }
                    File.Copy(path, Path.Combine(BgDir(), "background." + ext), true);
                    SetPref("bg.ext", ext);
                    SetPref("bg.on", "1");
                    Post("bg", ext, true);
                }
            }
            catch (Exception ex) { Send("line", "✘ ตั้งพื้นหลังไม่สำเร็จ: " + ex.Message); }
        }

        void SaveLog(string text)
        {
            try
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "WiFiBooster");
                Directory.CreateDirectory(dir);
                string file = Path.Combine(dir, "log-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".txt");
                File.WriteAllText(file, text, Encoding.UTF8);
                Send("saved", "บันทึกแล้วที่ " + file);
            }
            catch (Exception ex) { Send("saved", "บันทึกไม่ได้: " + ex.Message); }
        }

        static string Redact(string t)
        {
            if (t == null) return "";
            t = Regex.Replace(t, "(?i)\\b([0-9a-f]{2}[:-]){5}[0-9a-f]{2}\\b", "xx:xx:xx:xx:xx:xx");
            try { string u = Environment.UserName; if (!string.IsNullOrEmpty(u) && u.Length > 1) t = Regex.Replace(t, "\\b" + Regex.Escape(u) + "\\b", "<user>", RegexOptions.IgnoreCase); } catch (Exception) { }
            return t;
        }

        static string Wv2Version()
        {
            try { return CoreWebView2Environment.GetAvailableBrowserVersionString(); }
            catch (Exception ex) { return "ไม่พบ (" + ex.Message + ")"; }
        }

        string ReportHeader()
        {
            StringBuilder b = new StringBuilder();
            b.AppendLine("WiFi Booster Pro รายงานปัญหา");
            b.AppendLine("เวลา: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss zzz"));
            b.AppendLine("เวอร์ชันโปรแกรม: " + System.Reflection.Assembly.GetExecutingAssembly().GetName().Version.ToString(3) + (Portable() ? " (พกพา)" : ""));
            b.AppendLine("ตำแหน่งโปรแกรม: " + HomeDir());
            b.AppendLine("Windows: " + Environment.OSVersion + " | 64-bit OS=" + Environment.Is64BitOperatingSystem + " | 64-bit process=" + Environment.Is64BitProcess);
            b.AppendLine("WebView2 (ที่ .NET เห็น): " + Wv2Version());
            try { b.AppendLine("Edge WebView2 ที่กำลังรัน: " + Process.GetProcessesByName("msedgewebview2").Length + " โปรเซส"); } catch (Exception) { }
            try { foreach (KeyValuePair<string, string> kv in ReadPrefs()) b.AppendLine("ตั้งค่า " + kv.Key + " = " + kv.Value); } catch (Exception) { }
            return b.ToString();
        }

        static string ReportDir()
        {
            string d = Path.Combine(DataDir(), "reports");
            Directory.CreateDirectory(d);
            return d;
        }

        void MakeReport(string log)
        {
            Thread t = new Thread(delegate()
            {
                try
                {
                    StringBuilder b = new StringBuilder(ReportHeader());
                    try
                    {
                        using (Process p = new Process())
                        {
                            p.StartInfo = EngineInfo("report_info", "", "");
                            p.Start();
                            p.StandardInput.Write(Convert.ToBase64String(Encoding.UTF8.GetBytes(Resource("engine.ps1"))));
                            p.StandardInput.Close();
                            System.Threading.Tasks.Task<string> err = System.Threading.Tasks.Task.Factory.StartNew<string>(delegate { return p.StandardError.ReadToEnd(); });
                            string o = p.StandardOutput.ReadToEnd();
                            if (!p.WaitForExit(40000)) { try { p.Kill(); } catch (Exception) { } b.AppendLine("(เอนจินตอบช้าเกิน 40 วินาที)"); }
                            b.AppendLine(o);
                            string e = err.Result;
                            if (!string.IsNullOrEmpty(e)) { b.AppendLine("=== ข้อผิดพลาดจากเอนจิน ==="); b.AppendLine(e); }
                        }
                    }
                    catch (Exception ex) { b.AppendLine("เรียกเอนจินไม่ได้: " + ex.Message); }
                    b.AppendLine();
                    b.AppendLine("=== บันทึกในหน้าต่าง (log) ===");
                    b.AppendLine(log ?? "");
                    string file = Path.Combine(ReportDir(), "report-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".txt");
                    File.WriteAllText(file, Redact(b.ToString()), new UTF8Encoding(true));
                    try { Process.Start("explorer.exe", "/select,\"" + file + "\""); } catch (Exception) { }
                    Send("saved", "สร้างรายงานแล้ว: " + file);
                }
                catch (Exception ex) { Send("saved", "สร้างรายงานไม่ได้: " + ex.Message); }
            });
            t.IsBackground = true; t.Start();
        }

        string StartupReport(Exception ex, string[] dirs)
        {
            try
            {
                StringBuilder b = new StringBuilder(ReportHeader());
                b.AppendLine();
                b.AppendLine("=== เปิดหน้าจอไม่สำเร็จ ===");
                b.AppendLine(ex == null ? "(ไม่มีข้อมูล)" : ex.ToString());
                b.AppendLine("โฟลเดอร์ข้อมูล WebView2 ที่ลอง: " + string.Join(" | ", dirs));
                string file = Path.Combine(ReportDir(), "startup-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".txt");
                File.WriteAllText(file, Redact(b.ToString()), new UTF8Encoding(true));
                return file;
            }
            catch (Exception) { return null; }
        }

        static string HomeDir()
        {
            return AppDomain.CurrentDomain.BaseDirectory.TrimEnd(new char[] { '\\' });
        }

        ProcessStartInfo EngineInfo(string action, string a1, string a2)
        {
            {
                ProcessStartInfo p = new ProcessStartInfo();
                p.FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
                // ส่งสคริปต์ผ่าน stdin จะได้ไม่ต้องเขียนไฟล์ .ps1 ลงดิสก์
                p.Arguments = "-NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -Command \"& ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))))\"";
                p.UseShellExecute = false;
                p.CreateNoWindow = true;
                p.RedirectStandardInput = true;
                p.RedirectStandardOutput = true;
                p.RedirectStandardError = true;
                p.StandardOutputEncoding = Encoding.UTF8;
                p.EnvironmentVariables["WB_ACTION"] = action;
                p.EnvironmentVariables["WB_A1"] = a1 ?? "";
                p.EnvironmentVariables["WB_A2"] = a2 ?? "";
                p.EnvironmentVariables["WB_HOME"] = HomeDir();
                p.EnvironmentVariables["WB_DATA"] = DataDir();
                p.EnvironmentVariables["WB_VER"] = System.Reflection.Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
                return p;
            }
        }

        void StartBg(string key, string action, string interval, string raw = null)
        {
            lock (wdLock)
            {
                Process old;
                if (bg.TryGetValue(key, out old) && old != null && !old.HasExited) return;
                if (raw != null) interval = raw;
                else if (interval == null || !Regex.IsMatch(interval, "^[0-9]{1,3}$")) interval = "10";
                if (key == "wd") bgInterval["wd"] = interval;
                Process proc = new Process();
                proc.StartInfo = EngineInfo(action, interval, "");
                proc.OutputDataReceived += delegate(object o, DataReceivedEventArgs e) { if (e.Data != null) Send("line", e.Data); };
                proc.EnableRaisingEvents = true;
                proc.Exited += delegate
                {
                    bool stopping;
                    lock (wdLock) { stopping = bgStopping.Remove(key); }
                    // ระบบต่อเน็ตอัตโนมัติ (watchdog): ถ้ากระบวนการพื้นหลังหยุดเองกะทันหัน (ไม่ใช่เพราะผู้ใช้กดปิด)
                    // ให้เริ่มใหม่ให้อัตโนมัติ ไม่ต้องให้ผู้ใช้กดเปิดเองอีกครั้ง ตามที่ขอให้ "ไม่ต้องปิดเอง"
                    if (key == "wd" && !stopping)
                    {
                        Send("line", "🛡 ระบบต่อเน็ตอัตโนมัติหยุดกะทันหัน กำลังเริ่มใหม่ให้อัตโนมัติ…");
                        string iv;
                        if (!bgInterval.TryGetValue("wd", out iv) || iv == null) iv = "30";
                        System.Threading.Timer t = null;
                        t = new System.Threading.Timer(delegate
                        {
                            try { StartBg("wd", "wd_run", iv); } catch (Exception) { }
                            t.Dispose();
                        }, null, 3000, System.Threading.Timeout.Infinite);
                        return;
                    }
                    Post(key + "_end", "", true);
                };
                try
                {
                    proc.Start();
                    proc.BeginOutputReadLine();
                    proc.BeginErrorReadLine();
                    proc.StandardInput.Write(Convert.ToBase64String(Encoding.UTF8.GetBytes(Resource("engine.ps1"))));
                    proc.StandardInput.Close();
                    bg[key] = proc;
                }
                catch (Exception ex) { Send("line", "✘ เริ่มงานเบื้องหลังไม่ได้: " + ex.Message); }
            }
        }

        void StopBg(string key)
        {
            lock (wdLock)
            {
                bgStopping.Add(key);
                Process p;
                try { if (bg.TryGetValue(key, out p) && p != null && !p.HasExited) p.Kill(); } catch (Exception) { }
                bg.Remove(key);
                if (key == "vpn") KillVpn();
            }
        }

        static readonly Regex VpnName = new Regex("^[A-Za-z0-9._ -]{1,40}$");

        string VpnDir() { string d = Path.Combine(DataDir(), "vpn"); Directory.CreateDirectory(d); return d; }

        // บันทึกไฟล์ .ovpn ที่ผู้ใช้นำเข้า (ตรวจชื่อและขนาดก่อน)
        void VpnSave(Dictionary<string, object> m)
        {
            string name = m.ContainsKey("name") ? (string)m["name"] : null, text = m.ContainsKey("text") ? (string)m["text"] : null;
            if (name == null || text == null || !VpnName.IsMatch(name)) { Send("line", "✘ ชื่อโปรไฟล์ไม่ถูกต้อง (ใช้ตัวอักษร ตัวเลข ช่องว่าง . _ - ไม่เกิน 40 ตัว)"); return; }
            if (text.Length > 262144 || text.IndexOf("remote") < 0) { Send("line", "✘ ไฟล์ไม่ใช่ .ovpn ที่ใช้ได้ (ไม่มีคำสั่ง remote หรือใหญ่เกินไป)"); return; }
            File.WriteAllText(Path.Combine(VpnDir(), name + ".ovpn"), text, new UTF8Encoding(false));
            Send("line", "✔ นำเข้าโปรไฟล์ " + name + " แล้ว");
        }

        void VpnStart(Dictionary<string, object> m)
        {
            string name = m.ContainsKey("name") ? (string)m["name"] : null;
            if (name == null || !VpnName.IsMatch(name)) return;
            string run = Path.Combine(VpnDir(), "run"); Directory.CreateDirectory(run);
            string auth = Path.Combine(run, "auth.txt");
            try { File.Delete(auth); } catch (Exception) { }
            string u = m.ContainsKey("user") ? (string)m["user"] : "", p = m.ContainsKey("pass") ? (string)m["pass"] : "";
            if (!string.IsNullOrEmpty(u))
            {
                if (u.Length > 128 || p.Length > 256 || u.IndexOfAny(new char[] { '\r', '\n' }) >= 0 || p.IndexOfAny(new char[] { '\r', '\n' }) >= 0) { Send("line", "✘ ชื่อผู้ใช้หรือรหัสผ่านมีอักขระที่ใช้ไม่ได้"); return; }
                File.WriteAllText(auth, u + "\r\n" + p + "\r\n", new UTF8Encoding(false));
            }
            // ตัวเลือกความปลอดภัย (Kill switch / กัน DNS รั่ว / อนุญาตเครือข่ายในบ้าน) ส่งเป็นไฟล์ 0/1 เท่านั้น
            StringBuilder opt = new StringBuilder();
            foreach (string k in new string[] { "ks", "nodns", "lan" })
            {
                string v = m.ContainsKey(k) ? Convert.ToString(m[k]) : "0";
                opt.Append(k).Append('=').Append(v == "1" ? "1" : "0").Append("\r\n");
            }
            File.WriteAllText(Path.Combine(run, "opts.txt"), opt.ToString(), Encoding.ASCII);
            StartBg("vpn", "vpn_run", null, name);
        }

        // ติดตั้ง OpenVPN จากไฟล์ที่แพ็กมากับโปรแกรม (ชื่อไฟล์ตายตัว ไม่รับพาธจากหน้าเว็บ)
        void InstallOpenVpn()
        {
            string msi = Path.Combine(HomeDir(), "OpenVPN-amd64.msi");
            string arch = (Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ?? Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") ?? "").ToUpperInvariant();
            if (!File.Exists(msi)) { Send("line", "✘ ไม่พบไฟล์ติดตั้ง OpenVPN ที่มากับโปรแกรม โหลดเองจาก openvpn.net/community-downloads"); return; }
            if (arch != "AMD64") { Send("line", "✘ ตัวติดตั้งที่แพ็กมาเป็นรุ่น x64 เครื่องนี้เป็น " + arch + " โหลดรุ่นที่ตรงกับเครื่องจาก openvpn.net/community-downloads"); return; }
            Send("line", "… กำลังติดตั้ง OpenVPN (อาจมีหน้าต่างขออนุญาตของ Windows)");
            ThreadPool.QueueUserWorkItem(delegate
            {
                int code = -1;
                try
                {
                    ProcessStartInfo p = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "msiexec.exe"), "/i \"" + msi + "\" /passive /norestart");
                    p.UseShellExecute = true; p.Verb = "runas";
                    using (Process pr = Process.Start(p)) { pr.WaitForExit(); code = pr.ExitCode; }
                }
                catch (Exception ex) { Send("line", "✘ ติดตั้ง OpenVPN ไม่ได้: " + ex.Message); }
                Send("line", code == 0 || code == 3010 ? "✔ ติดตั้ง OpenVPN เสร็จแล้ว" : "✘ ติดตั้ง OpenVPN ไม่สำเร็จ (รหัส " + code + ")");
                Post("vpn_installed", code == 0 || code == 3010 ? "ok" : "fail", true);
            });
        }

        void KillVpn()
        {
            try
            {
                string run = Path.Combine(DataDir(), "vpn", "run");
                string pf = Path.Combine(run, "openvpn.pid");
                if (File.Exists(pf))
                {
                    int pid;
                    if (int.TryParse(File.ReadAllText(pf).Trim(), out pid))
                    {
                        try { Process x = Process.GetProcessById(pid); if (x.ProcessName.ToLowerInvariant() == "openvpn") { x.Kill(); x.WaitForExit(3000); } } catch (Exception) { }
                    }
                    File.Delete(pf);
                }
                foreach (string f in new string[] { "auth.txt", "active.ovpn" }) { try { File.Delete(Path.Combine(run, f)); } catch (Exception) { } }
            }
            catch (Exception) { }
        }

        // เปิดตัวติดตั้งที่ดาวน์โหลดและตรวจ SHA256 ไว้แล้ว (path ตายตัว ไม่รับ path จากหน้าเว็บ) แล้วปิดโปรแกรมให้ตัวติดตั้งทับ
        void ApplyUpdate()
        {
            try
            {
                if (Portable()) { Send("saved", "แบบพกพาไม่รองรับอัปเดตในตัว โหลดฉบับใหม่จากหน้า GitHub"); return; }
                string dir = Path.Combine(Path.GetTempPath(), "WiFiBoosterPro-update");
                string setup = Path.Combine(dir, "WiFiBoosterPro-Setup.exe"), ver = Path.Combine(dir, "verified.txt");
                if (!File.Exists(setup) || !File.Exists(ver)) { Send("saved", "ยังไม่ได้ดาวน์โหลดอัปเดต"); return; }
                string want = File.ReadAllText(ver).Trim().ToLowerInvariant();
                string got;
                using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create())
                using (FileStream fs = File.OpenRead(setup)) got = BitConverter.ToString(h.ComputeHash(fs)).Replace("-", "").ToLowerInvariant();
                if (got != want) { Send("saved", "ไฟล์อัปเดตไม่ตรงกับค่า SHA256 ที่ตรวจไว้ จึงไม่ติดตั้ง"); return; }
                ProcessStartInfo psi = new ProcessStartInfo(setup, "/update");
                psi.UseShellExecute = true;
                Process.Start(psi);
                BeginInvoke((MethodInvoker)delegate { Quit(); });
            }
            catch (Exception ex) { Send("saved", "เปิดตัวติดตั้งไม่ได้: " + ex.Message); }
        }

        // ปิดโปรแกรมตอน Kill switch ยังทำงาน ต้องคืนค่าไฟร์วอลล์ก่อน ไม่งั้นเครื่องจะออกเน็ตไม่ได้
        void RestoreKillSwitch()
        {
            try
            {
                if (!File.Exists(Path.Combine(DataDir(), "vpn", "ks.json"))) return;
                using (Process p = new Process())
                {
                    p.StartInfo = EngineInfo("ks_off", "", "");
                    p.Start();
                    p.BeginErrorReadLine();
                    p.BeginOutputReadLine();
                    p.StandardInput.Write(Convert.ToBase64String(Encoding.UTF8.GetBytes(Resource("engine.ps1"))));
                    p.StandardInput.Close();
                    if (!p.WaitForExit(25000)) { try { p.Kill(); } catch (Exception) { } }
                }
            }
            catch (Exception) { }
        }

        void StopWatchdog()
        {
            StopBg("wd");
            StopBg("mon");
            StopBg("vpn");
            StopBg("nt");
            StopBg("gm");
        }

        void Execute(string action, string a1, string a2)
        {
            bool ok = false;
            try
            {
                ProcessStartInfo p = EngineInfo(action, a1, a2);
                using (Process proc = new Process())
                {
                    proc.StartInfo = p;
                    proc.OutputDataReceived += delegate(object o, DataReceivedEventArgs e) { if (e.Data != null) Send("line", e.Data); };
                    proc.ErrorDataReceived += delegate(object o, DataReceivedEventArgs e) { if (e.Data != null && !e.Data.StartsWith("#< CLIXML") && !e.Data.StartsWith("<Objs")) Send("line", e.Data); };
                    proc.Start();
                    proc.BeginOutputReadLine();
                    proc.BeginErrorReadLine();
                    proc.StandardInput.Write(Convert.ToBase64String(Encoding.UTF8.GetBytes(Resource("engine.ps1"))));
                    proc.StandardInput.Close();
                    proc.WaitForExit();
                    ok = proc.ExitCode == 0;
                }
            }
            catch (Exception ex) { Send("line", "✘ เรียก PowerShell ไม่ได้: " + ex.Message); }
            Post("done", action, ok);
        }
    }
}
