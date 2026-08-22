#if DEBUG
import SwiftUI

/// DEBUG-only Signal inventory. Host presents this after PWF-012; this card does not wire App/.
public struct DebugGallery: View {
    @State private var tab: TabBar.Item = .down
    @State private var downOn = false
    @State private var downOnNoLocation = true
    @State private var field = ""
    @State private var prompt = ""

    public init() {}

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Signal.Space.gutter) {
                header("SIGNAL")
                colorRow
                typeSpecimens
                header("BLOCK BUTTON")
                BlockButton("SIGN IN", fill: .lime) {}
                BlockButton("CANCEL", fill: .ink) {}
                BlockButton("DECLINE", fill: .hot) {}
                HStack(spacing: 0) {
                    BlockButton("AGREE", fill: .lime) {}
                    BlockButton("DECLINE", fill: .hot) {}
                }
                header("STATUS SLAB")
                StatusSlab(kind: .plotting, payload: "saturday, outside")
                StatusSlab(kind: .locked, payload: "4P", payloadStyle: .displayL, meta: "sat")
                StatusSlab(kind: .cancelled, payload: "the one with brunch")
                header("SWITCH SLAB")
                SwitchSlab(isOn: $downOn, ttl: downOn ? "44 min" : nil)
                SwitchSlab(isOn: $downOnNoLocation, ttl: "12 min", hasLocation: false)
                header("FIELD SLAB")
                FieldSlab(text: $field, placeholder: "sat afternoon, something outside")
                FieldSlab(
                    text: $prompt,
                    placeholder: "what should your imp sound like",
                    surface: .onPaper,
                    minHeight: Signal.Space.blockH2
                )
                header("TAB BAR")
                TabBar(selection: $tab)
                Text(tab.rawValue)
                    .signalStyle(.meta)
                    .foregroundStyle(Signal.paper)
                    .padding(.horizontal, Signal.Space.pad)
                header("IMP TRANSCRIPT")
                ImpTranscript(lines: Self.sampleThread, onInkScreen: true)
                header("MAP CHIP")
                HStack(spacing: Signal.Space.gutter) {
                    MapChip(kind: .you, initial: "Y")
                    MapChip(kind: .friend, initial: "F")
                    MapChip(kind: .friend)
                }
                .padding(Signal.Space.pad)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Signal.paper)
            }
            .frame(maxWidth: .infinity)
            .padding(.bottom, Signal.Space.padL)
        }
        .background(Signal.ink)
    }

    private func header(_ title: String) -> some View {
        Text(title)
            .signalStyle(.label)
            .foregroundStyle(Signal.paper)
            .padding(.horizontal, Signal.Space.pad)
            .padding(.top, Signal.Space.pad)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var colorRow: some View {
        VStack(spacing: 0) {
            swatch(.ink, name: "INK")
            swatch(.paper, name: "PAPER")
            swatch(.lime, name: "LIME")
            swatch(.hot, name: "HOT")
            swatch(.blue, name: "BLUE")
            swatch(.mute, name: "MUTE")
        }
    }

    private func swatch(_ fill: Signal.Fill, name: String) -> some View {
        Text(name)
            .signalStyle(.label)
            .foregroundStyle(fill.typeColor)
            .padding(.horizontal, Signal.Space.pad)
            .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, alignment: .leading)
            .background(fill.color)
    }

    private var typeSpecimens: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("4P")
                .signalStyle(.displayXL)
            Text("DOWN")
                .signalStyle(.displayL)
            Text("a plot name")
                .signalStyle(.title)
            Text("your imp is talking to theirs.")
                .signalStyle(.body)
            Text("AGREE")
                .signalStyle(.label)
            Text("4 people")
                .signalStyle(.meta)
                .foregroundStyle(Signal.mute)
        }
        .foregroundStyle(Signal.ink)
        .padding(Signal.Space.pad)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Signal.paper)
    }

    private static let sampleThread: [ImpTranscript.Line] = [
        .dayBreak(id: "d1", text: "mon"),
        .message(id: "m1", speaker: "your imp", body: "checking briefs for saturday outside."),
        .tool(id: "t1", text: "solver: sat 16:00–18:00"),
        .message(id: "m2", speaker: "their imp", body: "that slot is inside the brief."),
        .message(id: "m3", speaker: "your imp", body: "agreed (inside your brief)."),
    ]
}

#Preview("Signal") {
    DebugGallery()
}
#endif
