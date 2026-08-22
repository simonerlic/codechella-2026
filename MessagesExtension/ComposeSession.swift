import Combine
import ConvexMobile
import Foundation
import Messages
import Observation

@MainActor
@Observable
final class ComposeSession {
    let client: ConvexClientWithAuth<ConvexAuthSession>

    var authState: AuthState<ConvexAuthSession> = .loading
    var prompt = ""
    var place = ""
    var selectedTags: Set<VibeTag> = []
    var isSending = false
    var error: String?
    var presentationStyle: MSMessagesAppPresentationStyle = .compact

    private(set) var conversationKey = ""
    private(set) var localParticipantId = ""
    private(set) var remoteParticipantIds: [String] = []

    @ObservationIgnored
    private var bag = Set<AnyCancellable>()
    @ObservationIgnored
    private var didBootstrap = false

    var isAuthenticated: Bool {
        if case .authenticated = authState {
            return true
        }
        return false
    }

    var isAuthLoading: Bool {
        if case .loading = authState {
            return true
        }
        return false
    }

    var isExpanded: Bool {
        presentationStyle == .expanded
    }

    /// Prompt plus any selected vibe tags not already in the field.
    var composedPrompt: String {
        let base = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        let tags = VibeTag.allCases.filter { selectedTags.contains($0) }.map(\.rawValue)
        if base.isEmpty {
            return tags.joined(separator: ", ")
        }
        let missing = tags.filter { tag in
            !base.lowercased().contains(tag)
        }
        if missing.isEmpty {
            return base
        }
        return ([base] + missing).joined(separator: ", ")
    }

    init() {
        client = makePlottingConvexClient()
        client.authState
            .dropFirst()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in
                self?.authState = state
            }
            .store(in: &bag)
        client.subscribe(to: "auth:isAuthenticated", yielding: Bool.self)
            .replaceError(with: false)
            .sink { _ in }
            .store(in: &bag)
    }

    func start() {
        guard !didBootstrap else {
            return
        }
        didBootstrap = true
        Task {
            _ = await client.loginFromCache()
        }
    }

    func apply(conversation: MSConversation, presentationStyle: MSMessagesAppPresentationStyle) {
        conversationKey = PlotBubble.conversationKey(from: conversation)
        localParticipantId = conversation.localParticipantIdentifier.uuidString
        remoteParticipantIds = conversation.remoteParticipantIdentifiers.map(\.uuidString)
        self.presentationStyle = presentationStyle
    }

    func signIn() {
        error = nil
        Task {
            let result = await client.login()
            if case .failure = result {
                error = "sign in failed."
            }
        }
    }

    func toggle(tag: VibeTag) {
        if selectedTags.contains(tag) {
            selectedTags.remove(tag)
        } else {
            selectedTags.insert(tag)
        }
        error = nil
    }

    func createPlot() async -> String? {
        let body = composedPrompt
        guard !body.isEmpty else {
            error = "prompt required."
            return nil
        }
        guard !conversationKey.isEmpty, !localParticipantId.isEmpty else {
            error = "no conversation."
            return nil
        }
        guard isAuthenticated else {
            error = "sign in first."
            return nil
        }
        isSending = true
        error = nil
        defer { isSending = false }
        do {
            var args: [String: ConvexEncodable?] = [
                "prompt": body,
                "conversationKey": conversationKey,
                "localParticipantId": localParticipantId,
                "remoteParticipantIds": remoteParticipantIds.map { $0 as ConvexEncodable? },
            ]
            let trimmedPlace = place.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmedPlace.isEmpty {
                args["place"] = trimmedPlace
            }
            let plotId: String = try await client.mutation(
                "plots:createFromMessage",
                with: args
            )
            return plotId
        } catch {
            self.error = "could not plot."
            return nil
        }
    }
}
