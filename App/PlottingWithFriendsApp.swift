import SwiftUI

@main
struct PlottingWithFriendsApp: App {
    @State private var session = SessionController()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(session)
                .onOpenURL { url in
                    session.handlePlotURL(url)
                }
        }
    }
}
