import SwiftUI

/// Expanded compose: ink, `PLOT` header, FieldSlab, optional vibe slabs, lime `PLOT`.
/// Unauthenticated: Sign in with Apple on the same slab.
struct ComposeView: View {
    @Bindable var session: ComposeSession
    var onPlot: () -> Void
    var onNeedExpanded: () -> Void

    @FocusState private var promptFocused: Bool

    var body: some View {
        ZStack {
            Signal.ink
                .ignoresSafeArea()
            if session.isAuthLoading {
                Text("PLOT")
                    .signalStyle(.displayL)
                    .foregroundStyle(Signal.paper)
            } else if session.isAuthenticated {
                compose
            } else {
                gate
            }
        }
        .clipShape(Rectangle())
        .preferredColorScheme(.dark)
        .onChange(of: promptFocused) { _, focused in
            if focused, !session.isExpanded {
                onNeedExpanded()
            }
        }
    }

    private var gate: some View {
        ZStack {
            Text("PLOT")
                .signalStyle(.displayL)
                .foregroundStyle(Signal.paper)
            VStack(spacing: 0) {
                Spacer()
                if let error = session.error, !error.isEmpty {
                    errorLine(error)
                }
                BlockButton("SIGN IN", fill: .lime, action: session.signIn)
            }
        }
    }

    private var compose: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: Signal.Space.gutter) {
                    if session.isExpanded {
                        composeHeader
                    }
                    FieldSlab(
                        text: $session.prompt,
                        placeholder: "sat afternoon, something outside",
                        minHeight: session.isExpanded ? Signal.Space.blockH2 : Signal.Space.blockH
                    )
                    .focused($promptFocused)
                    .padding(.top, session.isExpanded ? 0 : Signal.Space.gutter)
                    if session.isExpanded {
                        Text("WHERE")
                            .signalStyle(.label)
                            .foregroundStyle(Signal.paper)
                            .padding(.horizontal, Signal.Space.pad)
                            .padding(.top, Signal.Space.gutter)
                        FieldSlab(
                            text: $session.place,
                            placeholder: "dolores park, or skip"
                        )
                        vibeGrid
                    }
                }
            }
            .scrollEdgeEffectHidden(true)
            .scrollIndicators(.hidden)
            if let error = session.error, !error.isEmpty {
                errorLine(error)
            }
            if !session.isSending {
                BlockButton("PLOT", fill: .lime, action: onPlot)
            }
        }
    }

    private var composeHeader: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("PLOT")
                .signalStyle(.label)
                .foregroundStyle(Signal.paper)
            Text("one sentence. imps pick a time.")
                .signalStyle(.body)
                .foregroundStyle(Signal.paper)
        }
        .padding(.horizontal, Signal.Space.pad)
        .padding(.top, Signal.Space.pad)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var vibeGrid: some View {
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

    private func vibeSlab(_ tag: VibeTag) -> some View {
        let on = session.selectedTags.contains(tag)
        return Button {
            session.toggle(tag: tag)
        } label: {
            Text(tag.rawValue)
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
                .padding(.horizontal, Signal.Space.pad)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH)
                .background(on ? Signal.lime : Signal.paper)
                .contentShape(Rectangle())
        }
        .buttonStyle(SignalRawButtonStyle())
    }

    private func errorLine(_ text: String) -> some View {
        Text(text)
            .signalStyle(.body)
            .foregroundStyle(Signal.paper)
            .padding(Signal.Space.pad)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
