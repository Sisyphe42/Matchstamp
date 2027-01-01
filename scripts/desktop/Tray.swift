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

@MainActor private func label(_ text: String, _ ink: NSColor, _ size: CGFloat, _ frame: NSRect, centered: Bool = false) {
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingTail
    style.alignment = centered ? .center : .left
    let font = NSFont.systemFont(ofSize: size, weight: centered ? .semibold : .regular)
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: ink, .paragraphStyle: style]
    var rect = frame
    rect.origin.y += max(0, (frame.height - (text as NSString).size(withAttributes: attrs).height) * 0.5)
    (text as NSString).draw(in: rect, withAttributes: attrs)
}

final class TrayPanel: NSPanel, WKScriptMessageHandler {
    private(set) var version = ""
    private var home: URL?
    let dayMark = NSImage(contentsOfFile: "lockup-en.png")
    let nightMark = NSImage(contentsOfFile: "lockup-en-inverse.png")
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
        ["tray", version, count, english ? "en" : "zh-CN", mode, lightweight ? "lightweight" : "normal"].joined(separator: " ")
    }

    convenience init(home: URL, version: String) {
        let rect = NSRect(x: 0, y: 0, width: 280, height: 222)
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
        face.layer?.cornerRadius = 16
        face.layer?.masksToBounds = true
        contentView = face
        let offsets: [CGFloat] = [81, 123, 174]
        for action in TrayAction.allCases {
            let row = TrayRow(frame: NSRect(x: 8, y: offsets[action.rawValue], width: 264, height: 40))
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
        fill(panel.surface, bounds, 16)
        if let mark = panel.day ? panel.dayMark : panel.nightMark {
            let target = NSRect(x: 19, y: 13, width: 119, height: 119 * mark.size.height / mark.size.width)
            mark.draw(in: target, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
        }
        let textWidth = (panel.version as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: 12, weight: .semibold)]).width
        let chip = NSRect(x: 0, y: 15, width: min(108, max(56, textWidth + 16)), height: 22)
        let frame = chip.offsetBy(dx: 261 - chip.width, dy: 0)
        fill(panel.tint, frame, 11)
        label(panel.version, panel.accent, 12, frame.insetBy(dx: 3, dy: 0), centered: true)
        label(panel.installed, panel.muted, 13, NSRect(x: 19, y: 42, width: 242, height: 23))
        panel.line.setStroke()
        NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 16, yRadius: 16).stroke()
        for y: CGFloat in [74, 168] {
            NSBezierPath.strokeLine(from: NSPoint(x: 19, y: y), to: NSPoint(x: 261, y: y))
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
            fill(item == .quit ? color(panel.day ? 0xffe3d7 : 0x482831) : panel.tint, bounds, 9)
        }
        ink.setStroke()
        if focus { NSBezierPath(roundedRect: bounds.insetBy(dx: 1, dy: 1), xRadius: 9, yRadius: 9).stroke() }
        label(title, ink, 14, NSRect(x: 42, y: 0, width: 171, height: 40))
        let path = NSBezierPath()
        path.lineWidth = 1.6
        path.lineCapStyle = .round
        path.lineJoinStyle = .round
        func line(_ x: CGFloat, _ y: CGFloat, _ u: CGFloat, _ v: CGFloat) {
            path.move(to: NSPoint(x: x, y: y))
            path.line(to: NSPoint(x: u, y: v))
        }
        switch item {
        case .open:
            path.appendRoundedRect(NSRect(x: 13, y: 13, width: 16, height: 14), xRadius: 2.5, yRadius: 2.5)
            line(13, 17.5, 29, 17.5)
            line(18, 18, 18, 27)
            line(239, 24, 247, 16)
            line(239, 16, 247, 16)
            line(247, 16, 247, 24)
        case .lightweight:
            path.move(to: NSPoint(x: 16, y: 25))
            path.curve(to: NSPoint(x: 29, y: 12), controlPoint1: NSPoint(x: 12, y: 15), controlPoint2: NSPoint(x: 22, y: 11))
            path.curve(to: NSPoint(x: 16, y: 25), controlPoint1: NSPoint(x: 30, y: 19), controlPoint2: NSPoint(x: 26, y: 29))
            line(13, 28, 24, 17)
            let on = panel.lightweight
            fill(on ? panel.accent : color(panel.day ? 0xc0bfb8 : 0x62645b), NSRect(x: 219, y: 11, width: 33, height: 18), 9)
            fill(on && !panel.day ? panel.surface : .white, NSRect(x: on ? 236 : 221, y: 13, width: 14, height: 14), 7)
        case .quit:
            path.appendArc(withCenter: NSPoint(x: 21, y: 20), radius: 7.5, startAngle: -52, endAngle: 232)
            line(21, 11, 21, 19)
        }
        path.stroke()
    }
}
