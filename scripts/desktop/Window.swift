import AppKit
import WebKit

@MainActor final class Desktop: NSObject, NSWindowDelegate, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let home: URL
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    let tray: TrayPanel
    let store = ProcessInfo.processInfo.environment["MATCHSTAMP_DESKTOP_DIR"] == nil ? WKWebsiteDataStore(forIdentifier: UUID(uuidString: "1025FA70-DFD9-4FF0-8F58-21B53AE02B98")!) : WKWebsiteDataStore.nonPersistent()
    var view: WKWebView?
    var busy = false

    init(_ url: URL, version: String) {
        home = url
        tray = TrayPanel(home: url, version: version)
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "Matchstamp"
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 560, height: 440)
        if let area = (NSScreen.main ?? window.screen)?.visibleFrame {
            let width = max(min(area.width - 32, 1360), (area.width * 0.92).rounded())
            let height = max(min(area.height - 32, 920), (area.height * 0.92).rounded())
            let frame = NSRect(x: area.midX - width / 2, y: area.midY - height / 2, width: width, height: height)
            window.setFrame(frame, display: false)
        }
        let icon = NSImage(contentsOfFile: "icon.png")
        NSApp.applicationIconImage = icon
        icon?.size = NSSize(width: 18, height: 18)
        item.button?.image = icon
        item.button?.target = self
        item.button?.action = #selector(showTray)
        item.button?.sendAction(on: [.leftMouseUp, .rightMouseUp])
        tray.button = item.button
        tray.select = { [weak self] action in
            switch action {
            case .open: self?.openWindow()
            case .lightweight: self?.toggle()
            case .quit: self?.quit()
            }
        }
        let main = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "退出 Matchstamp", action: #selector(quit), keyEquivalent: "q").target = self
        main.addItem(withTitle: "Matchstamp", action: nil, keyEquivalent: "").submenu = appMenu
        let edit = NSMenu(title: "编辑")
        for (name, action, key) in [("撤销","undo:","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle: name, action: Selector(action), keyEquivalent: key)
        }
        main.addItem(withTitle: "编辑", action: nil, keyEquivalent: "").submenu = edit
        NSApp.mainMenu = main
        openWindow()
        DispatchQueue.global().async {
            while let command = readLine(), command != "quit" {
                DispatchQueue.main.async {
                    if command == "cleanup-warning" { self.alert("旧程序暂时无法清理，退出后请检查更新目录。") }
                    if command == "tray" {
                        self.tray.popup()
                        print(self.tray.status)
                        fflush(stdout)
                    }
                    if command == "light" { self.releaseView(false) }
                    if command == "open" { self.openWindow() }
                    if command == "exit" { self.quit() }
                }
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        window.orderOut(nil)
        return false
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openWindow()
        return true
    }

    @objc func openWindow() {
        if busy { return }
        tray.orderOut(nil)
        if view == nil {
            let config = WKWebViewConfiguration()
            config.websiteDataStore = store
            config.userContentController.add(tray, name: "matchstampTray")
            let web = WKWebView(frame: .zero, configuration: config)
            web.navigationDelegate = self
            web.uiDelegate = self
            window.contentView = web
            view = web
            tray.source = web
            tray.refresh(false)
            web.load(URLRequest(url: home))
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc func showTray() {
        if tray.isVisible { tray.orderOut(nil) } else { tray.popup() }
    }

    func toggle() {
        if view == nil { openWindow() } else { releaseView(false) }
    }

    @objc func quit() { releaseView(true) }

    func releaseView(_ exit: Bool) {
        guard !busy else { return }
        tray.orderOut(nil)
        guard let web = view else {
            if exit { NSApp.terminate(nil) }
            return
        }
        busy = true
        web.evaluateJavaScript("window.matchstampCanClose?.() ?? true") { result, error in
            self.busy = false
            if error != nil || result as? Bool != true {
                self.window.makeKeyAndOrderFront(nil)
                if !exit {
                    self.alert("无法确认档案已保存，请检查保存状态后重试。")
                    return
                }
                let dialog = NSAlert()
                dialog.messageText = "无法确认档案已保存。仍要退出吗？"
                dialog.addButton(withTitle: "取消")
                dialog.addButton(withTitle: "退出")
                if dialog.runModal() != .alertSecondButtonReturn { return }
            }
            if exit { NSApp.terminate(nil); return }
            self.window.orderOut(nil)
            web.configuration.userContentController.removeScriptMessageHandler(forName: "matchstampTray")
            self.tray.source = nil
            self.window.contentView = nil
            self.view = nil
            self.tray.refresh(true)
            self.busy = true
            self.store.removeData(ofTypes: [WKWebsiteDataTypeMemoryCache, WKWebsiteDataTypeDiskCache], modifiedSince: .distantPast) {
                self.busy = false
                print("light")
                fflush(stdout)
            }
        }
    }

    func alert(_ message: String) {
        let dialog = NSAlert()
        dialog.messageText = "Matchstamp"
        dialog.informativeText = message
        dialog.runModal()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        print("ready")
        fflush(stdout)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { alert("无法连接 Matchstamp 本机服务。") }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.shouldPerformDownload && url.scheme == "blob" { decisionHandler(.download); return }
        if action.targetFrame?.isMainFrame == false ||
           (url.scheme == home.scheme && url.host == home.host && url.port == home.port) {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated && url.scheme == "https" { NSWorkspace.shared.open(url) }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { choice in
            completionHandler(choice == .OK ? panel.url : nil)
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.beginSheetModal(for: window) { choice in
            completionHandler(choice == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let dialog = NSAlert()
        dialog.messageText = message
        dialog.addButton(withTitle: "确定")
        dialog.addButton(withTitle: "取消")
        completionHandler(dialog.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        alert(message)
        completionHandler()
    }
}

@main
struct MatchstampWindow {
    @MainActor static func main() {
        let application = NSApplication.shared
        application.setActivationPolicy(.regular)
        guard let line = readLine() else { exit(1) }
        if line.hasPrefix("error ") {
            let dialog = NSAlert()
            dialog.messageText = "Matchstamp"
            dialog.informativeText = String(line.dropFirst(6))
            dialog.runModal()
            exit(1)
        }
        guard let address = URL(string: line), readLine() != nil, let version = readLine() else { exit(1) }
        let desktop = Desktop(address, version: version)
        application.delegate = desktop
        withExtendedLifetime(desktop) { application.run() }
    }
}
