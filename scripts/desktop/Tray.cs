using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Globalization;
using System.Windows.Forms;
using Microsoft.Win32;

enum TrayAction { Open, Lightweight, Quit }

sealed class TrayPanel : Form {
    readonly string version;
    readonly Image dayMark = Image.FromFile("lockup-en.png");
    readonly Image nightMark = Image.FromFile("lockup-en-inverse.png");
    readonly TrayButton[] actions = new TrayButton[3];
    readonly NotifyIcon icon;
    readonly Action<TrayAction> select;
    bool english, day, lightweight, keyboard;
    string mode = "system", count = "–";
    float scale = 1;

    static Color Hex(int rgb) => Color.FromArgb(255, Color.FromArgb(rgb));
    Color Surface => Hex(day ? 0xfcfaf3 : 0x222320);
    Color Ink => Hex(day ? 0x1e1e2b : 0xf5f4ed);
    Color Muted => Hex(day ? 0x5e5c60 : 0xc1c1b6);
    Color Line => Hex(day ? 0xd5d0c2 : 0x41423b);
    Color Accent => Hex(day ? 0x3944b1 : 0xc3f527);
    Color Tint => Hex(day ? 0xe5e7ff : 0x343e20);

    string Installed => english
        ? count + (count == "1" ? " plugin installed" : " plugins installed")
        : "已安装 " + count + " 个插件";

    public TrayPanel(NotifyIcon icon, string version, Action<TrayAction> select) {
        this.version = "v" + version;
        this.icon = icon;
        this.select = select;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        DoubleBuffered = true;
        ShowInTaskbar = false;
        TopMost = true;
        AccessibleRole = AccessibleRole.MenuPopup;
        for (int i = 0; i < actions.Length; i++) {
            var button = new TrayButton(this, (TrayAction)i);
            actions[i] = button;
            Controls.Add(button);
        }
        Deactivate += delegate { Hide(); };
        day = SystemLight();
        RefreshStatus(false);
    }

    protected override CreateParams CreateParams {
        get {
            var style = base.CreateParams;
            style.ExStyle |= 0x80;
            style.ClassStyle |= 0x20000;
            return style;
        }
    }

    static bool SystemLight() {
        try {
            return (int)Registry.GetValue(
                @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
                "AppsUseLightTheme", 1) != 0;
        } catch { return true; }
    }

    public void Receive(string status) {
        if (status == null || status.Length > 48 || lightweight) return;
        var data = status.Split('|');
        int number;
        if (data.Length != 5 || data[0] != "tray" ||
            !int.TryParse(data[1], NumberStyles.None, CultureInfo.InvariantCulture, out number) ||
            (data[2] != "zh-CN" && data[2] != "en") ||
            (data[3] != "light" && data[3] != "dark" && data[3] != "system") ||
            (data[4] != "light" && data[4] != "dark") ||
            (data[3] != "system" && data[3] != data[4])) return;
        count = number.ToString(CultureInfo.InvariantCulture);
        english = data[2] == "en";
        mode = data[3];
        day = data[4] == "light";
        RefreshStatus(false);
    }

    public void RefreshStatus(bool compact) {
        lightweight = compact;
        if (lightweight && mode == "system") day = SystemLight();
        var state = english ? "Lightweight mode" : "轻量模式";
        string title = "Matchstamp " + version + "\n" + Installed + (lightweight ? " · " + state : "");
        icon.Text = title.Length <= 63 ? title : "Matchstamp\n" + Installed;
        AccessibleName = title;
        BackColor = Surface;
        actions[0].Text = english ? "Open main window" : "打开主窗口";
        actions[1].Text = state;
        actions[1].AccessibleName = state + (english ? (lightweight ? ", on" : ", off") : (lightweight ? "，已开启" : "，已关闭"));
        actions[2].Text = english ? "Quit Matchstamp" : "退出 Matchstamp";
        Invalidate(true);
    }

    public string Status => string.Join(" ", "tray", version, count,
        english ? "en" : "zh-CN", mode, lightweight ? "lightweight" : "normal");

    int Px(int value) => (int)Math.Round(value * scale);

    public void Popup(Point anchor) {
        keyboard = false;
        RefreshStatus(lightweight);
        var area = Screen.FromPoint(anchor).WorkingArea;
        Location = anchor;
        using (var g = CreateGraphics()) scale = g.DpiX / 96f;
        var width = Px(280);
        var height = Px(222);
        int left = Math.Max(area.Left + Px(6), Math.Min(anchor.X - width / 2, area.Right - width - Px(6)));
        int top = anchor.Y - height - Px(8);
        if (top < area.Top) top = anchor.Y + Px(8);
        top = Math.Max(area.Top + Px(6), Math.Min(top, area.Bottom - height - Px(6)));
        Bounds = new Rectangle(left, top, width, height);
        using (var path = Round(0, 0, width, height, Px(16))) {
            var prior = Region;
            Region = new Region(path);
            prior?.Dispose();
        }
        int[] rows = { 81, 123, 174 };
        for (int i = 0; i < actions.Length; i++)
            actions[i].Bounds = new Rectangle(Px(8), Px(rows[i]), Px(264), Px(40));
        Show();
        Activate();
        actions[0].Focus();
    }

    protected override bool ProcessCmdKey(ref Message message, Keys key) {
        if (key == Keys.Escape) { Hide(); return true; }
        if (key == Keys.Down || key == Keys.Up || key == Keys.Home || key == Keys.End ||
            key == Keys.Tab || key == (Keys.Tab | Keys.Shift)) {
            bool previous = key == Keys.Up || key == (Keys.Tab | Keys.Shift);
            int i = keyboard ? Array.FindIndex(actions, item => item.Focused) : -1;
            int next = key == Keys.Home ? 0 : key == Keys.End ? actions.Length - 1 :
                i < 0 ? (previous ? actions.Length - 1 : 0) :
                (i + (previous ? actions.Length - 1 : 1)) % actions.Length;
            keyboard = true;
            actions[next].Focus();
            Invalidate(true);
            return true;
        }
        if (key == Keys.Enter || key == Keys.Space) {
            var item = keyboard ? Array.Find(actions, button => button.Focused) : null;
            (item ?? actions[0]).PerformClick();
            return true;
        }
        return base.ProcessCmdKey(ref message, key);
    }

    protected override void Dispose(bool disposing) {
        if (disposing) {
            dayMark.Dispose();
            nightMark.Dispose();
        }
        base.Dispose(disposing);
    }

    static GraphicsPath Round(float x, float y, float width, float height, float r) {
        var path = new GraphicsPath();
        float d = 2 * r;
        path.AddArc(x, y, d, d, 180, 90);
        path.AddArc(x + width - d, y, d, d, 270, 90);
        path.AddArc(x + width - d, y + height - d, d, d, 0, 90);
        path.AddArc(x, y + height - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    static void Fill(Graphics g, Color color, float x, float y, float w, float h, float r) {
        using (var path = Round(x, y, w, h, r))
        using (var brush = new SolidBrush(color)) g.FillPath(brush, path);
    }

    static void Label(Graphics g, string text, Color color, float size, RectangleF frame, bool center = false) {
        using (var font = new Font(center ? "Segoe UI Semibold" : "Microsoft YaHei UI", size, GraphicsUnit.Pixel))
        using (var brush = new SolidBrush(color))
        using (var format = new StringFormat(StringFormatFlags.NoWrap)) {
            format.Alignment = center ? StringAlignment.Center : StringAlignment.Near;
            format.LineAlignment = StringAlignment.Center;
            format.Trimming = StringTrimming.EllipsisCharacter;
            g.DrawString(text, font, brush, frame, format);
        }
    }

    void Prepare(Graphics g) {
        g.Clear(Surface);
        g.ScaleTransform(scale, scale);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
    }

    protected override void OnPaint(PaintEventArgs e) {
        var g = e.Graphics;
        Prepare(g);
        var mark = day ? dayMark : nightMark;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.DrawImage(mark, 19f, 13f, 119f, 119f * mark.Height / mark.Width);
        using (var font = new Font("Segoe UI Semibold", 12, GraphicsUnit.Pixel)) {
            float width = Math.Max(56, Math.Min(108, g.MeasureString(version, font).Width + 14));
            Fill(g, Tint, 261 - width, 15, width, 22, 11);
            Label(g, version, Accent, 12, new RectangleF(264 - width, 15, width - 6, 22), true);
        }
        Label(g, Installed, Muted, 13, new RectangleF(18, 42, 243, 23));
        using (var pen = new Pen(Line, 1)) {
            g.DrawLine(pen, 19, 74, 261, 74);
            g.DrawLine(pen, 19, 168, 261, 168);
            using (var edge = Round(.5f, .5f, 279, 221, 16)) g.DrawPath(pen, edge);
        }
    }

    sealed class TrayButton : Button {
        readonly TrayPanel panel;
        readonly TrayAction action;
        bool hover;

        public TrayButton(TrayPanel panel, TrayAction action) {
            this.panel = panel;
            this.action = action;
            DoubleBuffered = true;
            Cursor = Cursors.Hand;
            AccessibleRole = action == TrayAction.Lightweight ? AccessibleRole.CheckButton : AccessibleRole.MenuItem;
            MouseEnter += delegate { hover = true; Invalidate(); };
            MouseMove += delegate {
                if (!panel.keyboard) return;
                panel.keyboard = false;
                panel.Invalidate(true);
            };
            MouseLeave += delegate { hover = false; Invalidate(); };
            VisibleChanged += delegate { hover = false; };
            Click += delegate {
                panel.Hide();
                panel.select(action);
            };
        }

        protected override void OnPaint(PaintEventArgs e) {
            var g = e.Graphics;
            panel.Prepare(g);
            bool focus = Focused && panel.keyboard;
            bool active = panel.keyboard ? focus : hover;
            var color = active ? panel.Accent : panel.Ink;
            if (active && action == TrayAction.Quit) color = Hex(panel.day ? 0xad381e : 0xff9aab);
            if (active) Fill(g, action == TrayAction.Quit
                ? Hex(panel.day ? 0xffe3d7 : 0x482831) : panel.Tint, 0, 0, 264, 40, 9);
            Label(g, Text, color, 14, new RectangleF(40, 0, 173, 40));
            using (var pen = new Pen(color, 1.6f)) {
                pen.StartCap = pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;
                if (focus) {
                    using (var edge = Round(1, 1, 262, 38, 9)) g.DrawPath(pen, edge);
                }
                if (action == TrayAction.Open) {
                    using (var frame = Round(13, 13, 16, 14, 2.5f)) g.DrawPath(pen, frame);
                    g.DrawLine(pen, 13, 17.5f, 29, 17.5f);
                    g.DrawLine(pen, 18, 18, 18, 27);
                    pen.Color = active ? color : panel.Muted;
                    g.DrawLine(pen, 239, 24, 247, 16);
                    g.DrawLine(pen, 239, 16, 247, 16);
                    g.DrawLine(pen, 247, 16, 247, 24);
                } else if (action == TrayAction.Lightweight) {
                    g.DrawBezier(pen, 16, 25, 12, 15, 22, 11, 29, 12);
                    g.DrawBezier(pen, 29, 12, 30, 19, 26, 29, 16, 25);
                    g.DrawLine(pen, 13, 28, 24, 17);
                    bool on = panel.lightweight;
                    Fill(g, on ? panel.Accent : Hex(panel.day ? 0xc0bfb8 : 0x62645b), 219, 11, 33, 18, 9);
                    Fill(g, on && !panel.day ? panel.Surface : Color.White, on ? 236 : 221, 13, 14, 14, 7);
                } else {
                    g.DrawArc(pen, 13.5f, 12.5f, 15, 15, -52, 284);
                    g.DrawLine(pen, 21, 11, 21, 19);
                }
            }
        }
    }
}
