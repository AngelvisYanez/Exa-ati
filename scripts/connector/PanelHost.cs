using System;
using System.Drawing;
using System.IO;
using System.Diagnostics;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

/// <summary>
/// Host WebView2 del Conector SRI. La UI HTML usa los tokens visuales de EXA-ATI.
/// </summary>
class PanelHost {
    static readonly string ServerUrl = "https://ati.exacontable.com";
    static readonly Color BrandRed = Color.FromArgb(160, 37, 37);
    static readonly Color Gray50 = Color.FromArgb(245, 245, 243);

    readonly Form form;
    readonly WebView2 web;
    readonly string root;
    readonly string scriptsDir;
    readonly string stopFile;
    readonly string marker;
    readonly string cli;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();

    Process setup;
    Process worker;
    string connectorKey;
    bool closingAfterStop;

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        try {
            Application.Run(new PanelHost().form);
        } catch (Exception ex) {
            MessageBox.Show(ex.Message, "EXA-ATI | Conector SRI", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    PanelHost() {
        scriptsDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        root = Path.GetFullPath(Path.Combine(scriptsDir, "..", "..", ".."));
        marker = Path.Combine(root, ".installed");
        cli = Path.Combine(root, "node_modules", "tsx", "dist", "cli.mjs");
        stopFile = Path.Combine(Path.GetTempPath(), "exa-stop-" + Guid.NewGuid().ToString("N"));

        form = new Form {
            Text = "EXA-ATI | Conector SRI",
            StartPosition = FormStartPosition.CenterScreen,
            ClientSize = new Size(460, 620),
            FormBorderStyle = FormBorderStyle.FixedSingle,
            MaximizeBox = false,
            MinimizeBox = true,
            BackColor = Gray50
        };

        try {
            var ico = Path.Combine(scriptsDir, "exa-ati.ico");
            if (File.Exists(ico)) form.Icon = new Icon(ico);
        } catch { /* icono opcional */ }

        web = new WebView2 { Dock = DockStyle.Fill };
        form.Controls.Add(web);
        form.Load += async (s, e) => await InitWebAsync();
        form.FormClosing += OnFormClosing;

        var timer = new Timer { Interval = 500 };
        timer.Tick += (s, e) => PollProcesses();
        timer.Start();
        form.FormClosed += (s, e) => timer.Dispose();
    }

    async Task InitWebAsync() {
        var userData = Path.Combine(Path.GetTempPath(), "exa-ati-connector-webview");
        Directory.CreateDirectory(userData);
        var env = await CoreWebView2Environment.CreateAsync(null, userData);
        await web.EnsureCoreWebView2Async(env);
        web.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
        web.CoreWebView2.Settings.IsStatusBarEnabled = false;
        web.CoreWebView2.Settings.AreDevToolsEnabled = false;
        web.CoreWebView2.WebMessageReceived += OnWebMessage;

        var index = Path.Combine(scriptsDir, "ui", "index.html");
        if (!File.Exists(index)) throw new FileNotFoundException("No se encontró la UI del conector.", index);
        web.Source = new Uri(index);
    }

    void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        try {
            string raw;
            try {
                raw = e.TryGetWebMessageAsString();
            } catch {
                raw = null;
            }
            if (string.IsNullOrWhiteSpace(raw)) raw = e.WebMessageAsJson;
            var msg = json.Deserialize<WebMsg>(raw);
            if (msg == null || string.IsNullOrEmpty(msg.action)) return;

            switch (msg.action) {
                case "ready":
                    BootstrapUi();
                    break;
                case "install":
                    StartSetup();
                    break;
                case "start":
                    StartConnector(msg.email, msg.password);
                    break;
                case "stop":
                    StopConnector();
                    break;
            }
        } catch (Exception ex) {
            PostState(new UiState {
                view = "login",
                error = ex.Message,
                status = "No se pudo completar la acción.",
                statusKind = "err"
            });
        }
    }

    void BootstrapUi() {
        if (File.Exists(marker) && File.Exists(cli)) {
            PostState(new UiState {
                view = "login",
                status = "Apagado · listo para iniciar sesión",
                statusKind = "idle",
                clearError = true
            });
        } else {
            StartSetup();
        }
    }

    void StartSetup() {
        try {
            if (FindOnPath("node.exe") == null || FindOnPath("npm.cmd") == null) {
                throw new InvalidOperationException("Instala Node.js con npm, vuelve a abrir el conector y reintenta.");
            }
            PostState(new UiState {
                view = "install",
                title = "Instalando el conector SRI",
                hint = "Espera mientras se instalan los componentes. Luego ingresa con tu cuenta de EXA-ATI.",
                canRetry = false
            });
            var setupPs1 = Path.Combine(scriptsDir, "Setup.ps1");
            var psi = new ProcessStartInfo {
                FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + setupPs1 + "\"",
                UseShellExecute = false,
                CreateNoWindow = true
            };
            setup = Process.Start(psi);
        } catch (Exception ex) {
            PostState(new UiState {
                view = "install",
                title = "Instalación pendiente",
                hint = ex.Message,
                canRetry = true
            });
        }
    }

    void StartConnector(string email, string password) {
        try {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password)) {
                throw new InvalidOperationException("Indica tu correo/RUC y contraseña de EXA-ATI.");
            }
            PostState(new UiState {
                view = "login",
                busy = true,
                status = "Autorizando equipo en producción...",
                statusKind = "busy",
                clearError = true
            });

            var body = json.Serialize(new { email = email.Trim(), password });
            string response;
            try {
                response = PostJson(ServerUrl + "/api/sri/local-connector/register", body, null);
            } catch (WebException wex) {
                var detail = "";
                try {
                    using (var resp = wex.Response as HttpWebResponse)
                    using (var reader = resp != null ? new StreamReader(resp.GetResponseStream()) : null) {
                        detail = reader != null ? reader.ReadToEnd() : wex.Message;
                    }
                } catch { detail = wex.Message; }
                throw new InvalidOperationException(string.IsNullOrWhiteSpace(detail) ? wex.Message : detail);
            }
            var reg = json.Deserialize<RegisterResponse>(response);
            if (reg == null || string.IsNullOrEmpty(reg.connectorKey) || reg.connectorKey.Length < 32) {
                throw new InvalidOperationException("El servidor no autorizó este equipo.");
            }

            connectorKey = reg.connectorKey;
            PostJson(ServerUrl + "/api/sri/local-connector", json.Serialize(new { action = "connect" }), connectorKey);

            var node = FindOnPath("node.exe");
            if (node == null) throw new InvalidOperationException("No se encontró node.exe en el PATH.");

            if (File.Exists(stopFile)) File.Delete(stopFile);
            var psi = new ProcessStartInfo {
                FileName = node,
                Arguments = "node_modules/tsx/dist/cli.mjs scripts/connector/sri-local.ts",
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            psi.EnvironmentVariables.Remove("DATABASE_URL");
            psi.EnvironmentVariables.Remove("DIRECT_DATABASE_URL");
            psi.EnvironmentVariables.Remove("DIRECT_URL");
            psi.EnvironmentVariables.Remove("SRI_CONNECTOR_SESSION");
            psi.EnvironmentVariables["SRI_CONNECTOR_KEY"] = connectorKey;
            psi.EnvironmentVariables["SRI_CONNECTOR_URL"] = ServerUrl;
            psi.EnvironmentVariables["SRI_CONNECTOR_STOP_FILE"] = stopFile;

            worker = Process.Start(psi);
            PostState(new UiState {
                view = "login",
                running = true,
                status = "Encendido · " + (reg.email ?? email.Trim()),
                statusKind = "ok",
                clearError = true
            });
        } catch (Exception ex) {
            try { if (!string.IsNullOrEmpty(connectorKey)) PostJson(ServerUrl + "/api/sri/local-connector", json.Serialize(new { action = "disconnect" }), connectorKey); } catch { }
            connectorKey = null;
            PostState(new UiState {
                view = "login",
                running = false,
                error = "No se pudo conectar. Revisa correo/RUC y contraseña.",
                status = ex.Message,
                statusKind = "err"
            });
        }
    }

    void StopConnector() {
        try { File.WriteAllText(stopFile, "stop"); } catch { }
        PostState(new UiState {
            view = "login",
            running = true,
            busy = true,
            status = "Apagando al finalizar el trabajo actual...",
            statusKind = "warn"
        });
    }

    void PollProcesses() {
        if (setup != null && setup.HasExited) {
            var ok = setup.ExitCode == 0 && File.Exists(cli);
            setup.Dispose();
            setup = null;
            if (ok) {
                File.WriteAllText(marker, "ok");
                PostState(new UiState {
                    view = "login",
                    status = "Apagado · listo para iniciar sesión",
                    statusKind = "idle",
                    clearError = true
                });
            } else {
                PostState(new UiState {
                    view = "install",
                    title = "Instalación pendiente",
                    hint = "npm no pudo terminar la instalación. Comprueba tu conexión a Internet y pulsa Reintentar instalación.",
                    canRetry = true
                });
            }
        }

        if (worker != null && worker.HasExited) {
            var code = worker.ExitCode;
            worker.Dispose();
            worker = null;
            try { if (!string.IsNullOrEmpty(connectorKey)) PostJson(ServerUrl + "/api/sri/local-connector", json.Serialize(new { action = "disconnect" }), connectorKey); } catch { }
            connectorKey = null;
            try { if (File.Exists(stopFile)) File.Delete(stopFile); } catch { }
            PostState(new UiState {
                view = "login",
                running = false,
                status = code == 0 ? "Apagado · listo para iniciar sesión" : "Conexión interrumpida. Inicia sesión de nuevo.",
                statusKind = code == 0 ? "idle" : "err",
                clearError = true
            });
            if (closingAfterStop) {
                closingAfterStop = false;
                form.Close();
            }
        }
    }

    void OnFormClosing(object sender, FormClosingEventArgs e) {
        if (setup != null) {
            e.Cancel = true;
            PostState(new UiState {
                view = "install",
                title = "Instalando el conector SRI",
                hint = "Espera a que termine la instalación antes de cerrar.",
                canRetry = false
            });
            return;
        }
        if (worker != null && !worker.HasExited) {
            e.Cancel = true;
            closingAfterStop = true;
            StopConnector();
        }
    }

    void PostState(UiState state) {
        if (web == null || web.CoreWebView2 == null) return;
        var payload = json.Serialize(state);
        form.BeginInvoke(new Action(() => {
            try { web.CoreWebView2.PostWebMessageAsJson(payload); } catch { }
        }));
    }

    static string PostJson(string url, string body, string connectorKey) {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.Method = "POST";
        req.ContentType = "application/json; charset=utf-8";
        req.Timeout = 30000;
        req.AllowAutoRedirect = false;
        if (!string.IsNullOrEmpty(connectorKey)) req.Headers["x-sri-connector-key"] = connectorKey;
        var bytes = Encoding.UTF8.GetBytes(body);
        using (var stream = req.GetRequestStream()) stream.Write(bytes, 0, bytes.Length);
        using (var resp = (HttpWebResponse)req.GetResponse())
        using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8)) {
            return reader.ReadToEnd();
        }
    }

    static string FindOnPath(string fileName) {
        try {
            var values = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (var part in values.Split(Path.PathSeparator)) {
                var full = Path.Combine(part.Trim('"'), fileName);
                if (File.Exists(full)) return full;
            }
        } catch { }
        return null;
    }

    class WebMsg {
        public string action { get; set; }
        public string email { get; set; }
        public string password { get; set; }
    }

    class RegisterResponse {
        public string connectorKey { get; set; }
        public string email { get; set; }
    }

    class UiState {
        public string view { get; set; }
        public string title { get; set; }
        public string hint { get; set; }
        public bool? canRetry { get; set; }
        public bool? running { get; set; }
        public bool? busy { get; set; }
        public string status { get; set; }
        public string statusKind { get; set; }
        public string error { get; set; }
        public bool? clearError { get; set; }
    }
}
