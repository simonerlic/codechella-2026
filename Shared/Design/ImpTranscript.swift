import SwiftUI

/// Full-width alternating rows. Not bubbles. No avatars, no per-line timestamps.
public struct ImpTranscript: View {
    public enum Line: Identifiable, Equatable, Sendable {
        case dayBreak(id: String, text: String)
        case message(id: String, speaker: String, body: String)
        case tool(id: String, text: String)

        public var id: String {
            switch self {
            case .dayBreak(let id, _): id
            case .message(let id, _, _): id
            case .tool(let id, _): id
            }
        }
    }

    private let lines: [Line]
    private let onInkScreen: Bool

    public init(lines: [Line], onInkScreen: Bool = true) {
        self.lines = lines
        self.onInkScreen = onInkScreen
    }

    public var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(lines.enumerated()), id: \.element.id) { index, line in
                row(line, fill: fill(at: index))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .clipShape(Rectangle())
    }

    private func fill(at index: Int) -> Signal.Fill {
        let even = index.isMultiple(of: 2)
        if onInkScreen {
            return even ? .paper : .ink
        }
        return even ? .ink : .paper
    }

    @ViewBuilder
    private func row(_ line: Line, fill: Signal.Fill) -> some View {
        Group {
            switch line {
            case .dayBreak(_, let text):
                Text(text)
                    .signalStyle(.meta)
                    .foregroundStyle(fill.metaColor)
            case .message(_, let speaker, let body):
                VStack(alignment: .leading, spacing: 4) {
                    Text(speaker)
                        .signalStyle(.label)
                        .foregroundStyle(fill.typeColor)
                    Text(body)
                        .signalStyle(.body)
                        .foregroundStyle(fill.typeColor)
                }
            case .tool(_, let text):
                Text(text)
                    .signalStyle(.meta)
                    .foregroundStyle(fill.metaColor)
            }
        }
        .padding(Signal.Space.pad)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(fill.color)
        .contentShape(Rectangle())
    }
}
