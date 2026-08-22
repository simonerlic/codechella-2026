import UIKit

/// UIKit Signal slab for the transcript live layout.
/// Drawn in `draw(_:)` so iMessage's snapshot includes the type, not just the fill.
/// Status word is vertically centered with the app-icon overlay.
/// Status and payload are horizontally centered.
final class PlotTranscriptSlabView: UIView {
    private var kind: StatusSlab.Kind = .plotting
    private var statusWord = "PLOTTING"
    private var payload: String?
    private var payloadIsTime = false

    override init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = true
        isOpaque = true
        contentMode = .redraw
        backgroundColor = Signal.UI.hot
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    var preferredHeight: CGFloat {
        Signal.Space.blockH2
    }

    func apply(
        kind: StatusSlab.Kind,
        statusWord: String,
        payload: String?,
        payloadIsTime: Bool
    ) {
        self.kind = kind
        self.statusWord = statusWord
        let trimmed = payload?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.payload = trimmed.isEmpty ? nil : trimmed
        self.payloadIsTime = payloadIsTime
        backgroundColor = kind.fill.uiColor
        setNeedsDisplay()
    }

    override func draw(_ rect: CGRect) {
        kind.fill.uiColor.setFill()
        UIRectFill(rect)

        let type = Self.typeColor(kind)
        let pad = Signal.Space.pad
        let iconBand = Signal.Space.bubbleIcon
        let width = max(0, rect.width - pad * 2)

        let status = Self.styled(statusWord, style: .label, color: type)
        let statusBounds = status.boundingRect(
            with: CGSize(width: width, height: iconBand),
            options: [.usesLineFragmentOrigin],
            context: nil
        )
        let statusY = max(0, (iconBand - statusBounds.height) / 2)
        status.draw(
            with: CGRect(x: pad, y: statusY, width: width, height: ceil(statusBounds.height)),
            options: [.usesLineFragmentOrigin],
            context: nil
        )

        guard let payload else {
            return
        }
        let body = Self.styled(
            payload,
            style: payloadIsTime ? .displayL : .title,
            color: type
        )
        let top = max(iconBand, statusY + statusBounds.height) + 4
        let height = max(0, rect.height - top - 4)
        body.draw(
            with: CGRect(x: pad, y: top, width: width, height: height),
            options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine],
            context: nil
        )
    }

    private static func typeColor(_ kind: StatusSlab.Kind) -> UIColor {
        switch kind {
        case .plotting, .cancelled, .downOff: Signal.UI.paper
        case .locked, .downOn: Signal.UI.ink
        }
    }

    private static func styled(
        _ text: String,
        style: Signal.TextStyle,
        color: UIColor
    ) -> NSAttributedString {
        let para = NSMutableParagraphStyle()
        para.alignment = .center
        para.lineBreakMode = .byTruncatingTail
        return NSAttributedString(
            string: text,
            attributes: [
                .font: style.uiFont,
                .foregroundColor: color,
                .kern: style.tracking,
                .paragraphStyle: para,
            ]
        )
    }
}
