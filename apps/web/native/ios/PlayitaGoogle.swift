import Capacitor
import GoogleSignIn

@objc(PlayitaGooglePlugin)
public class PlayitaGooglePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PlayitaGooglePlugin"
    public let jsName = "PlayitaGoogle"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "options", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)
    ]
    private var pending = false

    @objc func signOut(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let subject = call.getString("subject"), GIDSignIn.sharedInstance.currentUser?.userID == subject {
                GIDSignIn.sharedInstance.signOut()
            }
            call.resolve()
        }
    }

    @objc func options(_ call: CAPPluginCall) {
        let client = Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String ?? ""
        call.resolve(["available": client.hasSuffix(".apps.googleusercontent.com")])
    }

    @objc func signIn(_ call: CAPPluginCall) {
        guard let client = Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String,
              client.hasSuffix(".apps.googleusercontent.com"),
              let serverClient = call.getString("clientId"), !serverClient.isEmpty,
              let nonce = call.getString("nonce"), !nonce.isEmpty else {
            call.reject("GOOGLE_NOT_CONFIGURED"); return
        }
        DispatchQueue.main.async {
            guard !self.pending, let controller = self.bridge?.viewController else {
                call.reject("GOOGLE_BUSY"); return
            }
            self.pending = true
            GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: client, serverClientID: serverClient)
            GIDSignIn.sharedInstance.signIn(withPresenting: controller, hint: nil, additionalScopes: nil, nonce: nonce) { result, error in
                self.pending = false
                guard error == nil, let credential = result?.user.idToken?.tokenString else {
                    call.reject("GOOGLE_SIGN_IN_FAILED"); return
                }
                call.resolve(["credential": credential])
            }
        }
    }
}

class PlayitaViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PlayitaGooglePlugin())
        bridge?.registerPluginInstance(PlayitaApplePlugin())
    }
}
