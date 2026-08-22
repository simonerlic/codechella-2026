import EventKit
import SwiftUI

/// Four full-screen slabs. Forward-only with a BACK slab, not a nav chevron.
struct ImpSetupFlow: View {
    var personaSeed: String
    var vibeSeed: [String]
    var onComplete: (String, [String]) async throws -> Void

    @Environment(SessionController.self) private var session
    @State private var step = 0
    @State private var persona = ""
    @State private var selected: Set<VibeTag> = []
    @State private var busy = false
    @State private var error: String?
    @State private var briefPhase: BriefPhase = .idle

    var body: some View {
        ZStack {
            Signal.ink
                .ignoresSafeArea()
            VStack(spacing: 0) {
                if step > 0 {
                    backSlab
                }
                Group {
                    switch step {
                    case 0:
                        personaStep
                    case 1:
                        vibeStep
                    case 2:
                        calendarStep
                    default:
                        briefStep
                            .task { await runDeviceImpBrief() }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                if let error, !error.isEmpty {
                    Text(error)
                        .signalStyle(.body)
                        .foregroundStyle(Signal.paper)
                        .padding(Signal.Space.pad)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                if showsNext {
                    BlockButton(nextTitle, fill: .lime) {
                        goNext()
                    }
                }
            }
        }
        .clipShape(Rectangle())
        .preferredColorScheme(.dark)
        .onAppear {
            if persona.isEmpty {
                persona = personaSeed
            }
            if selected.isEmpty {
                selected = Set(vibeSeed.compactMap(VibeTag.init(rawValue:)))
            }
        }
    }

    private var backSlab: some View {
        Button(action: goBack) {
            Text("BACK")
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
                .padding(.horizontal, Signal.Space.pad)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, alignment: .leading)
                .background(Signal.paper)
                .contentShape(Rectangle())
        }
        .buttonStyle(SetupSlabTapStyle())
    }

    private var personaStep: some View {
        VStack(alignment: .leading, spacing: Signal.Space.gutter) {
            Text("what should your imp sound like.")
                .signalStyle(.body)
                .foregroundStyle(Signal.paper)
                .padding(Signal.Space.pad)
            FieldSlab(
                text: $persona,
                placeholder: "blunt, hates brunch, will walk"
            )
        }
        .padding(.top, Signal.Space.pad)
    }

    private var vibeStep: some View {
        VStack(alignment: .leading, spacing: Signal.Space.gutter) {
            Text("VIBE")
                .signalStyle(.displayL)
                .foregroundStyle(Signal.paper)
                .padding(.horizontal, Signal.Space.pad)
                .padding(.top, Signal.Space.pad)
            LazyVGrid(
                columns: [
                    GridItem(.flexible(), spacing: Signal.Space.gutter),
                    GridItem(.flexible(), spacing: Signal.Space.gutter),
                ],
                spacing: Signal.Space.gutter
            ) {
                ForEach(VibeTag.allCases) { tag in
                    vibeSlab(tag)
                }
            }
        }
    }

    private var calendarStep: some View {
        VStack(alignment: .leading, spacing: Signal.Space.gutter) {
            Text("your imp reads this on-device. events do not leave the phone.")
                .signalStyle(.body)
                .foregroundStyle(Signal.paper)
                .padding(Signal.Space.pad)
                .padding(.top, Signal.Space.pad)
            Spacer()
        }
    }

    private var briefStep: some View {
        Group {
            switch briefPhase {
            case .idle, .working:
                briefSlab(body: "your imp is reading your week.")
            case .ready(let summary):
                briefSlab(body: summary)
            case .fallback:
                briefFallback
            }
        }
    }

    private var briefFallback: some View {
        VStack(spacing: 0) {
            Text(DeviceImp.isCalendarGranted
                ? "your brief will be built next."
                : "calendar is off. using the manual grid.")
                .signalStyle(.body)
                .foregroundStyle(Signal.paper)
                .padding(Signal.Space.pad)
                .frame(maxWidth: .infinity, alignment: .leading)
            ManualBriefGrid(
                client: session.client,
                vibeTags: selectedVibeRaw,
                submitTitle: "NEXT",
                onSaved: {
                    Task { await finish() }
                }
            )
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .clipShape(Rectangle())
    }

    private func briefSlab(body: String) -> some View {
        VStack(alignment: .leading, spacing: Signal.Space.gutter) {
            Text("BRIEF")
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
            Text(body)
                .signalStyle(.body)
                .foregroundStyle(Signal.ink)
        }
        .padding(Signal.Space.pad)
        .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH2, alignment: .topLeading)
        .background(Signal.paper)
        .clipShape(Rectangle())
        .padding(.top, Signal.Space.pad)
    }

    private func vibeSlab(_ tag: VibeTag) -> some View {
        let on = selected.contains(tag)
        return Button {
            if on {
                selected.remove(tag)
            } else {
                selected.insert(tag)
            }
            error = nil
        } label: {
            Text(tag.rawValue)
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
                .padding(.horizontal, Signal.Space.pad)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH)
                .background(on ? Signal.lime : Signal.paper)
                .contentShape(Rectangle())
        }
        .buttonStyle(SetupSlabTapStyle())
    }

    private var showsNext: Bool {
        if step == 3 {
            if case .ready = briefPhase {
                return !busy
            }
            return false
        }
        if busy {
            return true
        }
        if step == 1 {
            return !selected.isEmpty
        }
        return true
    }

    private var selectedVibeRaw: [String] {
        VibeTag.allCases.filter { selected.contains($0) }.map(\.rawValue)
    }

    private var nextTitle: String {
        switch step {
        case 2:
            return "ALLOW"
        default:
            return "NEXT"
        }
    }

    private func goBack() {
        guard !busy else {
            return
        }
        error = nil
        if step == 3 {
            briefPhase = .idle
        }
        if step > 0 {
            step -= 1
        }
    }

    private func goNext() {
        guard !busy else {
            return
        }
        error = nil
        switch step {
        case 0:
            step = 1
        case 1:
            guard !selected.isEmpty else {
                error = "pick at least one vibe."
                return
            }
            step = 2
        case 2:
            Task { await requestCalendarThenAdvance() }
        default:
            Task { await finish() }
        }
    }

    private func requestCalendarThenAdvance() async {
        busy = true
        defer { busy = false }
        let store = EKEventStore()
        _ = try? await store.requestFullAccessToEvents()
        step = 3
    }

    private func finish() async {
        busy = true
        defer { busy = false }
        do {
            try await onComplete(persona, selectedVibeRaw)
        } catch {
            self.error = "setup did not save."
        }
    }

    private func runDeviceImpBrief() async {
        switch briefPhase {
        case .working, .ready, .fallback:
            return
        case .idle:
            break
        }
        guard DeviceImp.canRun else {
            briefPhase = .fallback
            return
        }
        briefPhase = .working
        do {
            let produced = try await DeviceImp.produce(
                DeviceImpRequest(
                    persona: persona,
                    vibeTags: selectedVibeRaw,
                    shareEventNames: session.me?.shareEventNames ?? false
                )
            )
            _ = try await Briefs.upsert(
                client: session.client,
                windowStart: produced.windowStart,
                windowEnd: produced.windowEnd,
                busy: produced.busy.map(\.asBrief),
                free: produced.free.map(\.asBrief),
                noMornings: produced.noMornings,
                notes: produced.notes,
                vibeTags: produced.vibeTags,
                source: produced.source
            )
            briefPhase = .ready(summary: produced.summary)
        } catch {
            briefPhase = .fallback
        }
    }
}

private enum BriefPhase: Equatable {
    case idle
    case working
    case ready(summary: String)
    case fallback
}

private struct SetupSlabTapStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
    }
}
