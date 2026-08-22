import SwiftUI

/// Text input slab. Paper on ink, or ink on paper. No rounded field chrome.
public struct FieldSlab: View {
    public enum Surface: Sendable {
        /// Paper fill, ink type, mute placeholder.
        case onInk
        /// Ink fill, paper type. Placeholder is paper — mute is not used on ink.
        case onPaper

        var fill: Signal.Fill {
            switch self {
            case .onInk: .paper
            case .onPaper: .ink
            }
        }

        var placeholderColor: Color {
            switch self {
            case .onInk: Signal.mute
            case .onPaper: Signal.paper
            }
        }
    }

    @Binding private var text: String
    private let placeholder: String
    private let surface: Surface
    private let minHeight: CGFloat

    public init(
        text: Binding<String>,
        placeholder: String,
        surface: Surface = .onInk,
        minHeight: CGFloat = Signal.Space.blockH
    ) {
        self._text = text
        self.placeholder = placeholder
        self.surface = surface
        self.minHeight = minHeight
    }

    public var body: some View {
        TextField(
            "",
            text: $text,
            prompt: Text(placeholder)
                .font(Signal.TextStyle.body.font)
                .tracking(Signal.TextStyle.body.tracking)
                .foregroundColor(surface.placeholderColor),
            axis: minHeight > Signal.Space.blockH ? .vertical : .horizontal
        )
        .textFieldStyle(.plain)
        .signalStyle(.body)
        .foregroundStyle(surface.fill.typeColor)
        .tint(surface.fill.typeColor)
        .padding(Signal.Space.pad)
        .frame(maxWidth: .infinity, minHeight: minHeight, alignment: .topLeading)
        .background(surface.fill.color)
        .clipShape(Rectangle())
    }
}
