import UIKit
import Capacitor
import GoogleSignIn

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = PlayitaViewController()
        window?.makeKeyAndVisible()
        for context in connectionOptions.urlContexts { _ = GIDSignIn.sharedInstance.handle(context.url) }
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }
    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        for context in contexts where GIDSignIn.sharedInstance.handle(context.url) { return }
        SceneDelegateProxy.shared.scene(scene, openURLContexts: contexts)
    }
    func scene(_ scene: UIScene, continue activity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: activity)
    }
}
