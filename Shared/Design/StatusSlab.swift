import SwiftUI

/// Full-width slab, height at least `blockH2`. Fill encodes status.
public struct StatusSlab: View {
    public enum Kind: Equatable, Sendable {
        case plotting
        case locked
        case cancelled
        case downOn
        case downOff

        public var fill: Signal.Fill {
            switch self {
            case .plotting: .hot
            case .locked, .downOn: .lime
            case .cancelled, .downOff: .ink
            }
        }

        public var defaultStatusWord: String {
            switch self {
            case .plotting: "PLOTTING"
            case .locked: "LOCKED"
            case .cancelled: "CANCELLED"
            case .downOn, .downOff: "DOWN"
            }
        }
    }

    private let kind: Kind
    private let statusWord: String
    private let payload: String?
    private let payloadStyle: Signal.TextStyle
    private let meta: String?
    private let iconSafe: Bool

    public init(
        kind: Kind,
        statusWord: String? = nil,
        payload: String? = nil,
        payloadStyle: Signal.TextStyle = .title,
        meta: String? = nil,
        iconSafe: Bool = false
    ) {
        self.kind = kind
        self.statusWord = statusWord ?? kind.defaultStatusWord
        self.payload = payload
        self.payloadStyle = payloadStyle
        self.meta = meta
        self.iconSafe = iconSafe
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(statusWord)
                .signalStyle(.label)
                .foregroundStyle(kind.fill.typeColor)
                .lineLimit(1)
            if let payload, !payload.isEmpty {
                Text(payload)
                    .signalStyle(payloadStyle)
                    .foregroundStyle(kind.fill.typeColor)
                    .lineLimit(iconSafe ? 2 : nil)
                    .truncationMode(.tail)
            }
            if let meta, !meta.isEmpty {
                Text(meta)
                    .signalStyle(.meta)
                    .foregroundStyle(kind.fill.metaColor)
                    .lineLimit(iconSafe ? 1 : nil)
                    .truncationMode(.tail)
            }
        }
        .padding(.top, Signal.Space.pad)
        .padding(.bottom, Signal.Space.pad)
        .padding(.trailing, Signal.Space.pad)
        // Transcript: type starts at `bubbleIcon` so the iMessage app-icon overlay does not cover it.
        .padding(.leading, iconSafe ? Signal.Space.bubbleIcon : Signal.Space.pad)
        .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH2, alignment: .topLeading)
        .background(kind.fill.color)
        .clipShape(Rectangle())
        .contentShape(Rectangle())
    }
}
