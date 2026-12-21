using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("WiFi Booster Pro Setup")]
[assembly: AssemblyProduct("WiFi Booster Pro")]
[assembly: AssemblyVersion("5.6.1.0")]

namespace WiFiBoosterSetup
{
    // ข้อความสองภาษา (ไทย/English) ภาษาเริ่มต้นคือไทย เก็บภาษาที่เลือกไว้ใน prefs.txt ของโปรแกรม
    static class L
    {
        public static bool En, Changed;
        static readonly Dictionary<string, string> D = new Dictionary<string, string> {
            { "(ไม่พบไฟล์ข้อตกลง)", "(license file not found)" },
            { "ตัวติดตั้ง", "Setup" },
            { "ถัดไป", "Next" },
            { "ย้อนกลับ", "Back" },
            { "ยกเลิก", "Cancel" },
            { "ยินดีต้อนรับ", "Welcome" },
            { "ข้อตกลง", "License" },
            { "ตัวเลือก", "Options" },
            { "ติดตั้ง", "Install" },
            { "เสร็จสิ้น", "Finish" },
            { "อัปเดต", "Update" },
            { "อัปเดตเป็นเวอร์ชันใหม่", "Update to the new version" },
            { "ตัวติดตั้งจะอัปเดตทับของเดิม ข้อมูลและการตั้งค่าของคุณยังอยู่", "The installer updates over the existing version. Your data and settings are kept" },
            { "ปรับ DNS การ์ดเครือข่าย และเฝ้าเน็ต Wi-Fi / สาย LAN ให้เสถียรขึ้น", "Tune network adapters and DNS, and keep Wi-Fi / LAN stable" },
            { "ปรับแต่งการ์ดเครือข่าย", "Tune network adapters" },
            { "Wi-Fi และสาย LAN\nDNS, IPv4, ไดรเวอร์", "Wi-Fi and LAN\nDNS, IPv4, drivers" },
            { "เฝ้าเน็ตอัตโนมัติ", "Auto connection watch" },
            { "ต่อใหม่เองเมื่อหลุด\nดูคุณภาพย้อนหลัง", "Reconnects by itself\nQuality history" },
            { "VPN ในตัว", "Built-in VPN" },
            { "นำเข้า .ovpn หรือใช้\nVPN Gate ฟรี", "Import .ovpn or use\nfree VPN Gate" },
            { "เครื่องมือวินิจฉัย", "Diagnostic tools" },
            { "ตรวจระบบ วัดความเร็ว\nดูอุปกรณ์ในเครือข่าย", "System check, speed test\nDevices on the network" },
            { "ใช้เวลาประมาณ 1 นาที บางขั้นตอนอาจมีหน้าต่างขอสิทธิ์ผู้ดูแลระบบ", "Takes about 1 minute. Some steps may show an administrator permission prompt" },
            { "กด \"ถัดไป\" เพื่ออ่านข้อตกลงการใช้งาน", "Press \"Next\" to read the license agreement" },
            { "ข้อตกลงการใช้งาน", "License agreement" },
            { "กรุณาอ่านให้ครบ แล้วติ๊กยอมรับก่อนไปต่อ", "Please read it fully, then accept it to continue" },
            { "ฉันได้อ่านและยอมรับข้อตกลงการใช้งาน", "I have read and accept the license agreement" },
            { "ตัวเลือกการติดตั้ง", "Installation options" },
            { "เลือกที่ติดตั้งและสิ่งที่ต้องการให้ติดตั้งไปด้วย", "Choose where to install and what to install with it" },
            { "โฟลเดอร์ติดตั้ง", "Install folder" },
            { "เลือก…", "Browse…" },
            { "สร้างทางลัดบนเดสก์ท็อป", "Create a desktop shortcut" },
            { "เปิดโปรแกรมได้เร็วขึ้น", "Open the app faster" },
            { "สร้างทางลัดในเมนู Start", "Create a Start menu shortcut" },
            { "ค้นหาโปรแกรมจากเมนู Start ได้", "Find the app from the Start menu" },
            { "ติดตั้ง OpenVPN 2.7.10", "Install OpenVPN 2.7.10" },
            { "ตรวจพบในเครื่องแล้ว ไม่จำเป็นต้องติดซ้ำ", "Already found on this PC, no need to install again" },
            { "ใช้กับฟีเจอร์ VPN (มีหน้าต่างขออนุญาต)", "Used by the VPN features (a permission prompt will appear)" },
            { "ใช้ได้เฉพาะ Windows 64-bit (x64)", "Available only on 64-bit Windows (x64)" },
            { "ติดตั้ง Microsoft Edge WebView2", "Install Microsoft Edge WebView2" },
            { "จำเป็น ไม่งั้นโปรแกรมเปิดไม่ได้ (ต้องต่อเน็ต)", "Required, otherwise the app cannot open (internet needed)" },
            { "ใช้พื้นที่ประมาณ 40 MB (รวม OpenVPN และ WebView2 ถ้าเลือก)", "Uses about 40 MB (including OpenVPN and WebView2 if selected)" },
            { "ต้องต่อเน็ต ตัวติดตั้งจะโหลดไฟล์หลักให้ตอนนี้ (ประมาณ 12 MB รวม OpenVPN และ WebView2 ถ้าเลือก)", "Needs an internet connection — the installer will download the main files now (about 12 MB, plus OpenVPN and WebView2 if selected)" },
            { "กำลังตรวจรุ่นล่าสุด…", "Checking the latest version…" },
            { "กำลังดาวน์โหลดไฟล์หลัก…", "Downloading the main files…" },
            { "ตรวจรุ่นล่าสุดบน GitHub ไม่สำเร็จ (ต้องต่อเน็ตได้ และต้องมี Release บน GitHub แล้ว)\n\nรายละเอียด: ", "Could not check the latest version on GitHub (needs an internet connection, and a Release must already exist on GitHub)\n\nDetails: " },
            { "อ่านข้อมูล Release จาก GitHub ไม่สำเร็จ\n\nรายละเอียด: ", "Could not read the Release info from GitHub\n\nDetails: " },
            { "ไม่พบไฟล์ payload.zip แนบอยู่ใน Release ล่าสุดบน GitHub (ต้องอัปโหลดไฟล์นี้แนบไปกับ Release ด้วย)", "The latest GitHub Release has no payload.zip file attached (it must be uploaded together with the Release)" },
            { "ดาวน์โหลดไฟล์หลักไม่สำเร็จ ตรวจว่าต่อเน็ตอยู่ แล้วกด \"ลองอีกครั้ง\"\n\nรายละเอียด: ", "Downloading the main files failed. Check your internet connection, then press \"Try again\"\n\nDetails: " },
            { "กำลังอัปเดต", "Updating" },
            { "กำลังติดตั้ง", "Installing" },
            { "โปรดรอสักครู่ อย่าปิดหน้าต่างนี้", "Please wait. Do not close this window" },
            { "เตรียมการ…", "Preparing…" },
            { "ติดตั้งเสร็จแล้ว", "Installation complete" },
            { "WiFi Booster Pro พร้อมใช้งาน", "WiFi Booster Pro is ready to use" },
            { "เปิดโปรแกรมตอนนี้", "Open the app now" },
            { "ลองอีกครั้ง", "Try again" },
            { "กำลังติดตั้ง…", "Installing…" },
            { "ปิด", "Close" },
            { "เลือกโฟลเดอร์ย่อย ไม่ใช่รากของไดรฟ์", "Choose a subfolder, not the root of a drive" },
            { "ที่อยู่โฟลเดอร์ไม่ถูกต้อง", "The folder path is not valid" },
            { "โปรแกรมกำลังเปิดอยู่ ต้องปิดก่อนติดตั้ง\nให้ปิดให้เลยหรือไม่", "The app is running and must be closed before installing.\nClose it for you?" },
            { "กำลังติดตั้ง WebView2 (ต้องต่อเน็ต อาจมีหน้าต่างขออนุญาต)…", "Installing WebView2 (internet needed, a permission prompt may appear)…" },
            { "ติดตั้ง WebView2 ไม่สำเร็จ (รหัส ", "WebView2 installation failed (code " },
            { ")\nตรวจว่าต่อเน็ตอยู่ แล้วรันไฟล์ MicrosoftEdgeWebview2Setup.exe ในโฟลเดอร์โปรแกรมอีกครั้ง", ")\nMake sure you are online, then run MicrosoftEdgeWebview2Setup.exe in the app folder again" },
            { "ไม่ได้ติดตั้ง WebView2 (ยกเลิกหรือไม่ได้รับสิทธิ์)\nโปรแกรมจะเปิดไม่ได้จนกว่าจะติดตั้ง", "WebView2 was not installed (cancelled or permission denied)\nThe app cannot open until it is installed" },
            { "กำลังติดตั้ง OpenVPN (อาจมีหน้าต่างขออนุญาต)…", "Installing OpenVPN (a permission prompt may appear)…" },
            { "เสร็จแล้ว", "Done" },
            { "ติดตั้งไม่สำเร็จ", "Installation failed" },
            { "อัปเดตเสร็จแล้ว", "Update complete" },
            { "WiFi Booster Pro พร้อมใช้งาน\nถ้าอยากถอนการติดตั้ง ทำได้จาก Settings > Apps", "WiFi Booster Pro is ready to use\nTo uninstall, go to Settings > Apps" },
            { "ยืนยัน", "Confirm" },
            { "กำลังถอน", "Uninstalling" },
            { "ถอนการติดตั้ง", "Uninstall" },
            { "ลบ WiFi Booster Pro ออกจากเครื่องนี้", "Remove WiFi Booster Pro from this PC" },
            { "ลบข้อมูลและการตั้งค่าด้วย", "Also delete data and settings" },
            { "ธีม ประวัติเน็ต โปรไฟล์โปรแกรม โปรไฟล์ VPN", "Theme, network history, program profiles, VPN profiles" },
            { "ค่าในระบบที่โปรแกรมเคยปรับไว้ (DNS, รีจิสทรี ฯลฯ) จะไม่ถูกย้อนกลับเอง", "System values the app changed (DNS, registry, etc.) are not reverted automatically" },
            { "ควรกด \"ยกเลิกการปรับแต่งทั้งหมด\" ในโปรแกรมก่อนถอนการติดตั้ง", "Press \"Undo all tweaks\" in the app before uninstalling" },
            { "กำลังถอนการติดตั้ง", "Uninstalling" },
            { "โปรดรอสักครู่", "Please wait" },
            { "ถอนการติดตั้งเสร็จแล้ว", "Uninstall complete" },
            { "ขอบคุณที่ใช้ WiFi Booster Pro", "Thank you for using WiFi Booster Pro" },
            { "กำลังถอน…", "Uninstalling…" },
            { "ถอนไม่สำเร็จ", "Uninstall failed" },
            { "กำลังคัดลอก ", "Copying " },
            { "กำลังตั้งค่า…", "Configuring…" },
            { "ลองปิดโปรแกรมอื่นที่เปิดอยู่ แล้วกด \"ลองอีกครั้ง\" ถ้ายังไม่ได้ ให้คลิกขวาที่ตัวติดตั้งแล้วเลือก Run as administrator\n\nรายละเอียด: ", "Try closing other open apps, then press \"Try again\". If it still fails, right-click the installer and choose Run as administrator\n\nDetails: " },
            { "ปิดโปรแกรม WiFi Booster Pro ถ้ายังเปิดอยู่ แล้วลองถอนการติดตั้งอีกครั้งจาก Settings > Apps\n\nรายละเอียด: ", "Close WiFi Booster Pro if it is still open, then try uninstalling again from Settings > Apps\n\nDetails: " }
        };
        static string PrefFile() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WiFiBoosterPro", "prefs.txt"); }
        public static void Init()
        {
            try { foreach (string line in File.ReadAllLines(PrefFile(), Encoding.UTF8)) if (line.Trim() == "lang=en") En = true; } catch (Exception) { }
        }
        public static void Save()
        {
            if (!Changed) return;
            try
            {
                string f = PrefFile(); Directory.CreateDirectory(Path.GetDirectoryName(f));
                List<string> keep = new List<string>();
                if (File.Exists(f)) foreach (string line in File.ReadAllLines(f, Encoding.UTF8)) if (!line.StartsWith("lang=")) keep.Add(line);
                keep.Add("lang=" + (En ? "en" : "th"));
                File.WriteAllLines(f, keep.ToArray(), new UTF8Encoding(false));
            }
            catch (Exception) { }
        }
        public static string T(string s) { string r; return (En && D.TryGetValue(s, out r)) ? r : s; }
    }

    static class Program
    {
        internal const string App = "WiFiBoosterPro", Title = "WiFi Booster Pro", UninstKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\WiFiBoosterPro";
        internal const string EulaVer = "1";
        [STAThread]
        static void Main(string[] args)
        {
            L.Init();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool un = false, update = false; int page = -1;
            foreach (string a in args)
            {
                string l = a.ToLowerInvariant();
                if (l == "/uninstall") un = true;
                if (l == "/update") update = true;
                if (l.StartsWith("/page=")) int.TryParse(l.Substring(6), out page); // ใช้ตรวจหน้าตาตอนพัฒนา
            }
            // ถ้าเปิดไฟล์ชื่อ Uninstall.exe (สำเนาในโฟลเดอร์ติดตั้ง) ให้เป็นโหมดถอนเสมอ
            if (string.Equals(Path.GetFileName(Application.ExecutablePath), "Uninstall.exe", StringComparison.OrdinalIgnoreCase)) un = true;
            // ติดตั้งใหม่ (ไม่ใช่อัปเดต/ถอน): ให้เลือกภาษาก่อนเข้าหน้าติดตั้ง
            if (!un && !update && page < 0)
            {
                using (LangForm lf = new LangForm()) { if (lf.ShowDialog() != DialogResult.OK) return; }
            }
            Application.Run(un ? (Form)new UninstallForm(page) : new InstallForm(update, page));
        }

        internal static string DefaultDir()
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", App);
        }

        internal static void Shortcut(string lnk, string target, string workDir, string desc)
        {
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            object sh = Activator.CreateInstance(t);
            object s = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, sh, new object[] { lnk });
            Type st = s.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, s, new object[] { target });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, s, new object[] { workDir });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, s, new object[] { desc });
            st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, s, new object[] { target + ",0" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, s, null);
        }

        internal static string Desktop() { return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory); }
        internal static string StartDir() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Title); }
        internal static string ReadResource(string name)
        {
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
                using (StreamReader r = new StreamReader(s, Encoding.UTF8)) return r.ReadToEnd().Replace("\r\n", "\n").Replace("\n", "\r\n");
            }
            catch (Exception) { return L.T("(ไม่พบไฟล์ข้อตกลง)"); }
        }
    }

    // ---------- ชุดสี/ฟอนต์/ตัวช่วยวาด ----------
    static class UI
    {
        public static readonly Color Ink = Color.FromArgb(16, 24, 40), Muted = Color.FromArgb(102, 112, 133), Line = Color.FromArgb(228, 231, 236),
            Soft = Color.FromArgb(246, 248, 252), Blue = Color.FromArgb(59, 130, 246), Cyan = Color.FromArgb(34, 184, 230), Ok = Color.FromArgb(18, 183, 106),
            Bad = Color.FromArgb(240, 68, 56), Navy = Color.FromArgb(11, 20, 62), Indigo = Color.FromArgb(31, 79, 216);
        static string fam;
        static bool Has(string n) { try { using (Font f = new Font(n, 10f)) return string.Equals(f.Name, n, StringComparison.OrdinalIgnoreCase); } catch (Exception) { return false; } }
        public static Font F(float pt, bool bold)
        {
            if (fam == null) fam = Has("Leelawadee UI") ? "Leelawadee UI" : (Has("Segoe UI") ? "Segoe UI" : "Tahoma");
            return new Font(fam, pt, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Point);
        }
        public static Color Mix(Color a, Color b, float t)
        {
            if (t < 0) t = 0; if (t > 1) t = 1;
            return Color.FromArgb((int)(a.A + (b.A - a.A) * t), (int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t));
        }
        public static GraphicsPath RR(RectangleF r, float rad)
        {
            GraphicsPath p = new GraphicsPath();
            float d = Math.Min(rad * 2, Math.Min(r.Width, r.Height));
            if (d <= 0) { p.AddRectangle(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }
        public static void Quality(Graphics g)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        }
        public static float Ease(float t) { t = Math.Max(0, Math.Min(1, t)); return 1 - (float)Math.Pow(1 - t, 3); }

        // โลโก้: ไอคอน Wi-Fi ในกรอบมน
        public static void Logo(Graphics g, RectangleF r)
        {
            using (GraphicsPath p = RR(r, r.Width * 0.26f))
            using (LinearGradientBrush b = new LinearGradientBrush(r, Blue, Cyan, 45f)) g.FillPath(b, p);
            Wifi(g, new PointF(r.X + r.Width / 2, r.Y + r.Height * 0.70f), r.Width * 0.42f, Color.White, Math.Max(2f, r.Width * 0.075f));
        }
        public static void Wifi(Graphics g, PointF c, float rad, Color col, float w)
        {
            using (Pen pen = new Pen(col, w))
            {
                pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
                for (int i = 1; i <= 3; i++)
                {
                    float r = rad * i / 3f;
                    g.DrawArc(pen, c.X - r, c.Y - r, r * 2, r * 2, 225, 90);
                }
            }
            using (SolidBrush b = new SolidBrush(col)) g.FillEllipse(b, c.X - w * 0.9f, c.Y - w * 0.9f, w * 1.8f, w * 1.8f);
        }
    }

    // ---------- ปุ่มมน มีแอนิเมชัน ----------
    class RBtn : Control
    {
        public bool Primary = true;
        float hov, target; bool down; System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
        public RBtn(string text, bool primary)
        {
            Text = text; Primary = primary; Size = new Size(120, 42); Font = UI.F(10f, true); Cursor = Cursors.Hand; TabStop = true;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.Selectable | ControlStyles.StandardClick, true);
            t.Interval = 15;
            t.Tick += delegate { hov += (target - hov) * 0.3f; if (Math.Abs(target - hov) < 0.02f) { hov = target; t.Stop(); } Invalidate(); };
        }
        void Go(float v) { target = v; t.Start(); }
        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); Go(1); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); down = false; Go(0); }
        protected override void OnMouseDown(MouseEventArgs e) { base.OnMouseDown(e); down = true; Invalidate(); }
        protected override void OnMouseUp(MouseEventArgs e) { base.OnMouseUp(e); down = false; Invalidate(); }
        protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
        protected override void OnKeyDown(KeyEventArgs e) { base.OnKeyDown(e); if (e.KeyCode == Keys.Space) { down = true; Invalidate(); } }
        protected override void OnKeyUp(KeyEventArgs e) { base.OnKeyUp(e); if (e.KeyCode == Keys.Space) { down = false; Invalidate(); OnClick(EventArgs.Empty); } }
        public void Fire() { if (Enabled && Visible) OnClick(EventArgs.Empty); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; UI.Quality(g);
            g.Clear(Parent != null ? Parent.BackColor : Color.White);
            float dy = down ? 1.5f : 0;
            RectangleF r = new RectangleF(2, 2 + dy, Width - 5, Height - 8);
            Color txt;
            if (!Enabled)
            {
                using (GraphicsPath p = UI.RR(r, 11)) using (SolidBrush b = new SolidBrush(Color.FromArgb(234, 236, 240))) g.FillPath(b, p);
                txt = Color.FromArgb(152, 162, 179);
            }
            else if (Primary)
            {
                RectangleF sh = new RectangleF(r.X + 1, r.Y + 4 - hov * 1.5f, r.Width - 2, r.Height);
                using (GraphicsPath p = UI.RR(sh, 11)) using (SolidBrush b = new SolidBrush(Color.FromArgb((int)(46 + 40 * hov), UI.Blue))) g.FillPath(b, p);
                using (GraphicsPath p = UI.RR(r, 11))
                using (LinearGradientBrush b = new LinearGradientBrush(r, UI.Mix(UI.Blue, Color.FromArgb(96, 165, 250), hov), UI.Mix(UI.Cyan, Color.FromArgb(103, 232, 249), hov), 20f)) g.FillPath(b, p);
                txt = Color.White;
            }
            else
            {
                using (GraphicsPath p = UI.RR(r, 11))
                {
                    using (SolidBrush b = new SolidBrush(UI.Mix(Color.White, UI.Soft, hov))) g.FillPath(b, p);
                    using (Pen pn = new Pen(UI.Mix(UI.Line, Color.FromArgb(180, 190, 210), hov), 1.4f)) g.DrawPath(pn, p);
                }
                txt = UI.Ink;
            }
            if (Focused && Enabled) using (GraphicsPath p = UI.RR(new RectangleF(r.X - 2, r.Y - 2, r.Width + 4, r.Height + 4), 13)) using (Pen pn = new Pen(Color.FromArgb(120, UI.Blue), 1.5f)) g.DrawPath(pn, p);
            Rectangle tr = new Rectangle((int)r.X, (int)r.Y, (int)r.Width, (int)r.Height);
            TextRenderer.DrawText(g, Text, Font, tr, txt, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
        }
    }

    // ---------- สวิตช์เปิด/ปิด ----------
    class Toggle : Control
    {
        public string Sub = "";
        bool chk; float pos; System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
        public event EventHandler CheckedChanged;
        public Toggle(string title, string sub, bool on)
        {
            Text = title; Sub = sub; chk = on; pos = on ? 1 : 0; Size = new Size(456, 54); Cursor = Cursors.Hand; TabStop = true; Font = UI.F(10.5f, true);
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.Selectable | ControlStyles.StandardClick, true);
            t.Interval = 15;
            t.Tick += delegate { float tg = chk ? 1 : 0; pos += (tg - pos) * 0.35f; if (Math.Abs(tg - pos) < 0.02f) { pos = tg; t.Stop(); } Invalidate(); };
        }
        public bool Checked
        {
            get { return chk; }
            set { if (chk == value) return; chk = value; t.Start(); if (CheckedChanged != null) CheckedChanged(this, EventArgs.Empty); }
        }
        protected override void OnClick(EventArgs e) { base.OnClick(e); if (Enabled) { Focus(); Checked = !chk; } }
        protected override void OnKeyUp(KeyEventArgs e) { base.OnKeyUp(e); if (e.KeyCode == Keys.Space && Enabled) Checked = !chk; }
        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
        protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; UI.Quality(g);
            g.Clear(Parent != null ? Parent.BackColor : Color.White);
            float a = Enabled ? 1f : 0.45f;
            RectangleF tr = new RectangleF(0, (Height - 26) / 2f, 46, 26);
            Color off = Color.FromArgb(208, 213, 221);
            Color tc = UI.Mix(off, UI.Blue, pos);
            using (GraphicsPath p = UI.RR(tr, 13)) using (SolidBrush b = new SolidBrush(Color.FromArgb((int)(255 * a), tc))) g.FillPath(b, p);
            float kx = tr.X + 3 + (tr.Width - 26) * pos;
            using (SolidBrush b = new SolidBrush(Color.FromArgb(40, 0, 0, 0))) g.FillEllipse(b, kx, tr.Y + 3.5f, 20, 20);
            using (SolidBrush b = new SolidBrush(Color.White)) g.FillEllipse(b, kx, tr.Y + 3, 20, 20);
            if (Focused) using (GraphicsPath p = UI.RR(new RectangleF(tr.X - 3, tr.Y - 3, tr.Width + 6, tr.Height + 6), 16)) using (Pen pn = new Pen(Color.FromArgb(120, UI.Blue), 1.5f)) g.DrawPath(pn, p);
            Color ink = Enabled ? UI.Ink : UI.Muted;
            TextRenderer.DrawText(g, Text, Font, new Rectangle(60, 4, Width - 60, 24), ink, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
            if (!string.IsNullOrEmpty(Sub)) TextRenderer.DrawText(g, Sub, UI.F(9f, false), new Rectangle(60, 28, Width - 60, 22), UI.Muted, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
        }
    }

    // ---------- แถบความคืบหน้า ----------
    class FBar : Control
    {
        public float Value, Shown; float phase; System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
        public FBar()
        {
            Size = new Size(456, 14);
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            t.Interval = 16; t.Tick += delegate { Shown += (Value - Shown) * 0.12f; phase += 0.02f; if (phase > 1.5f) phase = -0.3f; Invalidate(); };
            t.Start();
        }
        protected override void Dispose(bool d) { if (d) t.Dispose(); base.Dispose(d); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; UI.Quality(g);
            g.Clear(Parent != null ? Parent.BackColor : Color.White);
            RectangleF r = new RectangleF(0, 1, Width - 1, Height - 3);
            using (GraphicsPath p = UI.RR(r, r.Height / 2)) using (SolidBrush b = new SolidBrush(Color.FromArgb(234, 238, 245))) g.FillPath(b, p);
            float w = Math.Max(r.Height, r.Width * Shown / 100f);
            if (Shown <= 0.1f) return;
            RectangleF f = new RectangleF(r.X, r.Y, w, r.Height);
            using (GraphicsPath p = UI.RR(f, r.Height / 2))
            {
                using (LinearGradientBrush b = new LinearGradientBrush(new RectangleF(f.X, f.Y, Math.Max(2, f.Width), f.Height), UI.Blue, UI.Cyan, 0f)) g.FillPath(b, p);
                // แสงวิ่งผ่าน
                float sx = f.X + f.Width * phase; GraphicsState st = g.Save(); g.SetClip(p, CombineMode.Intersect);
                using (LinearGradientBrush b = new LinearGradientBrush(new RectangleF(sx - 40, f.Y, 80, f.Height), Color.FromArgb(0, 255, 255, 255), Color.FromArgb(110, 255, 255, 255), 0f))
                { ColorBlend cb = new ColorBlend(3); cb.Colors = new Color[] { Color.FromArgb(0, 255, 255, 255), Color.FromArgb(120, 255, 255, 255), Color.FromArgb(0, 255, 255, 255) }; cb.Positions = new float[] { 0, 0.5f, 1 }; b.InterpolationColors = cb; g.FillRectangle(b, sx - 40, f.Y, 80, f.Height); }
                g.Restore(st);
            }
        }
    }

    // ---------- ตารางจุดไล่แสง (โชว์ตอนดาวน์โหลด/ติดตั้ง) ----------
    class DotGrid : Control
    {
        const int Cols = 13, Rows = 5;
        readonly float[,] b = new float[Cols, Rows];
        readonly Random rnd = new Random();
        readonly System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
        public DotGrid()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            Size = new Size(480, 96);
            t.Interval = 90; t.Tick += delegate { Step(); Invalidate(); };
        }
        public void Play() { t.Start(); }
        public void Stop2() { t.Stop(); }
        void Step()
        {
            for (int x = 0; x < Cols; x++) for (int y = 0; y < Rows; y++) b[x, y] = Math.Max(0f, b[x, y] - 0.16f);
            int n = rnd.Next(2, 5);
            for (int i = 0; i < n; i++) b[rnd.Next(Cols), rnd.Next(Rows)] = 1f;
        }
        protected override void Dispose(bool d) { if (d) t.Dispose(); base.Dispose(d); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; UI.Quality(g);
            g.Clear(Parent != null ? Parent.BackColor : Color.White);
            float cw = (float)Width / Cols, ch = (float)Height / Rows, r = Math.Min(cw, ch) * 0.24f;
            for (int x = 0; x < Cols; x++)
            {
                for (int y = 0; y < Rows; y++)
                {
                    float cx = cw * (x + 0.5f), cy = ch * (y + 0.5f), k = b[x, y];
                    if (k > 0.45f)
                    {
                        float gr = r * 2.6f;
                        using (SolidBrush gb = new SolidBrush(Color.FromArgb((int)(70 * (k - 0.45f) / 0.55f), UI.Cyan))) g.FillEllipse(gb, cx - gr, cy - gr, gr * 2, gr * 2);
                    }
                    using (SolidBrush db = new SolidBrush(UI.Mix(Color.FromArgb(42, UI.Blue), UI.Cyan, k))) g.FillEllipse(db, cx - r, cy - r, r * 2, r * 2);
                }
            }
        }
    }

    // ---------- ไอคอนติ๊กถูกแบบวาดทีละเส้น ----------
    class CheckAnim : Control
    {
        float p; public bool Bad; System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
        public CheckAnim() { Size = new Size(120, 120); SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true); t.Interval = 16; t.Tick += delegate { p += 0.03f; if (p >= 1) { p = 1; t.Stop(); } Invalidate(); }; }
        public void Play() { p = 0; t.Start(); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; UI.Quality(g);
            g.Clear(Parent != null ? Parent.BackColor : Color.White);
            float s = UI.Ease(Math.Min(1f, p / 0.45f));
            float cx = Width / 2f, cy = Height / 2f, rad = Math.Min(Width, Height) * 0.42f * s;
            if (rad < 2f) return;
            Color c1 = Bad ? UI.Bad : UI.Ok, c2 = Bad ? Color.FromArgb(249, 112, 102) : Color.FromArgb(52, 211, 153);
            using (SolidBrush b = new SolidBrush(Color.FromArgb((int)(40 * s), c1))) g.FillEllipse(b, cx - rad * 1.28f, cy - rad * 1.28f, rad * 2.56f, rad * 2.56f);
            using (LinearGradientBrush b = new LinearGradientBrush(new RectangleF(cx - rad, cy - rad, rad * 2, rad * 2), c1, c2, 45f)) g.FillEllipse(b, cx - rad, cy - rad, rad * 2, rad * 2);
            float k = UI.Ease((p - 0.4f) / 0.6f);
            if (k <= 0) return;
            using (Pen pen = new Pen(Color.White, Width * 0.065f))
            {
                pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round;
                PointF[] pts;
                if (!Bad) pts = new PointF[] { new PointF(cx - rad * 0.42f, cy + rad * 0.02f), new PointF(cx - rad * 0.1f, cy + rad * 0.34f), new PointF(cx + rad * 0.45f, cy - rad * 0.30f) };
                else pts = new PointF[] { new PointF(cx - rad * 0.3f, cy - rad * 0.3f), new PointF(cx, cy), new PointF(cx + rad * 0.3f, cy + rad * 0.3f) };
                float l1 = Dist(pts[0], pts[1]), l2 = Dist(pts[1], pts[2]), cur = (l1 + l2) * k;
                if (cur <= l1) g.DrawLine(pen, pts[0], Lerp(pts[0], pts[1], cur / l1));
                else { g.DrawLine(pen, pts[0], pts[1]); g.DrawLine(pen, pts[1], Lerp(pts[1], pts[2], (cur - l1) / l2)); }
                if (Bad && k > 0.99f) { g.DrawLine(pen, new PointF(cx + rad * 0.3f, cy - rad * 0.3f), new PointF(cx - rad * 0.3f, cy + rad * 0.3f)); }
            }
        }
        static float Dist(PointF a, PointF b) { return (float)Math.Sqrt((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y)); }
        static PointF Lerp(PointF a, PointF b, float t) { return new PointF(a.X + (b.X - a.X) * t, a.Y + (b.Y - a.Y) * t); }
    }

    // ---------- การ์ดแนะนำฟีเจอร์ ----------
    class Feat : Control
    {
        int kind; string sub; Color c1, c2;
        public Feat(int kind, string title, string sub, Color c1, Color c2)
        {
            this.kind = kind; Text = title; this.sub = sub; this.c1 = c1; this.c2 = c2; Size = new Size(222, 84);
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; UI.Quality(g);
            g.Clear(Parent != null ? Parent.BackColor : Color.White);
            RectangleF r = new RectangleF(1, 1, Width - 3, Height - 3);
            using (GraphicsPath p = UI.RR(r, 14)) { using (SolidBrush b = new SolidBrush(UI.Soft)) g.FillPath(b, p); using (Pen pn = new Pen(UI.Line, 1f)) g.DrawPath(pn, p); }
            RectangleF ic = new RectangleF(14, (Height - 42) / 2f, 42, 42);
            using (GraphicsPath p = UI.RR(ic, 12)) using (LinearGradientBrush b = new LinearGradientBrush(ic, c1, c2, 45f)) g.FillPath(b, p);
            float cx = ic.X + 21, cy = ic.Y + 21;
            using (Pen pen = new Pen(Color.White, 2.4f))
            using (SolidBrush wb = new SolidBrush(Color.White))
            {
                pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round;
                if (kind == 0) UI.Wifi(g, new PointF(cx, cy + 8), 15, Color.White, 2.4f);
                else if (kind == 1) g.DrawLines(pen, new PointF[] { new PointF(cx - 13, cy + 1), new PointF(cx - 6, cy + 1), new PointF(cx - 2, cy - 9), new PointF(cx + 3, cy + 10), new PointF(cx + 7, cy + 1), new PointF(cx + 13, cy + 1) });
                else if (kind == 2) { g.DrawPolygon(pen, new PointF[] { new PointF(cx, cy - 12), new PointF(cx + 11, cy - 7), new PointF(cx + 10, cy + 5), new PointF(cx, cy + 12), new PointF(cx - 10, cy + 5), new PointF(cx - 11, cy - 7) }); g.DrawLines(pen, new PointF[] { new PointF(cx - 4, cy), new PointF(cx - 1, cy + 3), new PointF(cx + 5, cy - 3) }); }
                else { g.DrawArc(pen, cx - 12, cy - 10, 24, 24, 180, 180); g.DrawLine(pen, cx, cy + 2, cx + 6, cy - 6); g.FillEllipse(wb, cx - 2, cy, 4, 4); }
            }
            TextRenderer.DrawText(g, Text, UI.F(10f, true), new Rectangle(66, 14, Width - 72, 24), UI.Ink, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
            TextRenderer.DrawText(g, sub, UI.F(8.5f, false), new Rectangle(66, 38, Width - 72, 36), UI.Muted, TextFormatFlags.NoPadding | TextFormatFlags.WordBreak);
        }
    }

    // ---------- แถบด้านซ้าย ----------
    class Side : Control
    {
        public string[] Steps; public int Index; public string Sub = L.T("ตัวติดตั้ง"); float pulse; System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
        public Side()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            t.Interval = 40; t.Tick += delegate { pulse += 0.06f; if (pulse > 1) pulse = 0; Invalidate(new Rectangle(0, 150, Width, Height - 150)); };
            t.Start();
        }
        protected override void Dispose(bool d) { if (d) t.Dispose(); base.Dispose(d); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; UI.Quality(g);
            Rectangle r = ClientRectangle;
            using (LinearGradientBrush b = new LinearGradientBrush(r, UI.Navy, UI.Cyan, 62f))
            {
                ColorBlend cb = new ColorBlend(3); cb.Colors = new Color[] { UI.Navy, UI.Indigo, Color.FromArgb(25, 170, 214) }; cb.Positions = new float[] { 0f, 0.55f, 1f }; b.InterpolationColors = cb;
                g.FillRectangle(b, r);
            }
            // วงกลมโปร่งแสงตกแต่ง
            using (SolidBrush b = new SolidBrush(Color.FromArgb(18, 255, 255, 255))) { g.FillEllipse(b, -90, r.Height - 210, 300, 300); g.FillEllipse(b, r.Width - 110, -70, 220, 220); }
            using (SolidBrush b = new SolidBrush(Color.FromArgb(14, 255, 255, 255))) g.FillEllipse(b, 40, r.Height - 120, 240, 240);
            UI.Logo(g, new RectangleF(30, 34, 54, 54));
            TextRenderer.DrawText(g, "WiFi Booster Pro", UI.F(13.5f, true), new Rectangle(30, 100, Width - 40, 28), Color.White, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            TextRenderer.DrawText(g, Sub + " " + Assembly.GetExecutingAssembly().GetName().Version.ToString(2), UI.F(9f, false), new Rectangle(30, 128, Width - 40, 20), Color.FromArgb(190, 210, 245), TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            if (Steps == null) return;
            int y0 = 184, dy = 52, x = 44;
            for (int i = 0; i < Steps.Length; i++)
            {
                int y = y0 + i * dy;
                if (i < Steps.Length - 1) using (Pen pn = new Pen(Color.FromArgb(i < Index ? 170 : 60, 255, 255, 255), 2f)) g.DrawLine(pn, x, y + 14, x, y + dy - 14);
                bool done = i < Index, cur = i == Index;
                if (cur)
                {
                    float rr = 13 + 6 * pulse; int al = (int)(70 * (1 - pulse));
                    using (SolidBrush b = new SolidBrush(Color.FromArgb(al, 255, 255, 255))) g.FillEllipse(b, x - rr, y - rr, rr * 2, rr * 2);
                    using (SolidBrush b = new SolidBrush(Color.White)) g.FillEllipse(b, x - 11, y - 11, 22, 22);
                    using (SolidBrush b = new SolidBrush(UI.Blue)) g.FillEllipse(b, x - 5, y - 5, 10, 10);
                }
                else if (done)
                {
                    using (SolidBrush b = new SolidBrush(Color.FromArgb(235, 255, 255, 255))) g.FillEllipse(b, x - 11, y - 11, 22, 22);
                    using (Pen pn = new Pen(UI.Indigo, 2.2f)) { pn.StartCap = LineCap.Round; pn.EndCap = LineCap.Round; g.DrawLines(pn, new PointF[] { new PointF(x - 5, y), new PointF(x - 1.5f, y + 3.5f), new PointF(x + 5, y - 3.5f) }); }
                }
                else using (Pen pn = new Pen(Color.FromArgb(110, 255, 255, 255), 2f)) g.DrawEllipse(pn, x - 10, y - 10, 20, 20);
                Color tc = cur ? Color.White : (done ? Color.FromArgb(225, 255, 255, 255) : Color.FromArgb(150, 255, 255, 255));
                TextRenderer.DrawText(g, Steps[i], UI.F(10.5f, cur), new Rectangle(x + 26, y - 12, Width - x - 30, 24), tc, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.VerticalCenter);
            }
        }
    }

    // ---------- หน้าต่างหลักแบบวิซาร์ด ----------
    class Wizard : Form
    {
        protected const int W = 800, H = 560, SideW = 250, BarH = 78;
        protected Side side; protected Panel host; protected Panel bar;
        protected RBtn next, back; protected Label cancel;
        protected List<Panel> pages = new List<Panel>();
        protected int cur = -1;
        System.Windows.Forms.Timer slide = new System.Windows.Forms.Timer(); Panel slideP; int slideStart; DateTime slideT0;

        protected Wizard(string[] steps, string sub)
        {
            Text = Program.Title + " - " + sub;
            ClientSize = new Size(W, H);
            FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen; BackColor = Color.White; Font = UI.F(10f, false);
            SetStyle(ControlStyles.OptimizedDoubleBuffer, true);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
            side = new Side { Location = new Point(0, 0), Size = new Size(SideW, H), Steps = steps, Sub = sub };
            host = new Panel { Location = new Point(SideW, 0), Size = new Size(W - SideW, H - BarH), BackColor = Color.White };
            bar = new Panel { Location = new Point(SideW, H - BarH), Size = new Size(W - SideW, BarH), BackColor = Color.White };
            bar.Paint += delegate (object s, PaintEventArgs e) { using (Pen p = new Pen(UI.Line)) e.Graphics.DrawLine(p, 0, 0, bar.Width, 0); };
            next = new RBtn(L.T("ถัดไป"), true) { Size = new Size(136, 44), Location = new Point(bar.Width - 28 - 136, 17) };
            back = new RBtn(L.T("ย้อนกลับ"), false) { Size = new Size(116, 44), Location = new Point(bar.Width - 28 - 136 - 12 - 116, 17) };
            cancel = new Label { Text = L.T("ยกเลิก"), AutoSize = true, ForeColor = UI.Muted, Cursor = Cursors.Hand, Location = new Point(30, 30), Font = UI.F(10f, false), TabStop = true };
            cancel.MouseEnter += delegate { cancel.ForeColor = UI.Ink; cancel.Font = UI.F(10f, true); };
            cancel.MouseLeave += delegate { cancel.ForeColor = UI.Muted; cancel.Font = UI.F(10f, false); };
            cancel.Click += delegate { Close(); };
            bar.Controls.AddRange(new Control[] { next, back, cancel });
            Controls.AddRange(new Control[] { host, bar, side });
            slide.Interval = 12; slide.Tick += delegate
            {
                float k = UI.Ease((float)(DateTime.Now - slideT0).TotalMilliseconds / 260f);
                slideP.Left = (int)(slideStart * (1 - k));
                if (k >= 1) { slide.Stop(); slideP.Left = 0; }
            };
        }

        protected Panel NewPage()
        {
            Panel p = new Panel { Location = new Point(0, 0), Size = host.Size, BackColor = Color.White, Visible = false };
            host.Controls.Add(p); pages.Add(p); return p;
        }
        protected Label Lbl(Control parent, string text, int x, int y, int w, int h, float pt, bool bold, Color col)
        {
            Label l = new Label { Text = text, Location = new Point(x, y), Size = new Size(w, h), Font = UI.F(pt, bold), ForeColor = col, BackColor = Color.Transparent, AutoSize = false };
            parent.Controls.Add(l); return l;
        }
        protected void Head(Panel p, string title, string sub)
        {
            Lbl(p, title, 32, 22, 470, 58, 22f, true, UI.Ink).TextAlign = ContentAlignment.MiddleLeft;
            if (!string.IsNullOrEmpty(sub)) Lbl(p, sub, 34, 80, 470, 24, 10f, false, UI.Muted);
        }
        protected void Go(int i, bool animate)
        {
            if (cur >= 0 && cur < pages.Count) pages[cur].Visible = false;
            cur = i; side.Index = i; side.Invalidate();
            Panel p = pages[i];
            p.Visible = true; p.BringToFront();
            if (animate) { slideP = p; slideStart = 46; p.Left = 46; slideT0 = DateTime.Now; slide.Start(); } else p.Left = 0;
            OnPage(i);
        }
        protected virtual void OnPage(int i) { }
        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (keyData == Keys.Enter && !(ActiveControl is TextBox && ((TextBox)ActiveControl).Multiline) && !(ActiveControl is RBtn) && next.Enabled && next.Visible) { next.Fire(); return true; }
            return base.ProcessCmdKey(ref msg, keyData);
        }
        protected void Ui(MethodInvoker m) { if (IsHandleCreated && !IsDisposed) { try { BeginInvoke(m); } catch (Exception) { } } }
    }

    class InstallForm : Wizard
    {
        TextBox dir; Toggle tDesk, tStart, tVpn, tWv, tRun, tAgree; FBar bar2; Label pct, status, dlinfo, doneTitle, doneSub, optNote; CheckAnim chk; DotGrid dots; RBtn retry;
        string path; bool update; bool installing, finished, failed; float shownPct; int targetPct; System.Windows.Forms.Timer pt = new System.Windows.Forms.Timer();
        bool hasWv, hasVpn, x64; int startPage;

        public InstallForm(bool update, int previewPage) : base(new string[] { L.T("ยินดีต้อนรับ"), L.T("ข้อตกลง"), L.T("ตัวเลือก"), L.T("ติดตั้ง"), L.T("เสร็จสิ้น") }, update ? L.T("อัปเดต") : L.T("ตัวติดตั้ง"))
        {
            this.update = update;
            string arch = (Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ?? Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") ?? "").ToUpperInvariant();
            x64 = arch == "AMD64";
            hasVpn = File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "OpenVPN", "bin", "openvpn.exe"));
            hasWv = HasWebView2();
            BuildWelcome(); BuildLicense(); BuildOptions(); BuildInstall(); BuildDone();
            back.Click += delegate { if (cur == 1) Go(0, true); else if (cur == 2) Go(1, true); };
            next.Click += delegate { OnNext(); };
            pt.Interval = 16;
            pt.Tick += delegate { shownPct += (targetPct - shownPct) * 0.15f; if (Math.Abs(targetPct - shownPct) < 0.3f) shownPct = targetPct; pct.Text = ((int)Math.Round(shownPct)) + "%"; bar2.Value = targetPct; };
            pt.Start();
            startPage = 0;
            if (update)
            {
                string dirOld = null; bool eula = false;
                try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Program.UninstKey)) { if (k != null) { dirOld = k.GetValue("InstallLocation") as string; eula = (k.GetValue("EulaVersion") as string) == Program.EulaVer; } } } catch (Exception) { }
                if (!string.IsNullOrEmpty(dirOld)) dir.Text = dirOld;
                tDesk.Checked = false; tStart.Checked = false; tVpn.Checked = false; tWv.Checked = false;
                startPage = eula ? 3 : 1;
            }
            if (previewPage >= 0) startPage = previewPage;
            Shown += delegate
            {
                Go(startPage, false);
                if (update && startPage == 3 && previewPage < 0) StartInstall();
            };
        }

        // สลับภาษา: สร้างหน้าทั้งหมดใหม่ด้วยข้อความภาษาใหม่ (ใช้ได้ก่อนเริ่มติดตั้งเท่านั้น)
        void Relang()
        {
            if (installing) return;
            string d = dir != null ? dir.Text : null;
            bool a = tDesk.Checked, b = tStart.Checked, c = tVpn.Checked, w = tWv.Checked, g = tAgree.Checked;
            foreach (Panel pg in pages) { host.Controls.Remove(pg); pg.Dispose(); }
            pages.Clear();
            BuildWelcome(); BuildLicense(); BuildOptions(); BuildInstall(); BuildDone();
            if (d != null) dir.Text = d;
            tDesk.Checked = a; tStart.Checked = b; tVpn.Checked = c; tWv.Checked = w; tAgree.Checked = g;
            side.Steps = new string[] { L.T("ยินดีต้อนรับ"), L.T("ข้อตกลง"), L.T("ตัวเลือก"), L.T("ติดตั้ง"), L.T("เสร็จสิ้น") };
            side.Sub = L.T(update ? "อัปเดต" : "ตัวติดตั้ง");
            Text = Program.Title + " - " + side.Sub;
            back.Text = L.T("ย้อนกลับ"); cancel.Text = L.T("ยกเลิก");
            side.Invalidate();
            Go(0, false);
        }

        void BuildWelcome()
        {
            Panel p = NewPage();
            Head(p, update ? L.T("อัปเดตเป็นเวอร์ชันใหม่") : L.T("ยินดีต้อนรับ"), update ? L.T("ตัวติดตั้งจะอัปเดตทับของเดิม ข้อมูลและการตั้งค่าของคุณยังอยู่") : L.T("ปรับ DNS การ์ดเครือข่าย และเฝ้าเน็ต Wi-Fi / สาย LAN ให้เสถียรขึ้น"));
            Feat a = new Feat(0, L.T("ปรับแต่งการ์ดเครือข่าย"), L.T("Wi-Fi และสาย LAN\nDNS, IPv4, ไดรเวอร์"), UI.Blue, UI.Cyan);
            Feat b = new Feat(1, L.T("เฝ้าเน็ตอัตโนมัติ"), L.T("ต่อใหม่เองเมื่อหลุด\nดูคุณภาพย้อนหลัง"), Color.FromArgb(124, 58, 237), Color.FromArgb(167, 139, 250));
            Feat c = new Feat(2, L.T("VPN ในตัว"), L.T("นำเข้า .ovpn หรือใช้\nVPN Gate ฟรี"), UI.Ok, Color.FromArgb(52, 211, 153));
            Feat d = new Feat(3, L.T("เครื่องมือวินิจฉัย"), L.T("ตรวจระบบ วัดความเร็ว\nดูอุปกรณ์ในเครือข่าย"), Color.FromArgb(245, 158, 11), Color.FromArgb(251, 191, 36));
            a.Location = new Point(32, 134); b.Location = new Point(264, 134); c.Location = new Point(32, 230); d.Location = new Point(264, 230);
            p.Controls.AddRange(new Control[] { a, b, c, d });
            Lbl(p, L.T("ใช้เวลาประมาณ 1 นาที บางขั้นตอนอาจมีหน้าต่างขอสิทธิ์ผู้ดูแลระบบ"), 34, 340, 470, 22, 9.5f, false, UI.Muted);
            Lbl(p, L.T("กด \"ถัดไป\" เพื่ออ่านข้อตกลงการใช้งาน"), 34, 366, 470, 22, 9.5f, false, UI.Muted);
            // เลือกภาษา (ไทย / English) มุมบนขวาของหน้าแรก
            Label lth = new Label { Text = "ไทย", AutoSize = false, Size = new Size(44, 24), TextAlign = ContentAlignment.MiddleRight, Cursor = Cursors.Hand, BackColor = Color.Transparent, TabStop = false, Location = new Point(p.Width - 140, 6) };
            Label sep = new Label { Text = "|", AutoSize = false, Size = new Size(12, 24), TextAlign = ContentAlignment.MiddleCenter, ForeColor = UI.Line, BackColor = Color.Transparent, Location = new Point(p.Width - 94, 6) };
            Label len = new Label { Text = "English", AutoSize = false, Size = new Size(64, 24), TextAlign = ContentAlignment.MiddleLeft, Cursor = Cursors.Hand, BackColor = Color.Transparent, TabStop = false, Location = new Point(p.Width - 80, 6) };
            lth.Font = UI.F(9.5f, !L.En); lth.ForeColor = L.En ? UI.Muted : UI.Blue;
            len.Font = UI.F(9.5f, L.En); len.ForeColor = L.En ? UI.Blue : UI.Muted;
            lth.Click += delegate { if (L.En) { L.En = false; L.Changed = true; Relang(); } };
            len.Click += delegate { if (!L.En) { L.En = true; L.Changed = true; Relang(); } };
            p.Controls.AddRange(new Control[] { lth, sep, len }); lth.BringToFront(); sep.BringToFront(); len.BringToFront();
        }

        void BuildLicense()
        {
            Panel p = NewPage();
            Head(p, L.T("ข้อตกลงการใช้งาน"), L.T("กรุณาอ่านให้ครบ แล้วติ๊กยอมรับก่อนไปต่อ"));
            Panel box = new Panel { Location = new Point(32, 118), Size = new Size(476, 262), BackColor = Color.White };
            box.Paint += delegate (object s, PaintEventArgs e) { UI.Quality(e.Graphics); using (GraphicsPath gp = UI.RR(new RectangleF(0.5f, 0.5f, box.Width - 2, box.Height - 2), 12)) { using (Pen pn = new Pen(UI.Line, 1.2f)) e.Graphics.DrawPath(pn, gp); } };
            TextBox tb = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, BorderStyle = BorderStyle.None, BackColor = Color.White, ForeColor = UI.Ink, Font = UI.F(9.5f, false), Location = new Point(14, 12), Size = new Size(450, 238), Text = Program.ReadResource(L.En ? "license-en.txt" : "license.txt"), TabStop = false };
            box.Controls.Add(tb); p.Controls.Add(box);
            tb.Select(0, 0);
            tAgree = new Toggle(L.T("ฉันได้อ่านและยอมรับข้อตกลงการใช้งาน"), "", false) { Location = new Point(32, 398), Size = new Size(476, 40) };
            tAgree.CheckedChanged += delegate { next.Enabled = cur != 1 || tAgree.Checked; };
            p.Controls.Add(tAgree);
        }

        void BuildOptions()
        {
            Panel p = NewPage();
            Head(p, L.T("ตัวเลือกการติดตั้ง"), L.T("เลือกที่ติดตั้งและสิ่งที่ต้องการให้ติดตั้งไปด้วย"));
            Lbl(p, L.T("โฟลเดอร์ติดตั้ง"), 34, 118, 300, 22, 9.5f, true, UI.Ink);
            Panel fb = new Panel { Location = new Point(32, 144), Size = new Size(366, 40), BackColor = Color.White };
            fb.Paint += delegate (object s, PaintEventArgs e) { UI.Quality(e.Graphics); using (GraphicsPath gp = UI.RR(new RectangleF(0.5f, 0.5f, fb.Width - 2, fb.Height - 2), 10)) using (Pen pn = new Pen(UI.Line, 1.2f)) e.Graphics.DrawPath(pn, gp); };
            dir = new TextBox { BorderStyle = BorderStyle.None, Location = new Point(12, 10), Width = 342, Font = UI.F(9.5f, false), Text = Program.DefaultDir(), BackColor = Color.White, ForeColor = UI.Ink };
            fb.Controls.Add(dir); p.Controls.Add(fb);
            RBtn br = new RBtn(L.T("เลือก…"), false) { Size = new Size(98, 44), Location = new Point(410, 142) };
            br.Click += delegate { using (FolderBrowserDialog d = new FolderBrowserDialog()) { if (d.ShowDialog() == DialogResult.OK) dir.Text = Path.Combine(d.SelectedPath, Program.App); } };
            p.Controls.Add(br);
            tDesk = new Toggle(L.T("สร้างทางลัดบนเดสก์ท็อป"), L.T("เปิดโปรแกรมได้เร็วขึ้น"), true) { Location = new Point(32, 208) };
            tStart = new Toggle(L.T("สร้างทางลัดในเมนู Start"), L.T("ค้นหาโปรแกรมจากเมนู Start ได้"), true) { Location = new Point(32, 266) };
            tVpn = new Toggle(L.T("ติดตั้ง OpenVPN 2.7.10"), hasVpn ? L.T("ตรวจพบในเครื่องแล้ว ไม่จำเป็นต้องติดซ้ำ") : (x64 ? L.T("ใช้กับฟีเจอร์ VPN (มีหน้าต่างขออนุญาต)") : L.T("ใช้ได้เฉพาะ Windows 64-bit (x64)")), !hasVpn && x64) { Location = new Point(32, 324), Enabled = x64 };
            tWv = new Toggle(L.T("ติดตั้ง Microsoft Edge WebView2"), hasWv ? L.T("ตรวจพบในเครื่องแล้ว ไม่จำเป็นต้องติดซ้ำ") : L.T("จำเป็น ไม่งั้นโปรแกรมเปิดไม่ได้ (ต้องต่อเน็ต)"), !hasWv) { Location = new Point(32, 382) };
            p.Controls.AddRange(new Control[] { tDesk, tStart, tVpn, tWv });
            optNote = Lbl(p, L.T("ต้องต่อเน็ต ตัวติดตั้งจะโหลดไฟล์หลักให้ตอนนี้ (ประมาณ 12 MB รวม OpenVPN และ WebView2 ถ้าเลือก)"), 34, 440, 470, 22, 9f, false, UI.Muted);
        }

        void BuildInstall()
        {
            Panel p = NewPage();
            Head(p, update ? L.T("กำลังอัปเดต") : L.T("กำลังติดตั้ง"), L.T("โปรดรอสักครู่ อย่าปิดหน้าต่างนี้"));
            pct = Lbl(p, "0%", 0, 108, p.Width, 56, 30f, true, UI.Ink); pct.TextAlign = ContentAlignment.MiddleCenter;
            dots = new DotGrid { Location = new Point((p.Width - 480) / 2, 170) }; p.Controls.Add(dots);
            dlinfo = Lbl(p, "", 32, 270, 476, 20, 9f, false, UI.Muted); dlinfo.TextAlign = ContentAlignment.MiddleCenter;
            bar2 = new FBar { Location = new Point(32, 296), Size = new Size(476, 14) }; p.Controls.Add(bar2);
            status = Lbl(p, L.T("เตรียมการ…"), 32, 326, 476, 26, 10f, false, UI.Muted); status.TextAlign = ContentAlignment.MiddleCenter;
        }

        void BuildDone()
        {
            Panel p = NewPage();
            chk = new CheckAnim { Location = new Point((p.Width - 120) / 2, 64) }; p.Controls.Add(chk);
            doneTitle = Lbl(p, L.T("ติดตั้งเสร็จแล้ว"), 0, 194, p.Width, 56, 22f, true, UI.Ink); doneTitle.TextAlign = ContentAlignment.MiddleCenter;
            doneSub = Lbl(p, L.T("WiFi Booster Pro พร้อมใช้งาน"), 20, 248, p.Width - 40, 52, 10.5f, false, UI.Muted); doneSub.TextAlign = ContentAlignment.TopCenter;
            tRun = new Toggle(L.T("เปิดโปรแกรมตอนนี้"), "", true) { Location = new Point(150, 330), Size = new Size(260, 40) };
            p.Controls.Add(tRun);
            retry = new RBtn(L.T("ลองอีกครั้ง"), true) { Size = new Size(160, 44), Location = new Point((p.Width - 160) / 2, 330), Visible = false };
            retry.Click += delegate { failed = false; Go(2, true); };
            p.Controls.Add(retry);
        }

        void OnNext()
        {
            if (cur == 0) Go(1, true);
            else if (cur == 1) { if (tAgree.Checked) Go(2, true); }
            else if (cur == 2) { if (ValidateDir()) { Go(3, true); StartInstall(); } }
            else if (cur == 4) { if (tRun.Checked && !failed) { try { Process.Start(Path.Combine(path, Program.App + ".exe")); } catch (Exception) { } } Close(); }
        }

        protected override void OnPage(int i)
        {
            back.Visible = i == 1 || i == 2;
            cancel.Visible = i < 3;
            if (i == 0) { next.Text = L.T("ถัดไป"); next.Enabled = true; }
            if (i == 1) { next.Text = L.T("ถัดไป"); next.Enabled = tAgree.Checked; }
            if (i == 2) { next.Text = L.T("ติดตั้ง"); next.Enabled = true; }
            if (i == 3) { next.Text = L.T("กำลังติดตั้ง…"); next.Enabled = false; back.Visible = false; dots.Play(); }
            else dots.Stop2();
            if (i == 4) { next.Text = failed ? L.T("ปิด") : L.T("เสร็จสิ้น"); next.Enabled = true; }
        }

        bool ValidateDir()
        {
            try
            {
                path = Path.GetFullPath(dir.Text.Trim());
                if (path.Length < 6 || path == Path.GetPathRoot(path)) { MessageBox.Show(L.T("เลือกโฟลเดอร์ย่อย ไม่ใช่รากของไดรฟ์"), Program.Title); return false; }
                return true;
            }
            catch (Exception) { MessageBox.Show(L.T("ที่อยู่โฟลเดอร์ไม่ถูกต้อง"), Program.Title); return false; }
        }

        /* ปิดโปรเซสลูก (เช่น PowerShell ตัวอ่านทราฟฟิก) ที่ยังถือไฟล์ในโฟลเดอร์ติดตั้งอยู่ เช่น WinDivert.dll */
        internal static void KillHolders(string dir)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return;
            int me = Process.GetCurrentProcess().Id;
            foreach (Process p in Process.GetProcesses())
            {
                try
                {
                    if (p.Id == me) continue;
                    bool hit = false;
                    foreach (ProcessModule m in p.Modules) { if (m.FileName.StartsWith(dir, StringComparison.OrdinalIgnoreCase)) { hit = true; break; } }
                    if (hit) { p.Kill(); p.WaitForExit(3000); }
                }
                catch (Exception) { }
            }
        }
        static void ExtractSafe(ZipArchiveEntry e, string dest)
        {
            try { e.ExtractToFile(dest, true); return; }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            /* ไฟล์ถูกล็อก: Windows ยอมให้เปลี่ยนชื่อไฟล์ที่กำลังถูกใช้ แล้วเขียนไฟล์ใหม่แทนได้ */
            string old = dest + ".old" + Environment.TickCount;
            File.Move(dest, old);
            e.ExtractToFile(dest, true);
            try { File.Delete(old); } catch (Exception) { }
        }

        void StartInstall()
        {
            if (!ValidateDir()) return;
            foreach (Process p in Process.GetProcessesByName("openvpn")) { try { if (p.MainModule.FileName.StartsWith(path, StringComparison.OrdinalIgnoreCase)) p.Kill(); } catch (Exception) { } }
            foreach (Process p in Process.GetProcessesByName(Program.App))
            {
                if (!update && MessageBox.Show(L.T("โปรแกรมกำลังเปิดอยู่ ต้องปิดก่อนติดตั้ง\nให้ปิดให้เลยหรือไม่"), Program.Title, MessageBoxButtons.YesNo) != DialogResult.Yes) { Go(2, true); return; }
                try { p.Kill(); p.WaitForExit(4000); } catch (Exception) { }
            }
            KillHolders(path);
            try { foreach (string f in Directory.GetFiles(path, "*.old*", SearchOption.AllDirectories)) { try { File.Delete(f); } catch (Exception) { } } } catch (Exception) { }
            installing = true; failed = false; targetPct = 0; shownPct = 0;
            bool desk = tDesk.Checked, start = tStart.Checked, vpn = tVpn.Checked, wv = tWv.Checked;
            Thread t = new Thread(delegate ()
            {
                try { Install(desk, start, vpn, wv); Ui(delegate { Finish(null); }); }
                catch (Exception ex) { string m = ex.Message; Ui(delegate { Finish(m); }); }
            });
            t.IsBackground = true; t.Start();
        }

        void Set(string text, int pctv) { Ui(delegate { status.Text = text; targetPct = Math.Max(0, Math.Min(100, pctv)); }); }

        static bool HasWebView2()
        {
            string g = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
            string[] keys = new string[] { @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\" + g, @"SOFTWARE\Microsoft\EdgeUpdate\Clients\" + g };
            foreach (string k in keys)
            {
                try { using (RegistryKey r = Registry.LocalMachine.OpenSubKey(k)) { string v = r == null ? null : r.GetValue("pv") as string; if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true; } } catch (Exception) { }
            }
            try { using (RegistryKey r = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\EdgeUpdate\Clients\" + g)) { string v = r == null ? null : r.GetValue("pv") as string; if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true; } } catch (Exception) { }
            return false;
        }

        const string Repo = "pondykk1322/WiFiBoosterPro";

        // หาลิงก์ดาวน์โหลดไฟล์หลัก (payload.zip) จาก Release ล่าสุดบน GitHub
        static string PayloadUrl()
        {
            try { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12; } catch (Exception) { }
            string json;
            using (WebClient wc = new WebClient())
            {
                wc.Headers.Add("User-Agent", "WiFiBoosterPro-Setup");
                wc.Headers.Add("Accept", "application/vnd.github+json");
                try { json = wc.DownloadString("https://api.github.com/repos/" + Repo + "/releases/latest"); }
                catch (Exception ex) { throw new Exception(L.T("ตรวจรุ่นล่าสุดบน GitHub ไม่สำเร็จ (ต้องต่อเน็ตได้ และต้องมี Release บน GitHub แล้ว)\n\nรายละเอียด: ") + ex.Message); }
            }
            Dictionary<string, object> r;
            try { r = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<Dictionary<string, object>>(json); }
            catch (Exception ex) { throw new Exception(L.T("อ่านข้อมูล Release จาก GitHub ไม่สำเร็จ\n\nรายละเอียด: ") + ex.Message); }
            object assetsObj;
            if (r != null && r.TryGetValue("assets", out assetsObj))
            {
                IEnumerable assets = assetsObj as IEnumerable;
                if (assets != null)
                {
                    foreach (object ao in assets)
                    {
                        Dictionary<string, object> a = ao as Dictionary<string, object>;
                        object nameObj, urlObj;
                        if (a != null && a.TryGetValue("name", out nameObj) && Convert.ToString(nameObj) == "payload.zip" && a.TryGetValue("browser_download_url", out urlObj))
                            return Convert.ToString(urlObj);
                    }
                }
            }
            throw new Exception(L.T("ไม่พบไฟล์ payload.zip แนบอยู่ใน Release ล่าสุดบน GitHub (ต้องอัปโหลดไฟล์นี้แนบไปกับ Release ด้วย)"));
        }

        void DownloadPayload(string destFile)
        {
            Ui(delegate { dlinfo.Text = ""; });
            Set(L.T("กำลังตรวจรุ่นล่าสุด…"), 2);
            string url = PayloadUrl();
            Set(L.T("กำลังดาวน์โหลดไฟล์หลัก…"), 5);
            using (WebClient wc = new WebClient())
            {
                wc.Headers.Add("User-Agent", "WiFiBoosterPro-Setup");
                DateTime lastT = DateTime.Now; long lastBytes = 0;
                wc.DownloadProgressChanged += delegate (object s, DownloadProgressChangedEventArgs e)
                {
                    DateTime now = DateTime.Now; double secs = (now - lastT).TotalSeconds; double mbps = -1;
                    if (secs > 0.3) { mbps = (e.BytesReceived - lastBytes) / secs / 125000.0; lastBytes = e.BytesReceived; lastT = now; }
                    double gotMb = e.BytesReceived / 1048576.0;
                    string txt = gotMb.ToString("0.0") + " MB" + (e.TotalBytesToReceive > 0 ? " / " + (e.TotalBytesToReceive / 1048576.0).ToString("0.0") + " MB" : "") + (mbps >= 0.05 ? "  ·  " + mbps.ToString("0.0") + " Mbps" : "");
                    Ui(delegate { dlinfo.Text = txt; });
                    Set(L.T("กำลังดาวน์โหลดไฟล์หลัก…"), 5 + (e.ProgressPercentage > 0 ? e.ProgressPercentage * 50 / 100 : 0));
                };
                ManualResetEvent done = new ManualResetEvent(false);
                Exception err = null;
                wc.DownloadFileCompleted += delegate (object s, AsyncCompletedEventArgs e) { if (e.Error != null) err = e.Error; done.Set(); };
                wc.DownloadFileAsync(new Uri(url), destFile);
                done.WaitOne();
                if (err != null)
                {
                    Exception root = err.InnerException ?? err;
                    throw new Exception(L.T("ดาวน์โหลดไฟล์หลักไม่สำเร็จ ตรวจว่าต่อเน็ตอยู่ แล้วกด \"ลองอีกครั้ง\"\n\nรายละเอียด: ") + root.Message);
                }
            }
            Ui(delegate { dlinfo.Text = ""; });
        }

        void Install(bool desk, bool start, bool vpn, bool wv)
        {
            Directory.CreateDirectory(path);
            string root = Path.GetFullPath(path + Path.DirectorySeparatorChar);
            string zipPath = Path.Combine(Path.GetTempPath(), "wbp-payload-" + Environment.TickCount + ".zip");
            try
            {
                DownloadPayload(zipPath);
                using (FileStream s = File.OpenRead(zipPath))
                using (ZipArchive z = new ZipArchive(s, ZipArchiveMode.Read))
                {
                    int n = 0, total = z.Entries.Count;
                    foreach (ZipArchiveEntry e in z.Entries)
                    {
                        n++;
                        string dest = Path.GetFullPath(Path.Combine(path, e.FullName));
                        if (!dest.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue; // กันไฟล์ที่พยายามออกนอกโฟลเดอร์
                        if (e.FullName.EndsWith("/")) { Directory.CreateDirectory(dest); continue; }
                        Directory.CreateDirectory(Path.GetDirectoryName(dest));
                        Set(L.T("กำลังคัดลอก ") + e.Name, 56 + 24 * n / total);
                        ExtractSafe(e, dest);
                    }
                }
            }
            finally { try { File.Delete(zipPath); } catch (Exception) { } }
            Set(L.T("กำลังตั้งค่า…"), 82); L.Save();
            string exe = Path.Combine(path, Program.App + ".exe"), un = Path.Combine(path, "Uninstall.exe");
            // ตัวถอนอาจกำลังทำงานอยู่ (ติดตั้งทับ) จึงข้ามถ้าเขียนทับไม่ได้ ไม่ให้การติดตั้งล้มเพราะเรื่องนี้
            if (!string.Equals(Path.GetFullPath(Application.ExecutablePath), Path.GetFullPath(un), StringComparison.OrdinalIgnoreCase))
            {
                try { File.Copy(Application.ExecutablePath, un, true); } catch (IOException) { }
            }
            if (desk) Program.Shortcut(Path.Combine(Program.Desktop(), Program.Title + ".lnk"), exe, path, Program.Title);
            if (start) { Directory.CreateDirectory(Program.StartDir()); Program.Shortcut(Path.Combine(Program.StartDir(), Program.Title + ".lnk"), exe, path, Program.Title); }
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Program.UninstKey))
            {
                k.SetValue("DisplayName", Program.Title);
                k.SetValue("DisplayVersion", Assembly.GetExecutingAssembly().GetName().Version.ToString(3));
                k.SetValue("Publisher", "WiFi Booster Pro");
                k.SetValue("InstallLocation", path);
                k.SetValue("DisplayIcon", exe);
                k.SetValue("UninstallString", "\"" + un + "\" /uninstall");
                k.SetValue("EulaVersion", Program.EulaVer);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            string wvx = Path.Combine(path, "MicrosoftEdgeWebview2Setup.exe");
            if (wv && File.Exists(wvx))
            {
                Set(L.T("กำลังติดตั้ง WebView2 (ต้องต่อเน็ต อาจมีหน้าต่างขออนุญาต)…"), 86);
                ProcessStartInfo wi = new ProcessStartInfo(wvx, "/silent /install");
                wi.UseShellExecute = true; wi.Verb = "runas";
                try
                {
                    using (Process pr = Process.Start(wi))
                    {
                        pr.WaitForExit();
                        if (pr.ExitCode != 0 && !HasWebView2()) Ui(delegate { MessageBox.Show(L.T("ติดตั้ง WebView2 ไม่สำเร็จ (รหัส ") + pr.ExitCode + L.T(")\nตรวจว่าต่อเน็ตอยู่ แล้วรันไฟล์ MicrosoftEdgeWebview2Setup.exe ในโฟลเดอร์โปรแกรมอีกครั้ง"), Program.Title); });
                    }
                }
                catch (Exception) { Ui(delegate { MessageBox.Show(L.T("ไม่ได้ติดตั้ง WebView2 (ยกเลิกหรือไม่ได้รับสิทธิ์)\nโปรแกรมจะเปิดไม่ได้จนกว่าจะติดตั้ง"), Program.Title); }); }
            }
            if (vpn)
            {
                Set(L.T("กำลังติดตั้ง OpenVPN (อาจมีหน้าต่างขออนุญาต)…"), 94);
                string msi = Path.Combine(path, "OpenVPN-amd64.msi");
                if (File.Exists(msi))
                {
                    ProcessStartInfo mi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "msiexec.exe"), "/i \"" + msi + "\" /passive /norestart");
                    mi.UseShellExecute = true; mi.Verb = "runas";
                    try { using (Process pr = Process.Start(mi)) pr.WaitForExit(); } catch (Exception) { }
                }
            }
            Set(L.T("เสร็จแล้ว"), 100);
            Thread.Sleep(500);
        }

        void Finish(string err)
        {
            installing = false; finished = true; failed = err != null;
            chk.Bad = failed;
            doneTitle.Text = failed ? L.T("ติดตั้งไม่สำเร็จ") : (update ? L.T("อัปเดตเสร็จแล้ว") : L.T("ติดตั้งเสร็จแล้ว"));
            doneSub.Text = failed ? L.T("ลองปิดโปรแกรมอื่นที่เปิดอยู่ แล้วกด \"ลองอีกครั้ง\" ถ้ายังไม่ได้ ให้คลิกขวาที่ตัวติดตั้งแล้วเลือก Run as administrator\n\nรายละเอียด: ") + err : L.T("WiFi Booster Pro พร้อมใช้งาน\nถ้าอยากถอนการติดตั้ง ทำได้จาก Settings > Apps");
            doneSub.Height = failed ? 110 : 52;
            retry.Location = new Point((retry.Parent.Width - retry.Width) / 2, failed ? 368 : 330);
            tRun.Visible = !failed; retry.Visible = failed;
            Go(4, true); chk.Play();
            if (update && !failed)
            {
                try { Process.Start(Path.Combine(path, Program.App + ".exe")); } catch (Exception) { }
                System.Windows.Forms.Timer c = new System.Windows.Forms.Timer { Interval = 2200 }; c.Tick += delegate { c.Stop(); Close(); }; c.Start();
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (installing) { e.Cancel = true; return; }
            base.OnFormClosing(e);
        }
    }

    // หน้าเลือกภาษา แสดงก่อนหน้าติดตั้ง (เฉพาะติดตั้งใหม่)
    class LangForm : Form
    {
        public LangForm()
        {
            Text = "WiFi Booster Pro"; FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen; ClientSize = new Size(520, 300); BackColor = Color.White; Font = UI.F(10f, false);
            Label t = new Label { Text = "เลือกภาษา  /  Choose your language", AutoSize = false, Location = new Point(30, 34), Size = new Size(460, 40), Font = UI.F(16f, true), ForeColor = UI.Blue, TextAlign = ContentAlignment.MiddleCenter };
            Label sub = new Label { Text = "ภาษานี้ใช้กับตัวติดตั้งและตัวโปรแกรม เปลี่ยนภายหลังได้\nThis applies to the installer and the app. You can change it later.", AutoSize = false, Location = new Point(30, 80), Size = new Size(460, 44), ForeColor = UI.Muted, TextAlign = ContentAlignment.MiddleCenter };
            RBtn th = new RBtn("ไทย", !L.En) { Size = new Size(200, 56), Location = new Point(50, 160) };
            RBtn en = new RBtn("English", L.En) { Size = new Size(200, 56), Location = new Point(270, 160) };
            th.Click += delegate { if (L.En) { L.En = false; L.Changed = true; } DialogResult = DialogResult.OK; Close(); };
            en.Click += delegate { if (!L.En) { L.En = true; L.Changed = true; } DialogResult = DialogResult.OK; Close(); };
            Controls.AddRange(new Control[] { t, sub, th, en });
        }
    }

    class UninstallForm : Wizard
    {
        Toggle tData; Label title, sub; CheckAnim chk; FBar bar2; bool busy;
        public UninstallForm(int previewPage) : base(new string[] { L.T("ยืนยัน"), L.T("กำลังถอน"), L.T("เสร็จสิ้น") }, L.T("ถอนการติดตั้ง"))
        {
            Panel p0 = NewPage();
            Head(p0, L.T("ถอนการติดตั้ง"), L.T("ลบ WiFi Booster Pro ออกจากเครื่องนี้"));
            tData = new Toggle(L.T("ลบข้อมูลและการตั้งค่าด้วย"), L.T("ธีม ประวัติเน็ต โปรไฟล์โปรแกรม โปรไฟล์ VPN"), false) { Location = new Point(32, 132) };
            p0.Controls.Add(tData);
            Lbl(p0, L.T("ค่าในระบบที่โปรแกรมเคยปรับไว้ (DNS, รีจิสทรี ฯลฯ) จะไม่ถูกย้อนกลับเอง"), 34, 214, 470, 22, 9.5f, false, UI.Muted);
            Lbl(p0, L.T("ควรกด \"ยกเลิกการปรับแต่งทั้งหมด\" ในโปรแกรมก่อนถอนการติดตั้ง"), 34, 240, 470, 22, 9.5f, false, UI.Muted);
            Panel p1 = NewPage();
            Head(p1, L.T("กำลังถอนการติดตั้ง"), L.T("โปรดรอสักครู่"));
            bar2 = new FBar { Location = new Point(32, 220), Size = new Size(476, 14) }; p1.Controls.Add(bar2);
            Panel p2 = NewPage();
            chk = new CheckAnim { Location = new Point((p2.Width - 120) / 2, 96) }; p2.Controls.Add(chk);
            title = Lbl(p2, L.T("ถอนการติดตั้งเสร็จแล้ว"), 0, 226, p2.Width, 56, 22f, true, UI.Ink); title.TextAlign = ContentAlignment.MiddleCenter;
            sub = Lbl(p2, L.T("ขอบคุณที่ใช้ WiFi Booster Pro"), 20, 280, p2.Width - 40, 52, 10.5f, false, UI.Muted); sub.TextAlign = ContentAlignment.TopCenter;
            back.Visible = false;
            next.Click += delegate
            {
                if (cur == 0) Run();
                else if (cur == 2) Close();
            };
            Shown += delegate { Go(previewPage >= 0 ? previewPage : 0, false); };
        }
        protected override void OnPage(int i)
        {
            back.Visible = false; cancel.Visible = i == 0;
            if (i == 0) { next.Text = L.T("ถอนการติดตั้ง"); next.Enabled = true; }
            if (i == 1) { next.Text = L.T("กำลังถอน…"); next.Enabled = false; }
            if (i == 2) { next.Text = L.T("ปิด"); next.Enabled = true; }
        }
        protected override void OnFormClosing(FormClosingEventArgs e) { if (busy) { e.Cancel = true; return; } base.OnFormClosing(e); }

        void Run()
        {
            bool data = tData.Checked; busy = true; Go(1, true); bar2.Value = 90;
            Thread t = new Thread(delegate ()
            {
                string err = null;
                try { Remove(data); } catch (Exception ex) { err = ex.Message; }
                Thread.Sleep(700);
                Ui(delegate
                {
                    busy = false; chk.Bad = err != null;
                    title.Text = err == null ? L.T("ถอนการติดตั้งเสร็จแล้ว") : L.T("ถอนไม่สำเร็จ");
                    sub.Text = err == null ? L.T("ขอบคุณที่ใช้ WiFi Booster Pro") : L.T("ปิดโปรแกรม WiFi Booster Pro ถ้ายังเปิดอยู่ แล้วลองถอนการติดตั้งอีกครั้งจาก Settings > Apps\n\nรายละเอียด: ") + err;
                    Go(2, true); chk.Play();
                });
            });
            t.IsBackground = true; t.Start();
        }

        static void RunP(string exe, string args)
        {
            try { ProcessStartInfo p = new ProcessStartInfo(exe, args); p.CreateNoWindow = true; p.UseShellExecute = false; using (Process pr = Process.Start(p)) pr.WaitForExit(8000); } catch (Exception) { }
        }

        void Remove(bool data)
        {
            foreach (Process p in Process.GetProcessesByName(Program.App)) { try { p.Kill(); p.WaitForExit(3000); } catch (Exception) { } }
            RunP("schtasks", "/delete /tn " + Program.App + " /f"); // เผื่อยังมีรุ่นเก่าที่ใช้ Task Scheduler
            try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) { if (k != null && k.GetValue(Program.App) != null) k.DeleteValue(Program.App); } } catch (Exception) { }
            try { File.Delete(Path.Combine(Program.Desktop(), Program.Title + ".lnk")); } catch (Exception) { }
            try { if (Directory.Exists(Program.StartDir())) Directory.Delete(Program.StartDir(), true); } catch (Exception) { }
            string dir = null;
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Program.UninstKey)) { if (k != null) dir = k.GetValue("InstallLocation") as string; }
            InstallForm.KillHolders(dir);
            try { Registry.CurrentUser.DeleteSubKeyTree(Program.UninstKey, false); } catch (Exception) { }
            if (data)
            {
                try { Directory.Delete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WiFiBoosterPro"), true); } catch (Exception) { }
            }
            // โฟลเดอร์ติดตั้งมีตัวถอนเองอยู่ข้างใน จึงสั่งลบหลังปิดตัวเองแล้ว
            string self = Path.GetDirectoryName(Application.ExecutablePath);
            if (!string.IsNullOrEmpty(dir) && string.Equals(Path.GetFullPath(dir).TrimEnd('\\'), Path.GetFullPath(self).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase) && File.Exists(Path.Combine(dir, Program.App + ".exe")))
            {
                ProcessStartInfo p = new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + dir + "\"");
                p.CreateNoWindow = true; p.UseShellExecute = false;
                Process.Start(p);
            }
        }
    }
}
