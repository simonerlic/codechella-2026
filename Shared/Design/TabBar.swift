import SwiftUI

/// Custom root tab bar. Always ink unselected, lime selected. Three equal slabs.
/// Fill extends `bottomInset` (home indicator) so the bar is flush with the screen edge.
public struct TabBar: View {
    public enum Item: String, CaseIterable, Identifiable, Sendable {
        case down = "DOWN"
        case plots = "PLOTS"
        case imp = "IMP"

        public var id: String { rawValue }
    }

    @Binding private var selection: Item
    private var bottomInset: CGFloat

    public init(selection: Binding<Item>, bottomInset: CGFloat = 0) {
        self._selection = selection
        self.bottomInset = max(0, bottomInset)
    }

    private var barHeight: CGFloat {
        Signal.Space.blockH + bottomInset
    }

    public var body: some View {
        HStack(spacing: 0) {
            ForEach(Item.allCases) { item in
                tab(item)
            }
        }
        .frame(height: barHeight)
        .fixedSize(horizontal: false, vertical: true)
        .clipShape(Rectangle())
    }

    private func tab(_ item: Item) -> some View {
        let selected = selection == item
        let fill = selected ? Signal.lime : Signal.ink
        return Button {
            selection = item
        } label: {
            ZStack {
                fill
                Text(item.rawValue)
                    .signalStyle(.label)
                    .foregroundStyle(selected ? Signal.ink : Signal.paper)
            }
            .frame(maxWidth: .infinity, minHeight: barHeight, maxHeight: barHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(SignalRawButtonStyle())
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityLabel(item.rawValue)
    }
}
