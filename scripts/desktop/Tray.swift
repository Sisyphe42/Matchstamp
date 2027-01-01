import AppKit
import WebKit
import Carbon.HIToolbox

enum TrayAction: Int, CaseIterable { case open, lightweight, quit }

@MainActor private func color(_ rgb: Int) -> NSColor {
    NSColor(srgbRed: CGFloat((rgb >> 16) & 255) / 255,
            green: CGFloat((rgb >> 8) & 255) / 255,
            blue: CGFloat(rgb & 255) / 255, alpha: 1)
}

@MainActor private func fill(_ ink: NSColor, _ rect: NSRect, _ radius: CGFloat) {
    ink.setFill()
    NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
}

@MainActor private func label(_ text: String, _ ink: NSColor, _ size: CGFloat, _ frame: NSRect, emphasis: Bool = false, trailing: Bool = false) {
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingTail
    style.alignment = trailing ? .right : .left
    let font = NSFont.systemFont(ofSize: size, weight: emphasis ? .semibold : .regular)
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: ink, .paragraphStyle: style]
    var rect = frame
    rect.origin.y += max(0, (frame.height - (text as NSString).size(withAttributes: attrs).height) * 0.5)
    (text as NSString).draw(in: rect, withAttributes: attrs)
}

final class TrayPanel: NSPanel, WKScriptMessageHandler {
    private(set) var version = ""
    private var home: URL?
    static let size = NSSize(width: 184, height: 128)
    static let corner: CGFloat = 10
    weak var button: NSStatusBarButton?
    weak var source: WKWebView?
    var select: ((TrayAction) -> Void)?
    private var rows: [TrayRow] = []
    private var count = "–"
    private var english = false
    private var mode = "system"
    private(set) var day = true
    private(set) var lightweight = false
    private(set) var focus: Int?
    override var canBecomeKey: Bool { true }

    var surface: NSColor { color(day ? 0xfcfaf3 : 0x222320) }
    var ink: NSColor { color(day ? 0x1e1e2b : 0xf5f4ed) }
    var muted: NSColor { color(day ? 0x5e5c60 : 0xc1c1b6) }
    var line: NSColor { color(day ? 0xd5d0c2 : 0x41423b) }
    var accent: NSColor { color(day ? 0x3944b1 : 0xc3f527) }
    var tint: NSColor { color(day ? 0xe5e7ff : 0x343e20) }
    var installed: String {
        english ? count + (count == "1" ? " plugin installed" : " plugins installed") : "已安装 " + count + " 个插件"
    }
    var status: String {
        ["tray", version, count, english ? "en" : "zh-CN", mode, lightweight ? "lightweight" : "normal",
         String(Int(frame.width)) + "x" + String(Int(frame.height))].joined(separator: " ")
    }

    convenience init(home: URL, version: String) {
        let rect = NSRect(origin: .zero, size: Self.size)
        self.init(contentRect: rect, styleMask: .borderless, backing: .buffered, defer: false)
        self.version = "v" + version
        self.home = home
        isReleasedWhenClosed = false
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        hidesOnDeactivate = true
        level = .popUpMenu
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
        let face = TrayFace(frame: rect)
        face.wantsLayer = true
        face.layer?.cornerRadius = Self.corner
        face.layer?.masksToBounds = true
        contentView = face
        let offsets: [CGFloat] = [34, 62, 96]
        for action in TrayAction.allCases {
            let row = TrayRow(frame: NSRect(x: 4, y: offsets[action.rawValue], width: rect.width - 8, height: 28))
            row.tag = action.rawValue
            row.isBordered = false
            row.focusRingType = .none
            row.target = self
            row.action = #selector(tapped(_:))
            face.addSubview(row)
            rows.append(row)
        }
        day = systemLight
        refresh(false)
    }

    private var systemLight: Bool {
        NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) != .darkAqua
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard !lightweight, let home, let source, message.webView === source, message.frameInfo.isMainFrame,
              let url = message.frameInfo.request.url, url.scheme == home.scheme,
              url.host == home.host, url.port == home.port, url.path == home.path,
              let text = message.body as? String, text.utf8.count <= 48 else { return }
        let parts = text.components(separatedBy: "|")
        guard parts.count == 5, parts[0] == "tray",
              let n = Int32(parts[1]), n >= 0, String(n) == parts[1],
              ["zh-CN", "en"].contains(parts[2]), ["light", "dark", "system"].contains(parts[3]),
              ["light", "dark"].contains(parts[4]), parts[3] == "system" || parts[3] == parts[4] else { return }
        count = parts[1]
        english = parts[2] == "en"
        mode = parts[3]
        day = parts[4] == "light"
        refresh(false)
    }

    func refresh(_ compact: Bool) {
        lightweight = compact
        if compact && mode == "system" { day = systemLight }
        let action = english ? "Lightweight mode" : "轻量模式"
        title = "Matchstamp " + version + "\n" + installed + (compact ? " · " + action : "")
        button?.toolTip = title
        rows[0].title = english ? "Open main window" : "打开主窗口"
        rows[1].title = action
        rows[1].setAccessibilityLabel(action + (english ? (compact ? ", on" : ", off") : (compact ? "，已开启" : "，已关闭")))
        rows[2].title = english ? "Quit Matchstamp" : "退出 Matchstamp"
        contentView?.needsDisplay = true
        redrawRows()
    }

    func popup() {
        refresh(lightweight)
        guard let parent = button?.window, let screen = parent.screen ?? NSScreen.main else { return }
        let area = screen.visibleFrame.insetBy(dx: 6, dy: 6)
        let x = min(max(parent.frame.midX - frame.width / 2, area.minX), area.maxX - frame.width)
        let y = max(area.minY, min(parent.frame.minY - 6, area.maxY) - frame.height)
        setFrameOrigin(NSPoint(x: x, y: y))
        focus = nil
        for row in rows { row.hover = false }
        NSApp.activate(ignoringOtherApps: true)
        makeKeyAndOrderFront(nil)
    }

    override func resignKey() {
        super.resignKey()
        orderOut(nil)
    }

    @objc private func tapped(_ sender: NSButton) {
        if let action = TrayAction(rawValue: sender.tag) {
            orderOut(nil)
            select?(action)
        }
    }

    override func sendEvent(_ event: NSEvent) {
        guard event.type == .keyDown else { super.sendEvent(event); return }
        switch Int(event.keyCode) {
        case kVK_Escape: orderOut(nil); return
        case kVK_Return, kVK_Space, kVK_ANSI_KeypadEnter: tapped(rows[focus ?? 0]); return
        case kVK_UpArrow: focus = ((focus ?? 0) + rows.count - 1) % rows.count
        case kVK_DownArrow: focus = ((focus ?? -1) + 1) % rows.count
        case kVK_Tab:
            let previous = event.modifierFlags.contains(.shift)
            focus = ((focus ?? (previous ? 0 : -1)) + (previous ? rows.count - 1 : 1)) % rows.count
        case kVK_Home: focus = 0
        case kVK_End: focus = rows.count - 1
        default: super.sendEvent(event); return
        }
        redrawRows()
    }

    func pointerMoved() {
        if focus != nil { focus = nil; redrawRows() }
    }

    private func redrawRows() {
        for row in rows { row.needsDisplay = true }
    }
}

private final class TrayFace: NSView {
    override var isFlipped: Bool { true }

    override func draw(_ dirtyRect: NSRect) {
        guard let panel = window as? TrayPanel else { return }
        let radius = TrayPanel.corner
        fill(panel.surface, bounds, radius)
        let font = NSFont.systemFont(ofSize: 12, weight: .semibold)
        let split = min(83, 18 + (panel.version as NSString).size(withAttributes: [.font: font]).width.rounded(.up))
        label(panel.version, panel.accent, 12, NSRect(x: 12, y: 2, width: split - 16, height: 27), emphasis: true)
        label(panel.installed, panel.muted, 11.5, NSRect(x: split, y: 2, width: bounds.width - 12 - split, height: 27), trailing: true)
        panel.line.setStroke()
        NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: radius, yRadius: radius).stroke()
        for y: CGFloat in [31, 93] {
            NSBezierPath.strokeLine(from: NSPoint(x: 12, y: y), to: NSPoint(x: bounds.width - 12, y: y))
        }
    }
}

private final class TrayRow: NSButton {
    var hover = false { didSet { needsDisplay = true } }
    private var area: NSTrackingArea?
    override var isFlipped: Bool { true }

    override func updateTrackingAreas() {
        if let area { removeTrackingArea(area) }
        let tracking = NSTrackingArea(rect: .zero, options: [.activeInKeyWindow, .mouseEnteredAndExited, .mouseMoved, .inVisibleRect],
                                      owner: self, userInfo: nil)
        addTrackingArea(tracking)
        area = tracking
        super.updateTrackingAreas()
    }
    override func mouseEntered(with event: NSEvent) { hover = true }
    override func mouseExited(with event: NSEvent) { hover = false }
    override func mouseMoved(with event: NSEvent) { (window as? TrayPanel)?.pointerMoved() }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }

    override func draw(_ dirtyRect: NSRect) {
        guard let panel = window as? TrayPanel, let item = TrayAction(rawValue: tag) else { return }
        let focus = panel.focus == tag
        let active = panel.focus == nil ? hover : focus
        var ink = active ? panel.accent : panel.ink
        if active {
            if item == .quit { ink = color(panel.day ? 0xad381e : 0xff9aab) }
            fill(item == .quit ? color(panel.day ? 0xffe3d7 : 0x482831) : panel.tint, bounds, 6)
        }
        if focus {
            ink.setStroke()
            NSBezierPath(roundedRect: bounds.insetBy(dx: 1, dy: 1), xRadius: 6, yRadius: 6).stroke()
        }
        let toggle = item == .lightweight
        label(title, ink, 13, NSRect(x: 8, y: 0, width: bounds.width - (toggle ? 44 : 16), height: bounds.height))
        if toggle {
            let on = panel.lightweight
            let left = bounds.width - 32
            fill(on ? panel.accent : color(panel.day ? 0xa4a39c : 0x73746b), NSRect(x: left, y: 7, width: 24, height: 14), 7)
            fill(on && !panel.day ? panel.surface : .white, NSRect(x: left + (on ? 12 : 2), y: 9, width: 10, height: 10), 5)
        }
    }
}
