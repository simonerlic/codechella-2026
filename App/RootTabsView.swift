import SwiftUI

struct RootTabsView: View {
    var persona: String

    @Environment(SessionController.self) private var session
    @State private var tab: TabBar.Item = .down
    #if DEBUG
    @State private var showGallery = false
    #endif

    var body: some View {
        GeometryReader { geo in
            VStack(spacing: 0) {
                Group {
                    switch tab {
                    case .down:
                        DownTabView()
                    case .plots:
                        PlotsTabView()
                    case .imp:
                        ImpTabView(personaSeed: persona)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .layoutPriority(1)
                #if DEBUG
                .simultaneousGesture(
                    TapGesture(count: 3).onEnded { showGallery = true }
                )
                #endif
                TabBar(selection: $tab, bottomInset: geo.safeAreaInsets.bottom)
                    .layoutPriority(0)
            }
            .frame(
                width: geo.size.width,
                height: geo.size.height + geo.safeAreaInsets.bottom,
                alignment: .top
            )
            .ignoresSafeArea(edges: .bottom)
        }
        .background(Signal.ink.ignoresSafeArea())
        .onAppear { openPendingPlotTab() }
        .onChange(of: session.pendingPlotId) { _, _ in
            openPendingPlotTab()
        }
        #if DEBUG
        .fullScreenCover(isPresented: $showGallery) {
            VStack(spacing: 0) {
                BlockButton("CLOSE", fill: .lime) {
                    showGallery = false
                }
                DebugGallery()
            }
            .background(Signal.ink.ignoresSafeArea())
        }
        #endif
    }

    private func openPendingPlotTab() {
        if session.pendingPlotId != nil {
            tab = .plots
        }
    }
}

