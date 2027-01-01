using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class MatchstampWindow : Form {
    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    readonly NotifyIcon tray;
    readonly TrayPanel menu;
    readonly string profile;
    readonly Uri home;
    WebView2 view;
    bool busy;
    bool quitting;

    [STAThread]
    static void Main() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
        catch (EntryPointNotFoundException) {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8)) {
            var address = input.ReadLine();
            if (String.IsNullOrEmpty(address)) return;
            if (address.StartsWith("error ")) {
                MessageBox.Show(address.Substring(6), "Matchstamp", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            var app = new MatchstampWindow(new Uri(address), input.ReadLine(), input.ReadLine());
            app.Shown += async delegate {
                app.Listen(input);
                await app.Open();
            };
            Application.Run(app);
        }
    }

    static Rectangle InitialBounds(Rectangle area) {
        int width = Math.Max(Math.Min(area.Width - 32, 1360), (int)Math.Round(area.Width * .92));
        int height = Math.Max(Math.Min(area.Height - 32, 920), (int)Math.Round(area.Height * .92));
        return new Rectangle(area.Left + (area.Width - width) / 2,
            area.Top + (area.Height - height) / 2, width, height);
    }

    MatchstampWindow(Uri address, string directory, string version) {
        home = address;
        profile = directory;
        Text = "Matchstamp";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96,96);
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        MinimumSize = new Size(Math.Min(560, area.Width), Math.Min(440, area.Height));
        Bounds = InitialBounds(area);
        tray = new NotifyIcon { Icon = Icon, Text = Text, Visible = true };
        menu = new TrayPanel(tray, version, async action => {
            if (action == TrayAction.Quit) await Release(true);
            else if (action == TrayAction.Lightweight && view != null) await Release(false);
            else await Open();
        });
        tray.MouseUp += delegate(object sender, MouseEventArgs e) {
            if (e.Button == MouseButtons.Right && !quitting) menu.Popup(Cursor.Position);
        };
        tray.MouseDoubleClick += async delegate(object sender, MouseEventArgs e) {
            if (e.Button == MouseButtons.Left) await Open();
        };
        FormClosing += delegate(object sender, FormClosingEventArgs e) {
            if (e.CloseReason == CloseReason.UserClosing && !quitting) {
                e.Cancel = true;
                Hide();
            }
        };
        FormClosed += delegate {
            tray.Visible = false;
            tray.Dispose();
            menu.Dispose();
        };
    }

    async void Listen(StreamReader input) {
        while (!quitting) {
            string command;
            try { command = await Task.Run(() => input.ReadLine()); }
            catch (IOException) { command = null; }
            if (command == null || command == "quit") {
                quitting = true;
                Close();
                return;
            }
            if (command == "cleanup-warning")
                MessageBox.Show(this, "旧程序暂时无法清理，退出后请检查更新目录。", Text);
            if (command == "tray") {
                menu.Popup(Cursor.Position);
                Report(menu.Status);
            }
            if (command == "light") await Release(false);
            if (command == "open") await Open();
            if (command == "exit") await Release(true);
        }
    }

    void Report(string message) {
        using (var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)))
            output.WriteLine(message);
    }

    async Task Open() {
        if (busy || quitting) return;
        menu.Hide();
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        if (view != null) return;
        busy = true;
        try {
            menu.RefreshStatus(false);
            view = new WebView2 { Dock = DockStyle.Fill };
            Controls.Add(view);
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            if (quitting) return;
            await view.EnsureCoreWebView2Async(environment);
            var core = view.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = true;
            core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
                Uri source;
                if (view == null || core != view.CoreWebView2 ||
                    !Uri.TryCreate(e.Source, UriKind.Absolute, out source) ||
                    source.Scheme != home.Scheme || source.Authority != home.Authority ||
                    source.AbsolutePath != home.AbsolutePath) return;
                try { menu.Receive(e.TryGetWebMessageAsString()); }
                catch (ArgumentException) {}
            };
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                Uri target;
                if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out target) ||
                    target.Scheme != home.Scheme || target.Authority != home.Authority)
                    e.Cancel = true;
            };
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled = true;
                Uri target;
                if (e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out target) &&
                    target.Scheme == Uri.UriSchemeHttps && target.UserInfo == "") {
                    try { Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true }); }
                    catch { MessageBox.Show(this, "无法打开外部链接。", Text); }
                }
            };
            core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e) {
                if (e.IsSuccess) Report("ready");
                else if (!quitting && !busy && view != null)
                    MessageBox.Show(this, "无法连接 Matchstamp 本机服务。请从托盘退出并重新打开。", Text);
            };
            core.Navigate(home.AbsoluteUri);
        } catch (Exception e) {
            if (!quitting) {
                MessageBox.Show(this, "无法打开 Matchstamp。请检查 WebView2 运行时和数据目录。\n" +
                    e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                quitting = true;
                Close();
            }
        } finally { busy = false; }
    }

    async Task Release(bool exit) {
        if (busy || quitting) return;
        menu.Hide();
        busy = true;
        try {
            if (view != null) {
                var core = view.CoreWebView2;
                if (await core.ExecuteScriptAsync("window.matchstampCanClose?.() ?? true") == "false") {
                    Show();
                    Activate();
                    if (!exit) {
                        MessageBox.Show(this, "档案尚未保存，请检查保存状态后重试。", Text);
                        return;
                    }
                    if (MessageBox.Show(this, "仍有未保存的改动。要放弃这些改动并退出吗？", Text,
                        MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                        return;
                }
                Hide();
                if (!exit) await core.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache);
                Controls.Remove(view);
                view.Dispose();
                view = null;
            }
            if (exit) {
                quitting = true;
                Close();
            } else {
                menu.RefreshStatus(true);
                Report("light");
            }
        } catch (Exception) {
            if (!quitting) {
                Show();
                if (!exit) {
                    MessageBox.Show(this, "无法确认保存状态或释放缓存。请检查档案后再试。", Text);
                    return;
                }
                if (MessageBox.Show(this, "无法确认保存状态。仍要退出吗？", Text,
                        MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes) {
                    quitting = true;
                    Close();
                }
            }
        } finally { busy = false; }
    }
}
