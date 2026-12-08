using System;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;
using System.Runtime.InteropServices;
// Reflection used for WScript.Shell shortcut without Microsoft.CSharp dependency.

class Installer {
    static readonly Color BrandRed = Color.FromArgb(160, 37, 37);
    static readonly Color Gray50 = Color.FromArgb(245, 245, 243);
    static readonly Color Gray500 = Color.FromArgb(111, 111, 109);
    static readonly Color Gray700 = Color.FromArgb(64, 64, 62);
    static readonly Color Gray900 = Color.FromArgb(26, 26, 24);

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try {
            using (var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("connector.zip")) {
                if (payload == null) throw new InvalidOperationException("Falta el paquete del conector.");
                var hash = BitConverter.ToString(SHA256.Create().ComputeHash(payload)).Replace("-", "");
                if (args.Length == 1 && args[0] == "--verify") { Console.WriteLine(hash); return 0; }
                payload.Position = 0;

                bool createShortcut = true;
                if (!AskInstallOptions(ref createShortcut)) return 2;

                var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EXA-ATI", "Conector", hash);
                Directory.CreateDirectory(root);
                using (var archive = new ZipArchive(payload)) {
                    foreach (var entry in archive.Entries) {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        var target = Path.GetFullPath(Path.Combine(root, entry.FullName));
                        if (!target.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        entry.ExtractToFile(target, true);
                    }
                }

                var scripts = Path.Combine(root, @"scripts\connector\distribution");
                var iconPath = EnsureIcon(root, scripts);
                WriteLauncher(root, scripts);

                if (createShortcut) {
                    CreateDesktopShortcut(scripts, iconPath);
                }

                return RunPanel(scripts);
            }
        } catch (Exception e) {
            MessageBox.Show(e.Message, "EXA-ATI | Conector SRI", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static bool AskInstallOptions(ref bool createShortcut) {
        using (var form = new Form()) {
            form.Text = "EXA-ATI | Instalar Conector SRI";
            form.StartPosition = FormStartPosition.CenterScreen;
            form.ClientSize = new Size(440, 280);
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.MaximizeBox = false;
            form.MinimizeBox = false;
            form.BackColor = Gray50;
            form.Font = new Font("Segoe UI", 9f);

            var header = new Panel { Bounds = new Rectangle(0, 0, 440, 56), BackColor = BrandRed };
            form.Controls.Add(header);

            try {
                using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("exa.ico")) {
                    if (stream != null) form.Icon = new Icon(stream);
                }
            } catch { /* icon opcional */ }

            var title = new Label {
                Text = "EXA-ATI · Conector SRI",
                ForeColor = Color.White,
                Font = new Font("Segoe UI Semibold", 12f),
                Bounds = new Rectangle(16, 16, 400, 24)
            };
            header.Controls.Add(title);

            var card = new Panel { Bounds = new Rectangle(20, 72, 400, 180), BackColor = Color.White };
            form.Controls.Add(card);

            var intro = new Label {
                Text = "Se instalará el conector en este equipo y se conectará a producción (ati.exacontable.com).",
                ForeColor = Gray700,
                Bounds = new Rectangle(16, 14, 368, 40)
            };
            card.Controls.Add(intro);

            var check = new CheckBox {
                Text = "Crear acceso directo en el escritorio",
                Checked = true,
                ForeColor = Gray900,
                Font = new Font("Segoe UI", 10f),
                Bounds = new Rectangle(16, 68, 368, 28)
            };
            card.Controls.Add(check);

            var hint = new Label {
                Text = "El acceso directo usará el isologo EXA-ATI.",
                ForeColor = Gray500,
                Font = new Font("Segoe UI", 8f),
                Bounds = new Rectangle(16, 100, 368, 20)
            };
            card.Controls.Add(hint);

            var ok = new Button {
                Text = "Instalar y abrir",
                Bounds = new Rectangle(16, 132, 180, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = BrandRed,
                ForeColor = Color.White,
                Font = new Font("Segoe UI Semibold", 10f),
                DialogResult = DialogResult.OK
            };
            ok.FlatAppearance.BorderSize = 0;
            card.Controls.Add(ok);

            var cancel = new Button {
                Text = "Cancelar",
                Bounds = new Rectangle(204, 132, 180, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Gray700,
                ForeColor = Color.White,
                Font = new Font("Segoe UI Semibold", 10f),
                DialogResult = DialogResult.Cancel
            };
            cancel.FlatAppearance.BorderSize = 0;
            card.Controls.Add(cancel);

            form.AcceptButton = ok;
            form.CancelButton = cancel;

            if (form.ShowDialog() != DialogResult.OK) return false;
            createShortcut = check.Checked;
            return true;
        }
    }

    static string EnsureIcon(string root, string scripts) {
        var dest = Path.Combine(root, "exa-ati.ico");
        var fromZip = Path.Combine(scripts, "exa-ati.ico");
        if (File.Exists(fromZip)) {
            File.Copy(fromZip, dest, true);
            return dest;
        }
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("exa.ico")) {
            if (stream == null) return dest;
            using (var file = File.Create(dest)) stream.CopyTo(file);
        }
        return dest;
    }

    static void WriteLauncher(string root, string scripts) {
        var launcher = Path.Combine(root, "EXA-ATI Conector SRI.cmd");
        var host = Path.Combine(scripts, "PanelHost.exe");
        var panel = Path.Combine(scripts, "Panel.ps1");
        var ps = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        if (File.Exists(host)) {
            File.WriteAllText(launcher,
                "@echo off\r\n" +
                "start \"\" \"" + host + "\"\r\n");
        } else {
            File.WriteAllText(launcher,
                "@echo off\r\n" +
                "\"" + ps + "\" -NoProfile -ExecutionPolicy Bypass -File \"" + panel + "\"\r\n");
        }
    }

    static void CreateDesktopShortcut(string scripts, string iconPath) {
        var desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        var linkPath = Path.Combine(desktop, "EXA-ATI Conector SRI.lnk");
        var host = Path.Combine(scripts, "PanelHost.exe");
        var ps = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        var panel = Path.Combine(scripts, "Panel.ps1");
        var shellType = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(shellType);
        object shortcut = shellType.InvokeMember("CreateShortcut",
            System.Reflection.BindingFlags.InvokeMethod, null, shell, new object[] { linkPath });
        var shortcutType = shortcut.GetType();
        if (File.Exists(host)) {
            shortcutType.InvokeMember("TargetPath", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { host });
            shortcutType.InvokeMember("Arguments", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { "" });
        } else {
            shortcutType.InvokeMember("TargetPath", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { ps });
            shortcutType.InvokeMember("Arguments", System.Reflection.BindingFlags.SetProperty, null, shortcut,
                new object[] { "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + panel + "\"" });
        }
        shortcutType.InvokeMember("WorkingDirectory", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { scripts });
        shortcutType.InvokeMember("WindowStyle", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { 1 });
        shortcutType.InvokeMember("Description", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { "Conector SRI de EXA-ATI" });
        if (File.Exists(iconPath)) {
            shortcutType.InvokeMember("IconLocation", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { iconPath });
        }
        shortcutType.InvokeMember("Save", System.Reflection.BindingFlags.InvokeMethod, null, shortcut, null);
        Marshal.FinalReleaseComObject(shortcut);
        Marshal.FinalReleaseComObject(shell);
    }

    static int RunPanel(string folder) {
        var host = Path.Combine(folder, "PanelHost.exe");
        ProcessStartInfo psi;
        if (File.Exists(host)) {
            psi = new ProcessStartInfo(host) {
                WorkingDirectory = folder,
                UseShellExecute = true
            };
        } else {
            psi = new ProcessStartInfo(
                Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                "-NoProfile -ExecutionPolicy Bypass -File \"" + Path.Combine(folder, "Panel.ps1") + "\"");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
        }
        using (var child = Process.Start(psi)) {
            child.WaitForExit();
            return child.ExitCode;
        }
    }
}
