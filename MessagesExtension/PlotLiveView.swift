import Combine
import ConvexMobile
import SwiftUI

/// Transcript and expanded bubble: StatusSlab bound to `plots.get`.
/// Unsigned-in or query failure stays a static plotting slab (no crash).
struct PlotLiveView: View {
    @Bindable var live: PlotLiveSession
    var iconSafe: Bool
    var showsDrawer: Bool
    var onOpenInApp: () -> Void
    var onExpand: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            StatusSlab(
                kind: live.kind,
                statusWord: live.statusWord,
                payload: live.payload,
                payloadStyle: live.payloadStyle,
                meta: showsDrawer ? nil : live.meta,
                iconSafe: iconSafe
            )
            .frame(maxWidth: .infinity, maxHeight: showsDrawer ? nil : .infinity, alignment: .topLeading)
            if showsDrawer {
                drawerBody
                Spacer(minLength: 0)
                BlockButton("OPEN IN APP", fill: .lime, action: onOpenInApp)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(showsDrawer ? Signal.ink : live.kind.fill.color)
        .clipShape(Rectangle())
        .contentShape(Rectangle())
        .ignoresSafeArea(.all, edges: showsDrawer ? [] : .all)
        .preferredColorScheme(showsDrawer ? .dark : (live.kind == .locked ? .light : .dark))
        .modifier(PlotLiveAccess(label: live.accessibilityLabel, showsDrawer: showsDrawer, onExpand: onExpand))
        .simultaneousGesture(
            TapGesture().onEnded {
                if !showsDrawer {
                    onExpand()
                }
            }
        )
    }

    @ViewBuilder
    private var drawerBody: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let counts = live.countsLine {
                Text(counts)
                    .signalStyle(.meta)
                    .foregroundStyle(Signal.paper)
            }
            if live.payloadIsTime, let prompt = live.planPrompt {
                Text(prompt)
                    .signalStyle(.body)
                    .foregroundStyle(Signal.paper)
            }
            if let line = live.drawerLine {
                Text(line)
                    .signalStyle(.body)
                    .foregroundStyle(Signal.paper)
            }
        }
        .padding(Signal.Space.pad)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct PlotLiveAccess: ViewModifier {
    var label: String
    var showsDrawer: Bool
    var onExpand: () -> Void

    @ViewBuilder
    func body(content: Content) -> some View {
        if showsDrawer {
            content
        } else {
            content
                .accessibilityElement(children: .combine)
                .accessibilityLabel(label)
                .accessibilityAddTraits(.isButton)
                .accessibilityAction { onExpand() }
        }
    }
}

@MainActor
@Observable
final class PlotLiveSession {
    private(set) var plotId: String?
    private(set) var document: PlotLiveDocument?
    private(set) var seedPrompt: String?

    var onAppearanceChange: (() -> Void)?

    @ObservationIgnored
    private let client: ConvexClientWithAuth<ConvexAuthSession>
    @ObservationIgnored
    private var authState: AuthState<ConvexAuthSession> = .loading
    @ObservationIgnored
    private var bag = Set<AnyCancellable>()
    @ObservationIgnored
    private var authBag = Set<AnyCancellable>()

    var kind: StatusSlab.Kind {
        switch document?.status {
        case "locked": .locked
        case "cancelled": .cancelled
        default: .plotting
        }
    }

    var statusWord: String {
        kind.defaultStatusWord
    }

    var payload: String? {
        if let slot = planSlot {
            return PlotLiveTime.hourToken(slot.start)
        }
        return planPrompt
    }

    var payloadStyle: Signal.TextStyle {
        payloadIsTime ? .displayL : .title
    }

    var payloadIsTime: Bool {
        planSlot != nil
    }

    var planPrompt: String? {
        let text = document?.displayTitle ?? seedPrompt ?? ""
        return text.isEmpty ? nil : text
    }

    var meta: String? {
        let counts = document?.countsLine
        if let slot = planSlot {
            let day = PlotLiveTime.dayToken(slot.start)
            if let counts {
                return "\(day) · \(counts)"
            }
            return day
        }
        return counts
    }

    var countsLine: String? {
        document?.countsLine
    }

    var drawerLine: String? {
        guard let document else {
            return nil
        }
        if document.status == "cancelled" {
            return "this plot is cancelled."
        }
        if document.status == "locked" {
            return nil
        }
        return "your imp is talking."
    }

    private var planSlot: PlotLiveSlot? {
        guard let document else {
            return nil
        }
        if document.status == "locked" {
            return document.lockedSlot
        }
        if document.status == "cancelled" {
            return nil
        }
        return document.proposedSlot
    }

    var accessibilityLabel: String {
        [statusWord, payload, meta].compactMap { $0 }.joined(separator: ", ")
    }

    init(client: ConvexClientWithAuth<ConvexAuthSession>) {
        self.client = client
        client.authState
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in
                guard let self else {
                    return
                }
                self.authState = state
                self.resubscribe()
            }
            .store(in: &authBag)
    }

    func seed(prompt: String?) {
        guard let prompt else {
            return
        }
        let trimmed = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            return
        }
        seedPrompt = trimmed
        onAppearanceChange?()
    }

    func attach(plotId: String, prompt: String? = nil) {
        if let prompt {
            let trimmed = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                seedPrompt = trimmed
            }
        }
        guard self.plotId != plotId else {
            onAppearanceChange?()
            return
        }
        self.plotId = plotId
        document = nil
        onAppearanceChange?()
        resubscribe()
    }

    func detach() {
        bag.removeAll()
        plotId = nil
        document = nil
        seedPrompt = nil
        onAppearanceChange?()
    }

    func retry() {
        resubscribe()
    }

    private var isAuthenticated: Bool {
        if case .authenticated = authState {
            return true
        }
        return false
    }

    private func resubscribe() {
        bag.removeAll()
        guard let plotId, isAuthenticated else {
            return
        }
        client
            .subscribe(
                to: "plots:get",
                with: ["plotId": plotId],
                yielding: PlotLiveDocument.self
            )
            .receive(on: DispatchQueue.main)
            .sink(
                receiveCompletion: { [weak self] completion in
                    guard let self else {
                        return
                    }
                    if case .failure = completion {
                        self.document = nil
                        self.onAppearanceChange?()
                    }
                },
                receiveValue: { [weak self] document in
                    guard let self else {
                        return
                    }
                    self.document = document
                    self.onAppearanceChange?()
                }
            )
            .store(in: &bag)
    }
}

struct PlotLiveDocument: Decodable, Sendable {
    let id: String
    let prompt: String
    let title: String?
    let status: String
    let lockedSlot: PlotLiveSlot?
    let proposedSlot: PlotLiveSlot?
    let counts: PlotLiveCounts

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case prompt
        case title
        case status
        case lockedSlot
        case proposedSlot
        case counts
    }

    var displayTitle: String {
        let promptText = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        if !promptText.isEmpty {
            return promptText
        }
        return (title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var countsLine: String? {
        let briefed = counts.briefed + counts.agreed
        let invited = counts.invited
        if briefed == 0, invited == 0 {
            return nil
        }
        return "\(briefed) BRIEFED · \(invited) INVITED"
    }
}

struct PlotLiveSlot: Decodable, Sendable {
    var start: Double
    var end: Double
}

struct PlotLiveCounts: Decodable, Sendable {
    var invited: Int
    var briefed: Int
    var agreed: Int
    var declined: Int
}

enum PlotLiveTime {
    static func hourToken(_ startMs: Double) -> String {
        let date = Date(timeIntervalSince1970: startMs / 1000)
        let hour = Calendar.current.component(.hour, from: date)
        let minute = Calendar.current.component(.minute, from: date)
        let suffix = hour >= 12 ? "P" : "A"
        var hour12 = hour % 12
        if hour12 == 0 {
            hour12 = 12
        }
        if minute == 0 {
            return "\(hour12)\(suffix)"
        }
        return "\(hour12):\(String(format: "%02d", minute))\(suffix)"
    }

    static func dayToken(_ startMs: Double) -> String {
        dayFormatter.string(from: Date(timeIntervalSince1970: startMs / 1000)).uppercased()
    }

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "EEE"
        return formatter
    }()
}
