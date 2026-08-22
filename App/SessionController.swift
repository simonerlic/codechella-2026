import Combine
import ConvexMobile
import Foundation
import Observation

@MainActor
@Observable
final class SessionController {
    enum Phase: Equatable {
        case loading
        case gate
        case setup
        case ready
    }

    let client: ConvexClientWithAuth<ConvexAuthSession>

    private(set) var authState: AuthState<ConvexAuthSession> = .loading
    private(set) var me: ProductUser?
    private(set) var gateError: String?
    /// From `plottingwithfriends://plot/{id}`. Detail is PWF-044.
    /// Bind is extension-primary; host URLs have no iMessage participant ids.
    private(set) var pendingPlotId: String?

    @ObservationIgnored
    private var bag = Set<AnyCancellable>()

    var phase: Phase {
        switch authState {
        case .loading:
            return .loading
        case .unauthenticated:
            return .gate
        case .authenticated:
            if let me {
                return me.setupComplete ? .ready : .setup
            }
            return gateError == nil ? .loading : .gate
        }
    }

    init() {
        client = makePlottingConvexClient()
        client.authState
            .dropFirst()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in
                guard let self else {
                    return
                }
                self.authState = state
                Task { await self.handleAuth(state) }
            }
            .store(in: &bag)
        client.subscribe(to: "auth:isAuthenticated", yielding: Bool.self)
            .replaceError(with: false)
            .sink { _ in }
            .store(in: &bag)
        Task {
            _ = await self.client.loginFromCache()
        }
    }

    func handlePlotURL(_ url: URL) {
        guard let plotId = PlotLink.plotId(from: url) else {
            return
        }
        pendingPlotId = plotId
        Task { await bindPendingPlotIfPossible() }
    }

    func consumePendingPlotId() -> String? {
        let id = pendingPlotId
        pendingPlotId = nil
        return id
    }

    func signIn() {
        gateError = nil
        Task {
            switch authState {
            case .authenticated:
                await refreshMe()
            case .unauthenticated, .loading:
                let result = await client.login()
                if case .failure = result {
                    gateError = "sign in failed."
                }
            }
        }
    }

    func completeSetup(persona: String, vibeTags: [String]) async throws {
        let user = try await UsersAPI.completeSetup(
            client: client,
            persona: persona,
            vibeTags: vibeTags
        )
        me = user
    }

    func updateImp(
        persona: String? = nil,
        vibeTags: [String]? = nil,
        standingBusy: [StandingBlock]? = nil,
        displayName: String? = nil
    ) async throws {
        let user = try await UsersAPI.updateImp(
            client: client,
            persona: persona,
            vibeTags: vibeTags,
            standingBusy: standingBusy,
            displayName: displayName
        )
        AppleDisplayNameCache.stored = user.displayName
        me = user
    }

    func uploadAvatar(jpeg: Data) async throws {
        me = try await UsersAPI.uploadAvatar(client: client, jpeg: jpeg)
    }

    private func handleAuth(_ state: AuthState<ConvexAuthSession>) async {
        switch state {
        case .authenticated:
            await refreshMe()
            await bindPendingPlotIfPossible()
        case .unauthenticated:
            me = nil
        case .loading:
            break
        }
    }

    /// Host cannot bind without conversationKey + imessageParticipantId.
    /// `plottingwithfriends://plot/{id}` does not include those; skip bind.
    private func bindPendingPlotIfPossible(
        conversationKey: String? = nil,
        imessageParticipantId: String? = nil
    ) async {
        guard case .authenticated = authState else {
            return
        }
        guard let plotId = pendingPlotId else {
            return
        }
        guard let conversationKey, !conversationKey.isEmpty,
              let imessageParticipantId, !imessageParticipantId.isEmpty
        else {
            return
        }
        await PlotParticipants.bindMeIgnoringExpected(
            client: client,
            plotId: plotId,
            conversationKey: conversationKey,
            imessageParticipantId: imessageParticipantId
        )
    }

    private func refreshMe() async {
        do {
            me = try await UsersAPI.getMe(client: client)
            gateError = nil
        } catch {
            me = nil
            gateError = "could not load you."
        }
    }
}
