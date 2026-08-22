import Combine
import ConvexMobile
import SwiftUI

/// PLOTS tab: paper stack of StatusSlabs, newest first. No List.
struct PlotsTabView: View {
    @Environment(SessionController.self) private var session
    @State private var plots: [ImpPlot] = []
    @State private var selected: OpenPlot?
    @State private var error: String?
    @State private var plotsCancellable: AnyCancellable?

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 0) {
                Text("PLOTS")
                    .signalStyle(.displayL)
                    .foregroundStyle(Signal.ink)
                    .padding(.horizontal, Signal.Space.pad)
                    .padding(.top, Signal.Space.pad)
                    .padding(.bottom, Signal.Space.gutter)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Signal.paper)
                ScrollView {
                    VStack(alignment: .leading, spacing: Signal.Space.gutter) {
                        if let error, !error.isEmpty {
                            Text(error)
                                .signalStyle(.body)
                                .foregroundStyle(Signal.paper)
                                .padding(Signal.Space.pad)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Signal.hot)
                                .clipShape(Rectangle())
                        }
                        if openPlots.isEmpty && historyPlots.isEmpty {
                            Text("none yet.")
                                .signalStyle(.body)
                                .foregroundStyle(Signal.ink)
                                .padding(.horizontal, Signal.Space.pad)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        } else {
                            ForEach(openPlots) { plot in
                                plotButton(plot)
                            }
                            if !historyPlots.isEmpty {
                                Text("HISTORY")
                                    .signalStyle(.label)
                                    .foregroundStyle(Signal.ink)
                                    .padding(.horizontal, Signal.Space.pad)
                                    .padding(.top, Signal.Space.pad)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                ForEach(historyPlots) { plot in
                                    plotButton(plot)
                                }
                            }
                        }
                    }
                    .padding(.bottom, Signal.Space.pad)
                }
                .scrollEdgeEffectHidden(true)
                .scrollIndicators(.hidden)
            }
            .safeAreaPadding(.top)
            .navigationBarBackButtonHidden(true)
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(item: $selected) { route in
                PlotDetailView(plotId: route.id)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Signal.paper.ignoresSafeArea())
        .clipShape(Rectangle())
        .task { subscribePlots() }
        .onAppear { consumeDeepLink() }
        .onChange(of: session.pendingPlotId) { _, _ in
            consumeDeepLink()
        }
        .onDisappear {
            plotsCancellable?.cancel()
        }
    }

    /// Open Plots (`plotting`, `locked`), newest first.
    private var openPlots: [ImpPlot] {
        plots
            .filter { $0.status == "plotting" || $0.status == "locked" }
            .sorted { $0.createdAt > $1.createdAt }
    }

    /// Cancelled Plots, newest first, shown under HISTORY.
    private var historyPlots: [ImpPlot] {
        plots
            .filter { $0.status == "cancelled" }
            .sorted { $0.createdAt > $1.createdAt }
    }

    @ViewBuilder
    private func plotButton(_ plot: ImpPlot) -> some View {
        let canDismiss = plot.status == "locked" || plot.status == "cancelled"
        PlotSwipeRow(
            enabled: canDismiss,
            onOpen: { selected = OpenPlot(id: plot.id) },
            onDelete: { dismiss(plot) }
        ) {
            plotSlab(plot)
        }
        .accessibilityLabel(accessibilityLabel(plot))
        .accessibilityHint(canDismiss ? "swipe left to delete from your list" : "")
        .accessibilityAction(named: Text("DELETE")) {
            if canDismiss {
                dismiss(plot)
            }
        }
    }

    private func dismiss(_ plot: ImpPlot) {
        plots.removeAll { $0.id == plot.id }
        Task {
            do {
                try await session.client.mutation(
                    "plots:dismissMine",
                    with: ["plotId": plot.id]
                )
                error = nil
            } catch {
                self.error = "could not delete."
                subscribePlots()
            }
        }
    }

    @ViewBuilder
    private func plotSlab(_ plot: ImpPlot) -> some View {
        switch plot.status {
        case "locked":
            if let time = plot.metaLine {
                StatusSlab(
                    kind: .locked,
                    payload: time,
                    payloadStyle: .displayXL,
                    meta: plot.displayTitle
                )
            } else {
                StatusSlab(kind: .locked, payload: plot.displayTitle)
            }
        case "cancelled":
            StatusSlab(kind: .cancelled, payload: plot.displayTitle)
        default:
            StatusSlab(kind: .plotting, payload: plot.displayTitle)
        }
    }

    private func accessibilityLabel(_ plot: ImpPlot) -> String {
        if plot.status == "locked", let time = plot.metaLine {
            return "\(plot.statusWord), \(plot.displayTitle), \(time)"
        }
        return "\(plot.statusWord), \(plot.displayTitle)"
    }

    private func subscribePlots() {
        plotsCancellable?.cancel()
        plotsCancellable = session.client
            .subscribe(to: "plots:listMine", yielding: [ImpPlot].self)
            .receive(on: DispatchQueue.main)
            .sink(
                receiveCompletion: { completion in
                    if case .failure = completion {
                        error = "could not load plots."
                    }
                },
                receiveValue: { plots in
                    self.plots = plots
                    error = nil
                }
            )
    }

    private func consumeDeepLink() {
        guard let id = session.consumePendingPlotId() else {
            return
        }
        selected = OpenPlot(id: id)
    }
}

struct OpenPlot: Identifiable, Hashable {
    var id: String
}

/// Locked/cancelled: swipe left to reveal a hot DELETE slab. Not List swipeActions.
/// Drag lives on this row, not the offsetting slab, so the finger is not lost mid-swipe.
private struct PlotSwipeRow<Content: View>: View {
    var enabled: Bool
    var onOpen: () -> Void
    var onDelete: () -> Void
    @ViewBuilder var content: () -> Content

    @State private var offset: CGFloat = 0
    @State private var anchor: CGFloat = 0
    @State private var suppressTap = false

    private let reveal: CGFloat = 96

    var body: some View {
        ZStack(alignment: .trailing) {
            if enabled {
                Button(action: commit) {
                    Text("DELETE")
                        .signalStyle(.label)
                        .foregroundStyle(Signal.paper)
                        .frame(width: reveal)
                        .frame(maxHeight: .infinity)
                        .background(Signal.hot)
                        .contentShape(Rectangle())
                }
                .buttonStyle(SignalRawButtonStyle())
                .accessibilityLabel("DELETE")
            }
            content()
                .offset(x: offset)
                .allowsHitTesting(false)
        }
        .contentShape(Rectangle())
        .highPriorityGesture(enabled ? swipe : nil)
        .onTapGesture {
            guard !suppressTap else {
                return
            }
            if offset < -4 {
                withAnimation(Signal.Motion.easeOut) {
                    offset = 0
                    anchor = 0
                }
            } else {
                onOpen()
            }
        }
        .clipShape(Rectangle())
    }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: 16, coordinateSpace: .local)
            .onChanged { value in
                let dx = value.translation.width
                let dy = value.translation.height
                guard abs(dx) > abs(dy) else {
                    return
                }
                suppressTap = true
                offset = min(0, max(-reveal * 1.4, anchor + dx))
            }
            .onEnded { value in
                let dx = value.translation.width
                let dy = value.translation.height
                withAnimation(Signal.Motion.easeOut) {
                    if abs(dx) <= abs(dy) {
                        offset = anchor
                    } else if anchor + dx < -reveal * 1.25 {
                        offset = -reveal
                        anchor = -reveal
                        commit()
                    } else if anchor + dx < -reveal / 2 {
                        offset = -reveal
                        anchor = -reveal
                    } else {
                        offset = 0
                        anchor = 0
                    }
                }
                DispatchQueue.main.async {
                    suppressTap = false
                }
            }
    }

    private func commit() {
        withAnimation(Signal.Motion.easeOut) {
            offset = -reveal
            anchor = -reveal
        }
        onDelete()
    }
}
