import Messages
import UIKit

/// Builds the Plot `MSMessage` and the conversationKey stored on `plots`.
enum PlotBubble {
    /// `MSConversation` has no public conversation identifier.
    /// Stored `plots.conversationKey` is the sorted UUID strings of
    /// `localParticipantIdentifier` + `remoteParticipantIdentifiers`, joined by `,`.
    /// Device-scoped, same lifetime as Messages participant UUIDs.
    static func conversationKey(from conversation: MSConversation) -> String {
        ([conversation.localParticipantIdentifier] + conversation.remoteParticipantIdentifiers)
            .map(\.uuidString)
            .sorted()
            .joined(separator: ",")
    }

    static func messageURL(plotId: String, prompt: String? = nil) -> URL? {
        PlotLink.url(plotId: plotId, prompt: prompt)
    }

    static func makeMessage(plotId: String, prompt: String, session: MSSession) -> MSMessage {
        PlotBubbleCache.store(plotId: plotId, prompt: prompt)
        let message = MSMessage(session: session)
        message.url = messageURL(plotId: plotId, prompt: prompt)
        message.summaryText = prompt
        message.accessibilityLabel = "PLOTTING. \(prompt)"
        // Installed extension: `MSMessageLiveLayout` → `MSMessagesAppViewController`
        // with `presentationStyle == .transcript`. No-app / compact fallback:
        // `MSMessageTemplateLayout` (caption PLOTTING + PlottingSlab asset).
        message.layout = MSMessageLiveLayout(alternateLayout: templateLayout(prompt: prompt))
        return message
    }

    static func templateLayout(prompt: String) -> MSMessageTemplateLayout {
        let layout = MSMessageTemplateLayout()
        layout.caption = "PLOTTING"
        layout.subcaption = prompt
        layout.imageTitle = nil
        layout.imageSubtitle = nil
        layout.image = templateImage()
        return layout
    }

    /// Plan text from the URL, template, summary, accessibility label, or App Group cache.
    /// The transcript snapshot often has no `selectedMessage` yet — cache covers that.
    static func prompt(from message: MSMessage?) -> String? {
        if let message {
            if let url = message.url, let prompt = PlotLink.prompt(from: url) {
                return prompt
            }
            let template: MSMessageTemplateLayout?
            if let live = message.layout as? MSMessageLiveLayout {
                template = live.alternateLayout
            } else {
                template = message.layout as? MSMessageTemplateLayout
            }
            if let text = trimmed(template?.subcaption) {
                return text
            }
            if let text = trimmed(message.summaryText), text.uppercased() != "PLOTTING" {
                return text
            }
            if let label = message.accessibilityLabel {
                let prefix = "PLOTTING. "
                if label.hasPrefix(prefix), let text = trimmed(String(label.dropFirst(prefix.count))) {
                    return text
                }
            }
            if let url = message.url, let plotId = PlotLink.plotId(from: url),
                let cached = PlotBubbleCache.prompt(plotId: plotId)
            {
                return cached
            }
        }
        return PlotBubbleCache.lastPrompt()
    }

    private static func trimmed(_ value: String?) -> String? {
        let text = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return text.isEmpty ? nil : text
    }

    /// Square Signal slab for recipients without the extension.
    /// Hot fill, radius 0, **no type in the top-leading corner** (iMessage stamps the app icon there).
    /// Caption/subcaption carry copy; this is not a sticker.
    static func templateImage() -> UIImage {
        renderPlottingSlab()
    }

    private static func renderPlottingSlab() -> UIImage {
        let size = CGSize(width: 300, height: 300)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 3
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: size, format: format)
        return renderer.image { _ in
            Signal.UI.hot.setFill()
            UIRectFill(CGRect(origin: .zero, size: size))
            let pad = Signal.Space.pad
            let iconBand = Signal.Space.bubbleIcon
            let para = NSMutableParagraphStyle()
            para.alignment = .center
            let status = NSAttributedString(
                string: "PLOTTING",
                attributes: [
                    .font: Signal.TextStyle.label.uiFont,
                    .foregroundColor: Signal.UI.paper,
                    .kern: Signal.TextStyle.label.tracking,
                    .paragraphStyle: para,
                ]
            )
            let statusSize = status.size()
            status.draw(
                with: CGRect(
                    x: pad,
                    y: (iconBand - statusSize.height) / 2,
                    width: size.width - pad * 2,
                    height: statusSize.height
                ),
                options: [.usesLineFragmentOrigin],
                context: nil
            )
        }
    }
}

/// App Group cache so the transcript live-layout VC can paint the prompt
/// before `selectedMessage` is set (it is often nil in `contentSizeThatFits`).
enum PlotBubbleCache {
    private static var defaults: UserDefaults? {
        UserDefaults(suiteName: AppGroup.identifier)
    }

    static func store(plotId: String, prompt: String) {
        let trimmed = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            return
        }
        defaults?.set(trimmed, forKey: "plotPrompt.\(plotId)")
        defaults?.set(trimmed, forKey: "plotPrompt.last")
        defaults?.synchronize()
    }

    static func prompt(plotId: String) -> String? {
        trimmed(defaults?.string(forKey: "plotPrompt.\(plotId)"))
    }

    static func lastPrompt() -> String? {
        trimmed(defaults?.string(forKey: "plotPrompt.last"))
    }

    private static func trimmed(_ value: String?) -> String? {
        let text = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return text.isEmpty ? nil : text
    }
}
