import SwiftUI

/// Height `blockH`, radius 0. Fill ink | lime | hot. Press inverts fill/type for 120ms.
public struct BlockButton: View {
    public enum Fill: Sendable {
        case ink
        case lime
        case hot

        var signal: Signal.Fill {
            switch self {
            case .ink: .ink
            case .lime: .lime
            case .hot: .hot
            }
        }
    }

    private let title: String
    private let fill: Fill
    private let action: () -> Void

    public init(_ title: String, fill: Fill, action: @escaping () -> Void) {
        self.title = title
        self.fill = fill
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            Text(title)
                .signalStyle(.label)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, Signal.Space.pad)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, maxHeight: Signal.Space.blockH)
        }
        .buttonStyle(
            BlockButtonStyle(
                fill: fill.signal.color,
                typeColor: fill.signal.typeColor
            )
        )
    }
}

private struct BlockButtonStyle: ButtonStyle {
    var fill: Color
    var typeColor: Color

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(configuration.isPressed ? fill : typeColor)
            .background {
                Rectangle()
                    .fill(configuration.isPressed ? typeColor : fill)
            }
            .clipShape(Rectangle())
            .contentShape(Rectangle())
            .animation(Signal.Motion.easeOut, value: configuration.isPressed)
    }
}
