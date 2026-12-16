import SwiftUI
import UIKit
import WebKit
import Capacitor
import LocalAuthentication
import Speech
import AVFoundation

private final class WeakNHCMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var delegate: WKScriptMessageHandler?

    init(_ delegate: WKScriptMessageHandler) {
        self.delegate = delegate
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}

public final class DoctorBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private var speechEngine: AVAudioEngine?
    private var speechRequest: SFSpeechAudioBufferRecognitionRequest?
    private var speechTask: SFSpeechRecognitionTask?
    private weak var activeSpeechAlert: UIAlertController?
    private var pendingSpeechTargetId: String = ""
    private var latestTranscript: String = ""
    private var speechInterruptionObserver: NSObjectProtocol?
    private var activePrintWebView: WKWebView?
    private var pendingPrintJobName: String = "Noble_Clinic_Document"

    override open func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let config = super.webViewConfiguration(for: instanceConfiguration)
        let bioSupported = canEvaluateBiometrics()

        let shimJs = """
        (function() {
          var post = function(payload) {
            try {
              if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.NHCNativeBridge) {
                window.webkit.messageHandlers.NHCNativeBridge.postMessage(payload);
              }
            } catch (e) {}
          };
          var bridgeObj = {
            printHtml: function(html, jobName) { post({ action: 'printHtml', html: String(html || ''), jobName: String(jobName || 'Noble_Clinic_Document') }); },
            shareText: function(title, text) { post({ action: 'shareText', title: String(title || 'Noble Homoeopathy Clinic'), text: String(text || '') }); },
            openExternalUrl: function(url) { post({ action: 'openExternalUrl', url: String(url || '') }); },
            startVoiceDictation: function(targetId) { post({ action: 'startVoiceDictation', targetId: String(targetId || '') }); },
            canUseBiometric: function() { return \(bioSupported ? "true" : "false"); },
            authenticateBiometric: function(title, subtitle) { post({ action: 'authenticateBiometric', title: String(title || 'Unlock Noble Clinical OS'), subtitle: String(subtitle || 'Verify Face ID or Passcode') }); },
            haptic: function(style) { post({ action: 'haptic', style: String(style || 'light') }); }
          };
          window.NHCNativeBridge = bridgeObj;
          if (!window.NHCAndroidBridge) { window.NHCAndroidBridge = bridgeObj; }
        })();
        """

        config.userContentController.add(WeakNHCMessageHandler(self), name: "NHCNativeBridge")
        config.userContentController.addUserScript(WKUserScript(source: shimJs, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        return config
    }

    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.isOpaque = false
        let auroraBg = UIColor(red: 244.0 / 255.0, green: 248.0 / 255.0, blue: 252.0 / 255.0, alpha: 1.0)
        webView?.backgroundColor = auroraBg
        webView?.scrollView.backgroundColor = auroraBg
        webView?.scrollView.bounces = false
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }

    deinit {
        stopSpeechRecognition(deliverResult: false)
    }

    public func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "NHCNativeBridge", let body = message.body as? [String: Any] else { return }
        let action = body["action"] as? String ?? ""

        switch action {
        case "printHtml":
            let html = body["html"] as? String ?? ""
            let jobName = body["jobName"] as? String ?? "Noble_Clinic_Document"
            DispatchQueue.main.async { [weak self] in
                self?.presentPrintSheet(html: html, jobName: jobName)
            }
        case "shareText":
            let title = body["title"] as? String ?? "Noble Homoeopathy Clinic"
            let text = body["text"] as? String ?? ""
            DispatchQueue.main.async { [weak self] in
                self?.presentShareSheet(title: title, text: text)
            }
        case "openExternalUrl":
            let raw = body["url"] as? String ?? ""
            DispatchQueue.main.async {
                guard let url = URL(string: raw), UIApplication.shared.canOpenURL(url) || raw.hasPrefix("https://") || raw.hasPrefix("http://") || raw.hasPrefix("tel:") || raw.hasPrefix("mailto:") else {
                    return
                }
                UIApplication.shared.open(url, options: [:], completionHandler: nil)
            }
        case "startVoiceDictation":
            let targetId = body["targetId"] as? String ?? ""
            DispatchQueue.main.async { [weak self] in
                self?.beginVoiceDictation(targetId: targetId)
            }
        case "authenticateBiometric":
            let title = body["title"] as? String ?? "Unlock Noble Clinical OS"
            let subtitle = body["subtitle"] as? String ?? "Verify Face ID or Passcode"
            authenticateWithBiometrics(title: title, subtitle: subtitle)
        case "haptic":
            let style = body["style"] as? String ?? "light"
            DispatchQueue.main.async { [weak self] in
                self?.triggerHaptic(style: style)
            }
        default:
            break
        }
    }

    private func canEvaluateBiometrics() -> Bool {
        let context = LAContext()
        var error: NSError?
        return context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error)
    }

    private func authenticateWithBiometrics(title: String, subtitle: String) {
        let context = LAContext()
        var authError: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &authError) else {
            dispatchJsCallback(fnName: "window.__nhcOnBiometricResult", arg1: "false", arg2: authError?.localizedDescription ?? "Biometric lock unavailable on this device.")
            return
        }
        let reason = subtitle.isEmpty ? title : subtitle
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { [weak self] success, evalError in
            let msg = success ? "Unlocked" : (evalError?.localizedDescription ?? "Authentication cancelled.")
            self?.dispatchJsCallback(fnName: "window.__nhcOnBiometricResult", arg1: success ? "true" : "false", arg2: msg)
        }
    }

    private func triggerHaptic(style: String) {
        switch style.lowercased() {
        case "success":
            let gen = UINotificationFeedbackGenerator()
            gen.prepare()
            gen.notificationOccurred(.success)
        case "warning":
            let gen = UINotificationFeedbackGenerator()
            gen.prepare()
            gen.notificationOccurred(.warning)
        case "error":
            let gen = UINotificationFeedbackGenerator()
            gen.prepare()
            gen.notificationOccurred(.error)
        case "heavy":
            let gen = UIImpactFeedbackGenerator(style: .heavy)
            gen.prepare()
            gen.impactOccurred()
        case "medium":
            let gen = UIImpactFeedbackGenerator(style: .medium)
            gen.prepare()
            gen.impactOccurred()
        default:
            let gen = UIImpactFeedbackGenerator(style: .light)
            gen.prepare()
            gen.impactOccurred()
        }
    }

    private func presentPrintSheet(html: String, jobName: String) {
        guard !html.isEmpty else { return }
        pendingPrintJobName = jobName.isEmpty ? "Noble_Clinic_Document" : jobName

        let config = WKWebViewConfiguration()
        let printView = WKWebView(frame: CGRect(x: 0, y: 0, width: 595, height: 842), configuration: config)
        printView.navigationDelegate = self
        activePrintWebView = printView
        printView.loadHTMLString(html, baseURL: nil)
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === activePrintWebView else { return }
        let printInfo = UIPrintInfo(dictionary: nil)
        printInfo.outputType = .general
        printInfo.jobName = pendingPrintJobName

        let formatter = webView.viewPrintFormatter()
        formatter.perPageContentInsets = UIEdgeInsets(top: 24, left: 24, bottom: 24, right: 24)

        let controller = UIPrintInteractionController.shared
        controller.printInfo = printInfo
        controller.printFormatter = formatter
        controller.present(animated: true) { [weak self] _, _, _ in
            self?.activePrintWebView = nil
        }
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if webView === activePrintWebView {
            activePrintWebView = nil
        }
    }

    private func presentShareSheet(title: String, text: String) {
        guard !text.isEmpty else { return }
        let activity = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        if !title.isEmpty {
            activity.setValue(title, forKey: "subject")
        }
        if let pop = activity.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            pop.permittedArrowDirections = []
        }
        present(activity, animated: true, completionHandler: nil)
    }

    private func beginVoiceDictation(targetId: String) {
        SFSpeechRecognizer.requestAuthorization { [weak self] speechStatus in
            guard speechStatus == .authorized else {
                self?.dispatchJsCallback(fnName: "window.__nhcOnVoiceResult", arg1: targetId, arg2: "__UNAVAILABLE__")
                return
            }
            AVAudioSession.sharedInstance().requestRecordPermission { [weak self] micGranted in
                guard micGranted else {
                    self?.dispatchJsCallback(fnName: "window.__nhcOnVoiceResult", arg1: targetId, arg2: "__UNAVAILABLE__")
                    return
                }
                DispatchQueue.main.async {
                    self?.startAudioCapture(targetId: targetId)
                }
            }
        }
    }

    private func startAudioCapture(targetId: String) {
        stopSpeechRecognition(deliverResult: false)

        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-IN")) ?? SFSpeechRecognizer(), recognizer.isAvailable else {
            dispatchJsCallback(fnName: "window.__nhcOnVoiceResult", arg1: targetId, arg2: "__UNAVAILABLE__")
            return
        }

        let engine = AVAudioEngine()
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            dispatchJsCallback(fnName: "window.__nhcOnVoiceResult", arg1: targetId, arg2: "__UNAVAILABLE__")
            return
        }

        pendingSpeechTargetId = targetId
        latestTranscript = ""
        speechEngine = engine
        speechRequest = request

        let inputNode = engine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            request.append(buffer)
        }

        engine.prepare()
        do {
            try engine.start()
        } catch {
            stopSpeechRecognition(deliverResult: false)
            dispatchJsCallback(fnName: "window.__nhcOnVoiceResult", arg1: targetId, arg2: "")
            return
        }

        let alert = UIAlertController(title: "Clinical Voice Dictation", message: "Listening… Speak diagnosis or Rx notes.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in
            self?.stopSpeechRecognition(deliverResult: false)
        })
        alert.addAction(UIAlertAction(title: "Insert Text", style: .default) { [weak self] _ in
            self?.stopSpeechRecognition(deliverResult: true)
        })
        activeSpeechAlert = alert
        present(alert, animated: true, completionHandler: nil)

        speechInterruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            self.activeSpeechAlert?.dismiss(animated: true, completion: nil)
            self.stopSpeechRecognition(deliverResult: !self.latestTranscript.isEmpty)
        }

        speechTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            guard let self = self else { return }
            if let result = result {
                self.latestTranscript = result.bestTranscription.formattedString
                DispatchQueue.main.async {
                    self.activeSpeechAlert?.message = self.latestTranscript.isEmpty ? "Listening…" : self.latestTranscript
                }
                if result.isFinal {
                    DispatchQueue.main.async {
                        self.activeSpeechAlert?.dismiss(animated: true, completion: nil)
                        self.stopSpeechRecognition(deliverResult: true)
                    }
                }
            } else if error != nil {
                DispatchQueue.main.async {
                    self.activeSpeechAlert?.dismiss(animated: true, completion: nil)
                    self.stopSpeechRecognition(deliverResult: !self.latestTranscript.isEmpty)
                }
            }
        }
    }

    private func stopSpeechRecognition(deliverResult: Bool) {
        let targetId = pendingSpeechTargetId
        let transcript = latestTranscript
        pendingSpeechTargetId = ""
        latestTranscript = ""

        if let engine = speechEngine {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
            speechEngine = nil
        }
        speechRequest?.endAudio()
        speechRequest = nil
        speechTask?.cancel()
        speechTask = nil
        activeSpeechAlert = nil
        if let observer = speechInterruptionObserver {
            NotificationCenter.default.removeObserver(observer)
            speechInterruptionObserver = nil
        }

        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)

        if deliverResult, !targetId.isEmpty, !transcript.isEmpty {
            dispatchJsCallback(fnName: "window.__nhcOnVoiceResult", arg1: targetId, arg2: transcript)
        }
    }

    private func jsQuote(_ value: String) -> String {
        guard let data = try? JSONEncoder().encode(value), let encoded = String(data: data, encoding: .utf8) else {
            return "\"\""
        }
        return encoded
    }

    private func dispatchJsCallback(fnName: String, arg1: String, arg2: String) {
        let js = "if (typeof \(fnName) === 'function') { \(fnName)(\(jsQuote(arg1)), \(jsQuote(arg2))); }"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        DoctorBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
