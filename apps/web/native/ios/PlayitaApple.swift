import AuthenticationServices
import Capacitor

@objc(PlayitaApplePlugin)
public class PlayitaApplePlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "PlayitaApplePlugin"
    public let jsName = "PlayitaApple"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)]
    private var pending: CAPPluginCall?
    private var controller: ASAuthorizationController?
    private var state: String?
    private var anchor: UIWindow?

    @objc func signIn(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), !nonce.isEmpty else { call.reject("APPLE_INVALID_REQUEST"); return }
        DispatchQueue.main.async {
            guard self.pending == nil, let window = self.bridge?.viewController?.view.window else { call.reject("APPLE_BUSY"); return }
            self.pending = call
            self.anchor = window
            self.state = UUID().uuidString
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.email]
            request.nonce = nonce
            request.state = self.state
            let controller = ASAuthorizationController(authorizationRequests: [request])
            self.controller = controller
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return anchor ?? ASPresentationAnchor()
    }
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        defer { pending = nil; self.controller = nil; state = nil; anchor = nil }
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              credential.state == state,
              let token = credential.identityToken,
              let identity = String(data: token, encoding: .utf8) else {
            pending?.reject("APPLE_SIGN_IN_FAILED"); return
        }
        let code = credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        pending?.resolve(["credential": identity, "authorizationCode": code])
    }
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        pending?.reject((error as? ASAuthorizationError)?.code == .canceled ? "APPLE_CANCELLED" : "APPLE_SIGN_IN_FAILED")
        pending = nil; self.controller = nil; state = nil; anchor = nil
    }
}
