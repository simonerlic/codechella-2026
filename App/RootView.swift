import SwiftUI

struct RootView: View {
    @Environment(SessionController.self) private var session

    var body: some View {
        switch session.phase {
        case .loading:
            GateView(isBusy: true, error: session.gateError, onSignIn: {})
        case .gate:
            GateView(
                isBusy: false,
                error: session.gateError,
                onSignIn: { session.signIn() }
            )
        case .setup:
            ImpSetupFlow(
                personaSeed: session.me?.impPersona ?? "",
                vibeSeed: session.me?.vibeTags ?? [],
                onComplete: { persona, tags in
                    try await session.completeSetup(persona: persona, vibeTags: tags)
                }
            )
        case .ready:
            RootTabsView(persona: session.me?.impPersona ?? "")
        }
    }
}
