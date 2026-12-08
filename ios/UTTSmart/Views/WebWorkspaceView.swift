import SwiftUI
import UIKit
import WebKit

final class UTTWebViewBridge: ObservableObject {
    weak var webView: WKWebView?

    func goBack() {
        webView?.goBack()
    }

    func goForward() {
        webView?.goForward()
    }

    func reload() {
        webView?.reload()
    }

    func loadPath(_ path: String, baseURL: String) {
        let trimmedBase = baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
        let cleanPath = path.hasPrefix("/") ? path : "/\(path)"
        guard let url = URL(string: "\(trimmedBase)\(cleanPath)") else { return }
        webView?.load(URLRequest(url: url))
    }
}

struct WebWorkspaceView: View {
    @EnvironmentObject var auth: AuthManager
    var initialPath: String = "/dashboard"

    @StateObject private var bridge = UTTWebViewBridge()
    @State private var isLoading: Bool = true
    @State private var pageTitle: String = "UTT-Smart"
    @State private var showQRScanner: Bool = false
    @State private var showQuickMenu: Bool = false
    @State private var torchOn: Bool = false
    @State private var isScanning: Bool = true
    @State private var qrErrorMessage: String?
    @State private var manualQrToken: String = ""

    private let quickRoutes: [(icon: String, label: String, path: String)] = [
        ("rectangle.3.group", "Bảng Kanban", "/dashboard"),
        ("calendar", "Lịch biểu", "/dashboard/calendar"),
        ("map", "Lộ trình", "/dashboard/roadmap"),
        ("building.2", "Phòng họp", "/dashboard/rooms"),
        ("qrcode", "Cổng QR Hub", "/hub"),
        ("gearshape.2", "Thiết bị Lab", "/machines"),
        ("chart.line.uptrend.xyaxis", "PVCD", "/dashboard/pvc"),
        ("chart.bar", "Thống kê", "/dashboard/analytics"),
        ("person.3", "Thành viên", "/dashboard/team"),
        ("book", "Tài liệu Wiki", "/dashboard/wiki"),
        ("trash", "Thùng rác", "/dashboard/trash")
    ]

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            AppTheme.background.ignoresSafeArea()

            UTTWebViewRepresentable(
                serverURL: auth.serverURL,
                jwtToken: auth.token,
                initialPath: initialPath,
                bridge: bridge,
                isLoading: $isLoading,
                pageTitle: $pageTitle,
                onOpenQRScanner: {
                    isScanning = true
                    qrErrorMessage = nil
                    showQRScanner = true
                },
                onSignOutRequest: {
                    clearWebCookiesAndSignOut()
                }
            )
            .ignoresSafeArea(.container, edges: [.top, .bottom])

            if isLoading {
                VStack {
                    ProgressView()
                        .progressViewStyle(.linear)
                        .tint(AppTheme.primary)
                    Spacer()
                }
            }

            // Compact bottom-right Native Assist Capsule (above bottom navigation bar)
            HStack(spacing: 6) {
                Button {
                    isScanning = true
                    qrErrorMessage = nil
                    showQRScanner = true
                } label: {
                    Image(systemName: "qrcode.viewfinder")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundColor(.white)
                        .frame(width: 36, height: 36)
                        .background(AppTheme.primary)
                        .clipShape(Circle())
                }

                Button {
                    showQuickMenu = true
                } label: {
                    Image(systemName: "slider.horizontal.3")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundColor(AppTheme.textPrimary)
                        .frame(width: 36, height: 36)
                        .background(AppTheme.surfaceElevated.opacity(0.92))
                        .clipShape(Circle())
                }
            }
            .padding(6)
            .background(.ultraThinMaterial)
            .clipShape(Capsule())
            .overlay(
                Capsule()
                    .stroke(Color.white.opacity(0.14), lineWidth: 1)
            )
            .shadow(color: Color.black.opacity(0.45), radius: 10, x: 0, y: 4)
            .padding(.trailing, 14)
            .padding(.bottom, 74)
        }
        .sheet(isPresented: $showQRScanner) {
            nativeQRScannerSheet
        }
        .sheet(isPresented: $showQuickMenu) {
            nativeQuickMenuSheet
        }
    }

    private var nativeQRScannerSheet: some View {
        NavigationStack {
            ZStack {
                AppTheme.background.ignoresSafeArea()

                VStack(spacing: 16) {
                    ZStack {
                        CameraQRScannerView(
                            isTorchOn: torchOn,
                            isScanning: isScanning,
                            onCodeScanned: { scanned in
                                let token = Self.extractQrToken(from: scanned)
                                guard !token.isEmpty else { return }
                                isScanning = false
                                torchOn = false
                                showQRScanner = false
                                let encoded = token.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? token
                                bridge.loadPath("/scan/\(encoded)", baseURL: auth.serverURL)
                            },
                            onPermissionDenied: {
                                qrErrorMessage = "Chưa có quyền Camera. Hãy vào Cài đặt -> UTT-Smart để bật quyền Camera hoặc nhập mã thủ công bên dưới."
                            }
                        )
                        .frame(height: 360)
                        .clipShape(RoundedRectangle(cornerRadius: 18))

                        RoundedRectangle(cornerRadius: 16)
                            .stroke(AppTheme.primary, lineWidth: 2.5)
                            .frame(width: 210, height: 210)
                    }

                    if let qrErrorMessage {
                        Text(qrErrorMessage)
                            .font(.caption)
                            .foregroundColor(AppTheme.warning)
                            .multilineTextAlignment(.center)
                    }

                    HStack(spacing: 10) {
                        Button {
                            torchOn.toggle()
                        } label: {
                            Label(torchOn ? "Tắt đèn pin" : "Đèn pin", systemImage: torchOn ? "flashlight.on.fill" : "flashlight.off.fill")
                                .font(.subheadline.weight(.semibold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(AppTheme.surfaceElevated)
                                .foregroundColor(.white)
                                .cornerRadius(12)
                        }

                        Button {
                            isScanning = true
                            qrErrorMessage = nil
                        } label: {
                            Label("Quét lại", systemImage: "arrow.clockwise")
                                .font(.subheadline.weight(.semibold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(AppTheme.surfaceElevated)
                                .foregroundColor(AppTheme.info)
                                .cornerRadius(12)
                        }
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Hoặc nhập mã QR / đường dẫn thiết bị")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(AppTheme.textSecondary)

                        HStack(spacing: 8) {
                            TextField("Ví dụ: qr-a5-01", text: $manualQrToken)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(12)
                                .background(AppTheme.surfaceElevated)
                                .cornerRadius(10)

                            Button("Mở máy") {
                                let token = Self.extractQrToken(from: manualQrToken)
                                guard !token.isEmpty else { return }
                                showQRScanner = false
                                manualQrToken = ""
                                let encoded = token.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? token
                                bridge.loadPath("/scan/\(encoded)", baseURL: auth.serverURL)
                            }
                            .font(.subheadline.weight(.bold))
                            .padding(.horizontal, 16)
                            .frame(height: 44)
                            .background(AppTheme.primary)
                            .foregroundColor(.white)
                            .cornerRadius(10)
                        }
                    }

                    Spacer()
                }
                .padding(16)
            }
            .navigationTitle("Quét mã QR Thiết bị")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Đóng") {
                        torchOn = false
                        showQRScanner = false
                    }
                }
            }
        }
    }

    private var nativeQuickMenuSheet: some View {
        NavigationStack {
            List {
                Section("Điều hướng Web") {
                    HStack(spacing: 12) {
                        Button {
                            bridge.goBack()
                            showQuickMenu = false
                        } label: {
                            Label("Lùi", systemImage: "chevron.left")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)

                        Button {
                            bridge.goForward()
                            showQuickMenu = false
                        } label: {
                            Label("Tiến", systemImage: "chevron.right")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)

                        Button {
                            bridge.reload()
                            showQuickMenu = false
                        } label: {
                            Label("Tải lại", systemImage: "arrow.clockwise")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    .padding(.vertical, 4)
                }

                Section("Chuyển nhanh phân hệ") {
                    ForEach(quickRoutes, id: \.path) { route in
                        Button {
                            bridge.loadPath(route.path, baseURL: auth.serverURL)
                            showQuickMenu = false
                        } label: {
                            Label(route.label, systemImage: route.icon)
                                .foregroundColor(AppTheme.textPrimary)
                        }
                    }
                }

                Section("Tài khoản & Máy chủ") {
                    Text(auth.serverURL)
                        .font(.caption)
                        .foregroundColor(AppTheme.textSecondary)

                    Button(role: .destructive) {
                        showQuickMenu = false
                        clearWebCookiesAndSignOut()
                    } label: {
                        Label("Đăng xuất", systemImage: "rectangle.portrait.and.arrow.right")
                    }
                }
            }
            .navigationTitle(pageTitle.isEmpty ? "Menu UTT-Smart" : pageTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Xong") {
                        showQuickMenu = false
                    }
                }
            }
        }
    }

    private func clearWebCookiesAndSignOut() {
        let store = WKWebsiteDataStore.default().httpCookieStore
        store.getAllCookies { cookies in
            for cookie in cookies where cookie.name.contains("next-auth") {
                store.delete(cookie)
            }
            Task { @MainActor in
                auth.signOut()
            }
        }
    }

    static func extractQrToken(from raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        if let url = URL(string: trimmed),
           let scheme = url.scheme?.lowercased(),
           scheme == "http" || scheme == "https" {
            let comps = url.pathComponents.filter { $0 != "/" }
            if let last = comps.last, !last.isEmpty {
                return last
            }
        }
        let parts = trimmed.split(separator: "/").map(String.init)
        return parts.last ?? trimmed
    }
}

private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    weak var delegate: WKScriptMessageHandler?

    init(_ delegate: WKScriptMessageHandler) {
        self.delegate = delegate
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}

private struct UTTWebViewRepresentable: UIViewRepresentable {
    let serverURL: String
    let jwtToken: String?
    let initialPath: String
    let bridge: UTTWebViewBridge
    @Binding var isLoading: Bool
    @Binding var pageTitle: String
    let onOpenQRScanner: () -> Void
    let onSignOutRequest: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> WKWebView {
        let contentController = WKUserContentController()
        let bridgeScriptSource = """
        window.__UTT_NATIVE_IOS__ = true;
        window.uttOpenNativeQr = function() {
          if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.uttNative) {
            window.webkit.messageHandlers.uttNative.postMessage({ action: 'openQrScanner' });
          }
        };
        """
        let userScript = WKUserScript(
            source: bridgeScriptSource,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: false
        )
        contentController.addUserScript(userScript)
        contentController.add(WeakScriptHandler(context.coordinator), name: "uttNative")

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        config.websiteDataStore = .default()

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 15/255, green: 17/255, blue: 26/255, alpha: 1)
        webView.scrollView.backgroundColor = UIColor(red: 15/255, green: 17/255, blue: 26/255, alpha: 1)

        let refreshControl = UIRefreshControl()
        refreshControl.tintColor = UIColor(red: 249/255, green: 115/255, blue: 22/255, alpha: 1)
        refreshControl.addTarget(
            context.coordinator,
            action: #selector(Coordinator.handleRefresh(_:)),
            for: .valueChanged
        )
        webView.scrollView.refreshControl = refreshControl

        bridge.webView = webView
        context.coordinator.loadInitialWithSSO(into: webView)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        bridge.webView = uiView
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "uttNative")
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        private let parent: UTTWebViewRepresentable

        init(_ parent: UTTWebViewRepresentable) {
            self.parent = parent
        }

        func loadInitialWithSSO(into webView: WKWebView) {
            let trimmedBase = parent.serverURL.trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
            let cleanPath = parent.initialPath.hasPrefix("/") ? parent.initialPath : "/\(parent.initialPath)"
            guard let targetURL = URL(string: "\(trimmedBase)\(cleanPath)") else { return }

            guard let token = parent.jwtToken, !token.isEmpty, let host = targetURL.host else {
                webView.load(URLRequest(url: targetURL))
                return
            }

            let isSecure = targetURL.scheme?.lowercased() == "https"
            let cookieDomain = host.hasSuffix("i4t.pro.vn") ? ".i4t.pro.vn" : host
            let expiry = Date().addingTimeInterval(30 * 24 * 60 * 60)

            var cookiesToSet: [HTTPCookie] = []
            if let httpCookie = HTTPCookie(properties: [
                .domain: cookieDomain,
                .path: "/",
                .name: "next-auth.session-token",
                .value: token,
                .expires: expiry
            ]) {
                cookiesToSet.append(httpCookie)
            }
            if isSecure, let secureCookie = HTTPCookie(properties: [
                .domain: cookieDomain,
                .path: "/",
                .name: "__Secure-next-auth.session-token",
                .value: token,
                .secure: "TRUE",
                .expires: expiry
            ]) {
                cookiesToSet.append(secureCookie)
            }

            let store = webView.configuration.websiteDataStore.httpCookieStore
            let group = DispatchGroup()
            for cookie in cookiesToSet {
                group.enter()
                store.setCookie(cookie) {
                    group.leave()
                }
            }
            group.notify(queue: .main) {
                webView.load(URLRequest(url: targetURL))
            }
        }

        @objc func handleRefresh(_ sender: UIRefreshControl) {
            parent.bridge.reload()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                sender.endRefreshing()
            }
        }

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard message.name == "uttNative",
                  let dict = message.body as? [String: Any],
                  let action = dict["action"] as? String else {
                return
            }
            DispatchQueue.main.async {
                if action == "openQrScanner" {
                    self.parent.onOpenQRScanner()
                } else if action == "signOut" {
                    self.parent.onSignOutRequest()
                }
            }
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.parent.isLoading = true
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.parent.isLoading = false
                self.parent.pageTitle = webView.title ?? "UTT-Smart"
            }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            DispatchQueue.main.async {
                self.parent.isLoading = false
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == "tel" || scheme == "mailto" || scheme == "sms" {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if navigationAction.targetFrame == nil, let url = navigationAction.request.url {
                if url.host == webView.url?.host {
                    webView.load(navigationAction.request)
                } else {
                    UIApplication.shared.open(url)
                }
            }
            return nil
        }

        private func topViewController() -> UIViewController? {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            let keyWindow = scenes.flatMap { $0.windows }.first(where: { $0.isKeyWindow })
            var top = keyWindow?.rootViewController
            while let presented = top?.presentedViewController {
                top = presented
            }
            return top
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptAlertPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping () -> Void
        ) {
            let alert = UIAlertController(title: "UTT-Smart", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in
                completionHandler()
            })
            if let presenter = topViewController() {
                presenter.present(alert, animated: true)
            } else {
                completionHandler()
            }
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptConfirmPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping (Bool) -> Void
        ) {
            let alert = UIAlertController(title: "Xác nhận", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Hủy", style: .cancel) { _ in
                completionHandler(false)
            })
            alert.addAction(UIAlertAction(title: "Đồng ý", style: .default) { _ in
                completionHandler(true)
            })
            if let presenter = topViewController() {
                presenter.present(alert, animated: true)
            } else {
                completionHandler(false)
            }
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptTextInputPanelWithPrompt prompt: String,
            defaultText: String?,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping (String?) -> Void
        ) {
            let alert = UIAlertController(title: "UTT-Smart", message: prompt, preferredStyle: .alert)
            alert.addTextField { textField in
                textField.text = defaultText
            }
            alert.addAction(UIAlertAction(title: "Hủy", style: .cancel) { _ in
                completionHandler(nil)
            })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in
                completionHandler(alert.textFields?.first?.text)
            })
            if let presenter = topViewController() {
                presenter.present(alert, animated: true)
            } else {
                completionHandler(nil)
            }
        }
    }
}
