import SwiftUI

/// Square Down annotation. No MapKit. You = hot, friend = blue.
public struct MapChip: View {
    public enum Kind: Sendable {
        case you
        case friend

        var fill: Signal.Fill {
            switch self {
            case .you: .hot
            case .friend: .blue
            }
        }
    }

    private let kind: Kind
    private let initial: String?

    public init(kind: Kind, initial: String? = nil) {
        self.kind = kind
        self.initial = initial
    }

    public var body: some View {
        ZStack {
            Rectangle()
                .fill(kind.fill.color)
            if let letter {
                Text(letter)
                    .signalStyle(.label)
                    .foregroundStyle(kind.fill.typeColor)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
            }
        }
        .frame(width: Signal.Space.chip, height: Signal.Space.chip)
        .clipShape(Rectangle())
        .contentShape(Rectangle())
        .accessibilityLabel(kind == .you ? "you" : "friend")
    }

    private var letter: String? {
        guard let initial, let first = initial.first else { return nil }
        return String(first)
    }
}
