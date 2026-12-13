using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("WiFi Booster Pro Setup")]
[assembly: AssemblyProduct("WiFi Booster Pro")]
[assembly: AssemblyVersion("4.0.0.0")]

namespace WiFiBoosterSetup
{
    static class Program
    {
        internal const string App = "WiFiBoosterPro", Title = "WiFi Booster Pro", UninstKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\WiFiBoosterPro";
        [STAThread]
        static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool un = false;
            foreach (string a in args) if (a.ToLowerInvariant() == "/uninstall") un = true;
            // ถ้าเปิดไฟล์ชื่อ Uninstall.exe (สำเนาในโฟลเดอร์ติดตั้ง) ให้เป็นโหมดถอนเสมอ
            if (string.Equals(Path.GetFileName(Application.ExecutablePath), "Uninstall.exe", StringComparison.OrdinalIgnoreCase)) un = true;
            Application.Run(un ? (Form)new UninstallForm() : new InstallForm());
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
    }

    class BaseForm : Form
    {
        protected Font F = new Font("Segoe UI", 10f);
        protected BaseForm(string heading, string sub)
        {
            Text = Program.Title + " - ตัวติดตั้ง";
            Font = F;
            ClientSize = new Size(520, 452);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
            Panel top = new Panel { Dock = DockStyle.Top, Height = 86, BackColor = Color.FromArgb(18, 28, 56) };
            top.Controls.Add(new Label { Text = heading, ForeColor = Color.White, Font = new Font("Segoe UI Semibold", 15f), AutoSize = true, Location = new Point(22, 16) });
            top.Controls.Add(new Label { Text = sub, ForeColor = Color.FromArgb(170, 190, 235), AutoSize = true, Location = new Point(24, 52) });
            Controls.Add(top);
        }
        protected Button Btn(string text, int x, int y, int w)
        {
            Button b = new Button { Text = text, Location = new Point(x, y), Size = new Size(w, 34), FlatStyle = FlatStyle.System };
            Controls.Add(b);
            return b;
        }
    }

    class InstallForm : BaseForm
    {
        TextBox dir; CheckBox cDesk, cStart, cRun, cVpn, cWv; ProgressBar bar; Label status; Button go, close;
        string path;

        public InstallForm() : base("ติดตั้ง WiFi Booster Pro", "ปรับ DNS, ตั้งค่าการ์ด และเฝ้าเน็ต Wi-Fi / สาย LAN")
        {
            Controls.Add(new Label { Text = "ติดตั้งไว้ที่โฟลเดอร์", AutoSize = true, Location = new Point(24, 108) });
            dir = new TextBox { Location = new Point(24, 132), Width = 380, Text = Program.DefaultDir() };
            Controls.Add(dir);
            Button br = Btn("เลือก…", 414, 130, 80);
            br.Click += delegate { using (FolderBrowserDialog d = new FolderBrowserDialog()) { if (d.ShowDialog() == DialogResult.OK) dir.Text = Path.Combine(d.SelectedPath, Program.App); } };
            cDesk = new CheckBox { Text = "สร้างทางลัดบนเดสก์ท็อป", Checked = true, AutoSize = true, Location = new Point(24, 176) };
            cStart = new CheckBox { Text = "สร้างทางลัดในเมนู Start", Checked = true, AutoSize = true, Location = new Point(24, 204) };
            cRun = new CheckBox { Text = "เปิดโปรแกรมหลังติดตั้งเสร็จ", Checked = true, AutoSize = true, Location = new Point(24, 232) };
            bool hasVpn = File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "OpenVPN", "bin", "openvpn.exe"));
            string arch = (Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ?? Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") ?? "").ToUpperInvariant();
            cVpn = new CheckBox { Text = hasVpn ? "ติดตั้ง OpenVPN 2.7.10 ที่มากับตัวติดตั้งทับ (เครื่องนี้มีอยู่แล้ว)" : "ติดตั้ง OpenVPN 2.7.10 ด้วย (จำเป็นสำหรับฟีเจอร์ VPN)", Checked = !hasVpn && arch == "AMD64", Enabled = arch == "AMD64", AutoSize = true, Location = new Point(24, 260) };
            bool hasWv = HasWebView2();
            cWv = new CheckBox { Text = hasWv ? "ติดตั้ง Microsoft Edge WebView2 ทับ (เครื่องนี้มีอยู่แล้ว ไม่จำเป็น)" : "ติดตั้ง Microsoft Edge WebView2 (จำเป็น ไม่งั้นโปรแกรมเปิดไม่ได้ · ต้องต่อเน็ต)", Checked = !hasWv, AutoSize = true, Location = new Point(24, 288) };
            Controls.AddRange(new Control[] { cDesk, cStart, cRun, cVpn, cWv });
            Label note = new Label { Text = "WebView2 ของ Microsoft ใช้แสดงหน้าจอโปรแกรม (Windows 11 มีมาให้แล้ว)\nไฟล์ตัวติดตั้งนี้ยังไม่ได้ลงลายเซ็น Windows อาจแจ้งเตือนว่าไม่รู้จักผู้เผยแพร่\nOpenVPN เป็นซอฟต์แวร์เสรี (GPLv2) ของ OpenVPN Inc. ดู openvpn.net", AutoSize = true, ForeColor = Color.Gray, Location = new Point(24, 296), MaximumSize = new Size(470, 0) };
            note.Location = new Point(24, 324);
            Controls.Add(note);
            bar = new ProgressBar { Location = new Point(24, 408), Size = new Size(300, 12), Visible = false };
            status = new Label { AutoSize = true, Location = new Point(24, 426), ForeColor = Color.Gray };
            Controls.AddRange(new Control[] { bar, status });
            go = Btn("ติดตั้ง", 404, 404, 90);
            close = Btn("ยกเลิก", 330, 404, 70);
            close.Click += delegate { Close(); };
            go.Click += delegate { Start(); };
            AcceptButton = go;
        }

        void Start()
        {
            path = Path.GetFullPath(dir.Text.Trim());
            if (path.Length < 6 || path == Path.GetPathRoot(path)) { MessageBox.Show("เลือกโฟลเดอร์ย่อย ไม่ใช่รากของไดรฟ์"); return; }
            foreach (Process p in Process.GetProcessesByName("openvpn")) { try { if (p.MainModule.FileName.StartsWith(path, StringComparison.OrdinalIgnoreCase)) p.Kill(); } catch (Exception) { } }
            foreach (Process p in Process.GetProcessesByName(Program.App))
            {
                if (MessageBox.Show("โปรแกรมกำลังเปิดอยู่ ต้องปิดก่อนติดตั้ง\nให้ปิดให้เลยหรือไม่", Program.Title, MessageBoxButtons.YesNo) != DialogResult.Yes) return;
                try { p.Kill(); p.WaitForExit(3000); } catch (Exception) { }
            }
            go.Enabled = false; close.Enabled = false; dir.Enabled = false; bar.Visible = true;
            bool desk = cDesk.Checked, start = cStart.Checked, run = cRun.Checked, vpn = cVpn.Checked, wv = cWv.Checked;
            Thread t = new Thread(delegate()
            {
                try { Install(desk, start, vpn, wv); Invoke((MethodInvoker)delegate { Finish(run); }); }
                catch (Exception ex) { Invoke((MethodInvoker)delegate { MessageBox.Show("ติดตั้งไม่สำเร็จ: " + ex.Message, Program.Title); go.Enabled = true; close.Enabled = true; dir.Enabled = true; bar.Visible = false; status.Text = ""; }); }
            });
            t.IsBackground = true; t.Start();
        }

        void Set(string text, int pct) { Invoke((MethodInvoker)delegate { status.Text = text; bar.Value = Math.Max(0, Math.Min(100, pct)); }); }

        static bool HasWebView2()
        {
            string g = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
            string[] keys = new string[] {
                @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\" + g,
                @"SOFTWARE\Microsoft\EdgeUpdate\Clients\" + g };
            foreach (string k in keys)
            {
                try { using (RegistryKey r = Registry.LocalMachine.OpenSubKey(k)) { string v = r == null ? null : r.GetValue("pv") as string; if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true; } } catch (Exception) { }
            }
            try { using (RegistryKey r = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\EdgeUpdate\Clients\" + g)) { string v = r == null ? null : r.GetValue("pv") as string; if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true; } } catch (Exception) { }
            return false;
        }

        void Install(bool desk, bool start, bool vpn, bool wv)
        {
            Directory.CreateDirectory(path);
            string root = Path.GetFullPath(path + Path.DirectorySeparatorChar);
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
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
                    Set("กำลังคัดลอก " + e.Name, 5 + 80 * n / total);
                    e.ExtractToFile(dest, true);
                }
            }
            Set("กำลังตั้งค่า…", 90);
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
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            string wvx = Path.Combine(path, "MicrosoftEdgeWebview2Setup.exe");
            if (wv && File.Exists(wvx))
            {
                Set("กำลังติดตั้ง WebView2 (ต้องต่อเน็ต อาจมีหน้าต่างขออนุญาต)…", 90);
                ProcessStartInfo wi = new ProcessStartInfo(wvx, "/silent /install");
                wi.UseShellExecute = true; wi.Verb = "runas";
                try
                {
                    using (Process pr = Process.Start(wi))
                    {
                        pr.WaitForExit();
                        if (pr.ExitCode != 0 && !HasWebView2()) Invoke((MethodInvoker)delegate { MessageBox.Show("ติดตั้ง WebView2 ไม่สำเร็จ (รหัส " + pr.ExitCode + ")\nตรวจว่าต่อเน็ตอยู่ แล้วรันไฟล์ MicrosoftEdgeWebview2Setup.exe ในโฟลเดอร์โปรแกรมอีกครั้ง", Program.Title); });
                    }
                }
                catch (Exception) { Invoke((MethodInvoker)delegate { MessageBox.Show("ไม่ได้ติดตั้ง WebView2 (ยกเลิกหรือไม่ได้รับสิทธิ์)\nโปรแกรมจะเปิดไม่ได้จนกว่าจะติดตั้ง", Program.Title); }); }
            }
            if (vpn)
            {
                Set("กำลังติดตั้ง OpenVPN (อาจมีหน้าต่างขออนุญาต)…", 93);
                string msi = Path.Combine(path, "OpenVPN-amd64.msi");
                if (File.Exists(msi))
                {
                    ProcessStartInfo mi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "msiexec.exe"), "/i \"" + msi + "\" /passive /norestart");
                    mi.UseShellExecute = true; mi.Verb = "runas";
                    try { using (Process pr = Process.Start(mi)) pr.WaitForExit(); } catch (Exception) { }
                }
            }
            Set("เสร็จแล้ว", 100);
        }

        void Finish(bool run)
        {
            status.Text = "ติดตั้งเสร็จแล้ว";
            MessageBox.Show("ติดตั้งเสร็จแล้ว", Program.Title);
            if (run) { try { Process.Start(Path.Combine(path, Program.App + ".exe")); } catch (Exception) { } }
            Close();
        }
    }

    class UninstallForm : BaseForm
    {
        public UninstallForm() : base("ถอนการติดตั้ง", "ลบ WiFi Booster Pro ออกจากเครื่องนี้")
        {
            CheckBox data = new CheckBox { Text = "ลบข้อมูลและการตั้งค่า (ธีม ประวัติเน็ต โปรไฟล์โปรแกรม)", AutoSize = true, Location = new Point(24, 120) };
            Controls.Add(data);
            Controls.Add(new Label { Text = "ค่า registry ที่โปรแกรมเคยปรับไว้จะไม่ถูกย้อนกลับเอง\nควรกด \"ยกเลิกการปรับแต่งทั้งหมด\" ในโปรแกรมก่อนถอน", AutoSize = true, ForeColor = Color.Gray, Location = new Point(24, 156) });
            Button ok = Btn("ถอนการติดตั้ง", 360, 312, 134), cancel = Btn("ยกเลิก", 280, 312, 70);
            cancel.Click += delegate { Close(); };
            ok.Click += delegate
            {
                try { Remove(data.Checked); }
                catch (Exception ex) { MessageBox.Show("ถอนไม่สำเร็จ: " + ex.Message, Program.Title); return; }
                MessageBox.Show("ถอนการติดตั้งเสร็จแล้ว", Program.Title);
                Close();
            };
        }

        static void Run(string exe, string args)
        {
            try { ProcessStartInfo p = new ProcessStartInfo(exe, args); p.CreateNoWindow = true; p.UseShellExecute = false; using (Process pr = Process.Start(p)) pr.WaitForExit(8000); } catch (Exception) { }
        }

        void Remove(bool data)
        {
            foreach (Process p in Process.GetProcessesByName(Program.App)) { try { p.Kill(); p.WaitForExit(3000); } catch (Exception) { } }
            Run("schtasks", "/delete /tn " + Program.App + " /f");
            try { File.Delete(Path.Combine(Program.Desktop(), Program.Title + ".lnk")); } catch (Exception) { }
            try { if (Directory.Exists(Program.StartDir())) Directory.Delete(Program.StartDir(), true); } catch (Exception) { }
            string dir = null;
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Program.UninstKey)) { if (k != null) dir = k.GetValue("InstallLocation") as string; }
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
