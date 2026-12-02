using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace AysDeskSetupUI
{
    public class SetupForm : Form
    {
        private const string ServiceName = "AysDeskServer";
        private const string UninstKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\AysDeskServer";
        private const string AppVersion = "1.0.4";

        private readonly string _payloadDir;
        private readonly bool _isInstalled;
        private readonly string _existingInstallDir;

        private Point _dragStart;
        private TextBox _txtPort;
        private TextBox _txtAdminPort;
        private TextBox _txtPass;
        private TextBox _txtPass2;
        private TextBox _txtDir;
        private CheckBox _chkService;
        private CheckBox _chkLanOnly;
        private Label _lblStatus;
        private ProgressBar _progress;
        private Button _btnPrimary;
        private Button _btnSecondary;
        private Button _btnTertiary;

        public SetupForm(string payloadDir)
        {
            _payloadDir = payloadDir;
            _existingInstallDir = ReadInstalledDir();
            _isInstalled = !string.IsNullOrEmpty(_existingInstallDir) && Directory.Exists(_existingInstallDir);

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(560, _isInstalled ? 450 : 620);
            BackColor = Color.FromArgb(9, 9, 12);
            ForeColor = Color.FromArgb(245, 245, 247);
            Font = new Font("Segoe UI", 9.5f);
            DoubleBuffered = true;

            string icoPath = Path.Combine(_payloadDir, "icon.ico");
            if (File.Exists(icoPath))
            {
                try { Icon = new Icon(icoPath); } catch { }
            }

            Paint += OnPaintBackground;
            MouseDown += (s, e) => { if (e.Button == MouseButtons.Left) _dragStart = e.Location; };
            MouseMove += (s, e) => { if (e.Button == MouseButtons.Left) Location = new Point(Left + e.X - _dragStart.X, Top + e.Y - _dragStart.Y); };

            BuildUi();
        }

        private string ReadInstalledDir()
        {
            try
            {
                using (var k = Registry.LocalMachine.OpenSubKey(UninstKey))
                {
                    return k != null ? k.GetValue("InstallLocation") as string : null;
                }
            }
            catch { return null; }
        }

        private void OnPaintBackground(object sender, PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            // İnce çerçeve
            using (var pen = new Pen(Color.FromArgb(35, 255, 255, 255), 1))
                g.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);

            // Sağ arka planda büyük yarı şeffaf keskin Alaca A logosu (watermark)
            float scale = 0.56f;
            float ox = Width - 220f;
            float oy = Height * 0.5f - 140f;
            DrawAlacaLogo(g, ox, oy, scale, Color.FromArgb(20, 255, 255, 255));

            // Üst solda küçük beyaz Alaca logosu
            using (var bgBrush = new SolidBrush(Color.FromArgb(22, 255, 255, 255)))
                g.FillRectangle(bgBrush, 28, 22, 38, 38);
            DrawAlacaLogo(g, 33, 27, 0.056f, Color.White);
        }

        private void DrawAlacaLogo(Graphics g, float ox, float oy, float s, Color color)
        {
            using (var gp = new GraphicsPath { FillMode = FillMode.Alternate })
            {
                PointF[] outer = {
                    new PointF(ox + 126*s, oy + 16*s), new PointF(ox + 348*s, oy + 16*s),
                    new PointF(ox + 496*s, oy + 426*s), new PointF(ox + 368*s, oy + 496*s),
                    new PointF(ox + 218*s, oy + 358*s), new PointF(ox + 130*s, oy + 496*s),
                    new PointF(ox + 20*s, oy + 496*s), new PointF(ox + 128*s, oy + 282*s),
                    new PointF(ox + 34*s, oy + 196*s), new PointF(ox + 156*s, oy + 232*s),
                    new PointF(ox + 242*s, oy + 74*s)
                };
                PointF[] hole = {
                    new PointF(ox + 334*s, oy + 212*s), new PointF(ox + 254*s, oy + 294*s),
                    new PointF(ox + 344*s, oy + 338*s)
                };
                gp.AddPolygon(outer);
                gp.AddPolygon(hole);
                using (var br = new SolidBrush(color)) g.FillPath(br, gp);
            }
        }

        private void BuildUi()
        {
            // Kapat butonu
            var btnClose = new Button
            {
                Text = "✕",
                FlatStyle = FlatStyle.Flat,
                ForeColor = Color.FromArgb(161, 161, 166),
                BackColor = Color.Transparent,
                Location = new Point(Width - 44, 14),
                Size = new Size(30, 30),
                Cursor = Cursors.Hand
            };
            btnClose.FlatAppearance.BorderSize = 0;
            btnClose.Click += (s, e) => Close();
            Controls.Add(btnClose);

            // Başlık
            Controls.Add(new Label
            {
                Text = "AysDesk Server",
                Font = new Font("Segoe UI Semibold", 14f),
                ForeColor = Color.FromArgb(245, 245, 247),
                BackColor = Color.Transparent,
                Location = new Point(76, 20),
                AutoSize = true
            });
            Controls.Add(new Label
            {
                Text = "by Alaca Yazılım · v" + AppVersion,
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = Color.FromArgb(142, 142, 147),
                BackColor = Color.Transparent,
                Location = new Point(77, 45),
                AutoSize = true
            });

            if (_isInstalled)
            {
                BuildMaintenanceUi();
            }
            else
            {
                BuildInstallUi();
            }

            // Alt imza
            Controls.Add(new Label
            {
                Text = "Powered by AysDesk · Alaca Yazılım",
                Font = new Font("Segoe UI", 8f),
                ForeColor = Color.FromArgb(110, 110, 115),
                BackColor = Color.Transparent,
                Location = new Point(28, Height - 30),
                AutoSize = true
            });
        }

        private void BuildMaintenanceUi()
        {
            string svcStatus = QueryServiceStatus();
            var card = CreateCard(28, 84, Width - 56, 290);
            Controls.Add(card);

            card.Controls.Add(new Label
            {
                Text = "AysDesk Server Kurulu",
                Font = new Font("Segoe UI Semibold", 13f),
                ForeColor = Color.White,
                Location = new Point(22, 20),
                AutoSize = true
            });
            card.Controls.Add(new Label
            {
                Text = "Konum: " + _existingInstallDir + "\nServis Durumu: " + svcStatus,
                Font = new Font("Segoe UI", 9.5f),
                ForeColor = Color.FromArgb(161, 161, 166),
                Location = new Point(22, 52),
                Size = new Size(card.Width - 44, 44)
            });

            _btnTertiary = CreateButton("Yönetim Panelini Aç (Tarayıcı)", Color.FromArgb(10, 132, 255), 22, 112, card.Width - 44);
            _btnTertiary.Click += (s, e) => OpenAdminFromConfig(_existingInstallDir);
            card.Controls.Add(_btnTertiary);

            _btnPrimary = CreateButton("Onar / Güncelle (Ayarlar Korunur)", Color.FromArgb(44, 44, 52), 22, 160, card.Width - 44);
            _btnPrimary.Click += async (s, e) => await RunRepairAsync();
            card.Controls.Add(_btnPrimary);

            _btnSecondary = CreateButton("Tamamen Kaldır (Servisi ve Dosyaları Sil)", Color.FromArgb(255, 69, 58), 22, 208, card.Width - 44);
            _btnSecondary.Click += async (s, e) => await RunUninstallAsync();
            card.Controls.Add(_btnSecondary);

            _progress = new ProgressBar { Location = new Point(28, 386), Size = new Size(Width - 56, 6), Style = ProgressBarStyle.Marquee, Visible = false };
            Controls.Add(_progress);
            _lblStatus = new Label { Location = new Point(28, 398), Size = new Size(Width - 56, 22), ForeColor = Color.FromArgb(100, 210, 255), BackColor = Color.Transparent };
            Controls.Add(_lblStatus);
        }

        private void BuildInstallUi()
        {
            var card = CreateCard(28, 82, Width - 56, 468);
            Controls.Add(card);

            card.Controls.Add(new Label
            {
                Text = "Sunucu Kurulum Ayarları",
                Font = new Font("Segoe UI Semibold", 12.5f),
                ForeColor = Color.White,
                Location = new Point(22, 18),
                AutoSize = true
            });
            card.Controls.Add(new Label
            {
                Text = "Portları ve yönetici şifrenizi belirleyin; kurulum bittiğinde sunucu anında hazır olur.",
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = Color.FromArgb(142, 142, 147),
                Location = new Point(22, 44),
                AutoSize = true
            });

            int half = (card.Width - 56) / 2;
            AddFieldLabel(card, "Signaling / Portal Portu", 22, 76);
            _txtPort = CreateInput(22, 96, half, "8787");
            card.Controls.Add(_txtPort);

            AddFieldLabel(card, "Admin Paneli Portu", 34 + half, 76);
            _txtAdminPort = CreateInput(34 + half, 96, half, "8788");
            card.Controls.Add(_txtAdminPort);

            AddFieldLabel(card, "Yönetici Şifresi (min 6 karakter)", 22, 138);
            _txtPass = CreateInput(22, 158, card.Width - 44, "");
            _txtPass.UseSystemPasswordChar = true;
            card.Controls.Add(_txtPass);

            AddFieldLabel(card, "Yönetici Şifresi (Tekrar)", 22, 198);
            _txtPass2 = CreateInput(22, 218, card.Width - 44, "");
            _txtPass2.UseSystemPasswordChar = true;
            card.Controls.Add(_txtPass2);

            AddFieldLabel(card, "Kurulum Klasörü", 22, 258);
            _txtDir = CreateInput(22, 278, card.Width - 44, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "AysDesk Server"));
            card.Controls.Add(_txtDir);

            _chkService = new CheckBox
            {
                Text = "Windows Servisi olarak kur (Otomatik başlat — AysDeskServer)",
                Checked = true,
                ForeColor = Color.FromArgb(235, 235, 240),
                Location = new Point(22, 322),
                Size = new Size(card.Width - 44, 24)
            };
            card.Controls.Add(_chkService);

            _chkLanOnly = new CheckBox
            {
                Text = "Dış dünyaya kapat (Sadece yerel ağ / LAN-Only)",
                Checked = false,
                ForeColor = Color.FromArgb(200, 200, 206),
                Location = new Point(22, 350),
                Size = new Size(card.Width - 44, 24)
            };
            card.Controls.Add(_chkLanOnly);

            _btnPrimary = CreateButton("Kurulumu Başlat", Color.FromArgb(10, 132, 255), 22, 396, card.Width - 44);
            _btnPrimary.Click += async (s, e) => await RunInstallAsync();
            card.Controls.Add(_btnPrimary);

            _progress = new ProgressBar { Location = new Point(28, 558), Size = new Size(Width - 56, 6), Style = ProgressBarStyle.Marquee, Visible = false };
            Controls.Add(_progress);
            _lblStatus = new Label { Location = new Point(28, 568), Size = new Size(Width - 56, 22), ForeColor = Color.FromArgb(100, 210, 255), BackColor = Color.Transparent };
            Controls.Add(_lblStatus);
        }

        private Panel CreateCard(int x, int y, int w, int h)
        {
            var p = new Panel { Location = new Point(x, y), Size = new Size(w, h), BackColor = Color.FromArgb(22, 22, 28) };
            p.Paint += (s, e) => { using (var pen = new Pen(Color.FromArgb(30, 255, 255, 255))) e.Graphics.DrawRectangle(pen, 0, 0, p.Width - 1, p.Height - 1); };
            return p;
        }

        private void AddFieldLabel(Control parent, string text, int x, int y)
        {
            parent.Controls.Add(new Label { Text = text, Font = new Font("Segoe UI", 8.5f), ForeColor = Color.FromArgb(161, 161, 166), Location = new Point(x, y), AutoSize = true });
        }

        private TextBox CreateInput(int x, int y, int w, string val)
        {
            return new TextBox
            {
                Text = val,
                Location = new Point(x, y),
                Size = new Size(w, 28),
                BackColor = Color.FromArgb(34, 34, 42),
                ForeColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Segoe UI", 10f)
            };
        }

        private Button CreateButton(string text, Color bg, int x, int y, int w)
        {
            var b = new Button
            {
                Text = text,
                Location = new Point(x, y),
                Size = new Size(w, 38),
                BackColor = bg,
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI Semibold", 9.5f),
                Cursor = Cursors.Hand
            };
            b.FlatAppearance.BorderSize = 0;
            return b;
        }

        private void SetBusy(bool busy, string msg)
        {
            _progress.Visible = busy;
            _lblStatus.Text = msg;
            if (_btnPrimary != null) _btnPrimary.Enabled = !busy;
            if (_btnSecondary != null) _btnSecondary.Enabled = !busy;
            if (_btnTertiary != null) _btnTertiary.Enabled = !busy;
        }

        private static string Sha256Hex(string input)
        {
            using (var sha = SHA256.Create())
            {
                var bytes = sha.ComputeHash(Encoding.UTF8.GetBytes(input));
                var sb = new StringBuilder();
                foreach (var b in bytes) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        private static void RunCmd(string file, string args)
        {
            try
            {
                var p = Process.Start(new ProcessStartInfo
                {
                    FileName = file,
                    Arguments = args,
                    UseShellExecute = false,
                    CreateNoWindow = true
                });
                if (p != null) p.WaitForExit(8000);
            }
            catch { }
        }

        private static string QueryServiceStatus()
        {
            try
            {
                var p = new Process
                {
                    StartInfo = new ProcessStartInfo
                    {
                        FileName = "sc",
                        Arguments = "query " + ServiceName,
                        UseShellExecute = false,
                        RedirectStandardOutput = true,
                        CreateNoWindow = true
                    }
                };
                p.Start();
                string output = p.StandardOutput.ReadToEnd();
                p.WaitForExit(3000);
                if (output.Contains("RUNNING")) return "Çalışıyor (Windows Servisi)";
                if (output.Contains("STOPPED")) return "Durdurulmuş (Windows Servisi)";
                return "Manuel Mod (Servis Kurulu Değil)";
            }
            catch { return "Bilinmiyor"; }
        }

        private async Task RunInstallAsync()
        {
            int port, adminPort;
            if (!int.TryParse(_txtPort.Text.Trim(), out port) || port < 1024 || port > 65535 ||
                !int.TryParse(_txtAdminPort.Text.Trim(), out adminPort) || adminPort < 1024 || adminPort > 65535 ||
                port == adminPort)
            {
                MessageBox.Show("Lütfen 1024–65535 arasında birbirinden farklı geçerli portlar girin.", "AysDesk Kurulum", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            if (string.IsNullOrEmpty(_txtPass.Text) || _txtPass.Text.Length < 6)
            {
                MessageBox.Show("Yönetici şifresi en az 6 karakter olmalıdır.", "AysDesk Kurulum", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            if (_txtPass.Text != _txtPass2.Text)
            {
                MessageBox.Show("Girdiğiniz şifreler eşleşmiyor.", "AysDesk Kurulum", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            string installDir = _txtDir.Text.Trim();
            string pass = _txtPass.Text;
            bool asService = _chkService.Checked;
            bool lanOnly = _chkLanOnly.Checked;

            SetBusy(true, "Kuruluyor ve yapılandırılıyor...");
            try
            {
                await Task.Run(() =>
                {
                    RunCmd("sc", "stop " + ServiceName);
                    RunCmd("taskkill", "/F /IM aysdesk-server.exe");
                    System.Threading.Thread.Sleep(700);

                    Directory.CreateDirectory(installDir);
                    string dataDir = Path.Combine(installDir, "data");
                    Directory.CreateDirectory(dataDir);

                    CopyPayloadFile("aysdesk-server.exe", installDir);
                    CopyPayloadFile("AysDeskServiceHost.exe", installDir);
                    CopyPayloadFile("icon.ico", installDir);
                    CopyPayloadFile("AysDeskSetupUI.exe", installDir);

                    // Kurulum config + şifre + güvenlik ayarlarını doğrudan yaz
                    File.WriteAllText(Path.Combine(dataDir, "server-config.json"),
                        "{\n  \"setupCompleted\": true,\n  \"port\": " + port + ",\n  \"adminPort\": " + adminPort + ",\n  \"adminHost\": \"0.0.0.0\"\n}", Encoding.UTF8);

                    File.WriteAllText(Path.Combine(dataDir, "admin-auth.json"),
                        "{\n  \"passwordHash\": \"" + Sha256Hex(pass) + "\",\n  \"updatedAt\": \"" + DateTime.UtcNow.ToString("o") + "\"\n}", Encoding.UTF8);

                    File.WriteAllText(Path.Combine(dataDir, "security-settings.json"),
                        "{\n  \"ipWhitelist\": [],\n  \"lanOnlyMode\": " + (lanOnly ? "true" : "false") + ",\n  \"githubRepoUrl\": \"https://github.com/mertpolat24/aysdesk\",\n  \"turnUrls\": [\"stun:stun.l.google.com:19302\", \"stun:stun1.l.google.com:19302\"],\n  \"turnUsername\": \"\",\n  \"turnCredential\": \"\"\n}", Encoding.UTF8);

                    WriteUninstallRegistry(installDir);

                    if (asService)
                    {
                        RunCmd("sc", "delete " + ServiceName);
                        System.Threading.Thread.Sleep(500);
                        string bin = Path.Combine(installDir, "AysDeskServiceHost.exe");
                        RunCmd("sc", "create " + ServiceName + " binPath= \"\\\"" + bin + "\\\"\" start= auto DisplayName= \"AysDesk Server (Alaca Yazilim)\"");
                        RunCmd("sc", "description " + ServiceName + " \"AysDesk acik kaynak uzak masaustu sunucusu (Alaca Yazilim).\"");
                        RunCmd("sc", "start " + ServiceName);
                    }
                    else
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = Path.Combine(installDir, "aysdesk-server.exe"),
                            WorkingDirectory = installDir,
                            UseShellExecute = false
                        });
                    }
                });

                SetBusy(false, "Kurulum tamamlandı! Yönetim paneli açılıyor...");
                Process.Start(new ProcessStartInfo("http://localhost:" + adminPort) { UseShellExecute = true });
                MessageBox.Show("AysDesk Server başarıyla kuruldu!\n\nSignaling Portu: " + port + "\nAdmin Paneli: http://localhost:" + adminPort + "\n\nBelirlediğiniz şifre ile hemen giriş yapabilirsiniz.", "AysDesk Server", MessageBoxButtons.OK, MessageBoxIcon.Information);
                Close();
            }
            catch (Exception ex)
            {
                SetBusy(false, "Hata: " + ex.Message);
                MessageBox.Show("Kurulum hatası: " + ex.Message, "Hata", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private async Task RunRepairAsync()
        {
            SetBusy(true, "Onarılıyor ve güncelleniyor...");
            try
            {
                await Task.Run(() =>
                {
                    RunCmd("sc", "stop " + ServiceName);
                    RunCmd("taskkill", "/F /IM aysdesk-server.exe");
                    System.Threading.Thread.Sleep(800);
                    CopyPayloadFile("aysdesk-server.exe", _existingInstallDir);
                    CopyPayloadFile("AysDeskServiceHost.exe", _existingInstallDir);
                    CopyPayloadFile("icon.ico", _existingInstallDir);
                    RunCmd("sc", "start " + ServiceName);
                });
                SetBusy(false, "Onarım tamamlandı!");
                MessageBox.Show("AysDesk Server başarıyla onarıldı ve servis yeniden başlatıldı.", "AysDesk Server", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                SetBusy(false, "Hata: " + ex.Message);
            }
        }

        private async Task RunUninstallAsync()
        {
            if (MessageBox.Show("AysDesk Server, Windows Servisi ve tüm ayarları kalıcı olarak silinecek. Devam edilsin mi?",
                "Kaldırma Onayı", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;

            SetBusy(true, "Windows Servisi ve dosyalar kaldırılıyor...");
            try
            {
                await Task.Run(() =>
                {
                    RunCmd("sc", "stop " + ServiceName);
                    System.Threading.Thread.Sleep(900);
                    RunCmd("sc", "delete " + ServiceName);
                    RunCmd("taskkill", "/F /IM aysdesk-server.exe");
                    RunCmd("taskkill", "/F /IM AysDeskServiceHost.exe");
                    System.Threading.Thread.Sleep(700);

                    try { Registry.LocalMachine.DeleteSubKeyTree(UninstKey, false); } catch { }

                    // Kendimiz installDir içinden çalışıyorsak cmd ile gecikmeli sil
                    string cmdArgs = "/c ping 127.0.0.1 -n 3 > nul & rd /s /q \"" + _existingInstallDir + "\"";
                    Process.Start(new ProcessStartInfo("cmd.exe", cmdArgs) { CreateNoWindow = true, UseShellExecute = false });
                });
                MessageBox.Show("AysDesk Server ve Windows Servisi başarıyla kaldırıldı.", "AysDesk Server", MessageBoxButtons.OK, MessageBoxIcon.Information);
                Close();
            }
            catch (Exception ex)
            {
                SetBusy(false, "Hata: " + ex.Message);
            }
        }

        private void CopyPayloadFile(string fileName, string destDir)
        {
            string src = Path.Combine(_payloadDir, fileName);
            string dst = Path.Combine(destDir, fileName);
            if (File.Exists(src) && !string.Equals(Path.GetFullPath(src), Path.GetFullPath(dst), StringComparison.OrdinalIgnoreCase))
            {
                File.Copy(src, dst, true);
            }
        }

        private void WriteUninstallRegistry(string installDir)
        {
            using (var k = Registry.LocalMachine.CreateSubKey(UninstKey))
            {
                if (k == null) return;
                k.SetValue("DisplayName", "AysDesk Server (Alaca Yazılım)");
                k.SetValue("DisplayVersion", AppVersion);
                k.SetValue("Publisher", "Alaca Yazılım");
                k.SetValue("DisplayIcon", Path.Combine(installDir, "icon.ico"));
                k.SetValue("InstallLocation", installDir);
                k.SetValue("UninstallString", "\"" + Path.Combine(installDir, "AysDeskSetupUI.exe") + "\"");
            }
        }

        private void OpenAdminFromConfig(string dir)
        {
            int adminPort = 8788;
            try
            {
                string cfg = File.ReadAllText(Path.Combine(dir, "data", "server-config.json"));
                var m = System.Text.RegularExpressions.Regex.Match(cfg, "\"adminPort\"\\s*:\\s*(\\d+)");
                if (m.Success) adminPort = int.Parse(m.Groups[1].Value);
            }
            catch { }
            Process.Start(new ProcessStartInfo("http://localhost:" + adminPort) { UseShellExecute = true });
        }

        [STAThread]
        public static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string payloadDir = args.Length > 0 && Directory.Exists(args[0])
                ? args[0]
                : AppDomain.CurrentDomain.BaseDirectory;
            Application.Run(new SetupForm(payloadDir));
        }
    }
}
