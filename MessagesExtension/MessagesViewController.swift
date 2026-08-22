import Combine
import Messages
import SwiftUI
import UIKit

final class MessagesViewController: MSMessagesAppViewController {
    private let session = ComposeSession()
    private lazy var live = PlotLiveSession(client: session.client)
    private let chrome = MessagesChrome()
    private let transcriptSlab = PlotTranscriptSlabView()
    private var hostingController: UIHostingController<MessagesRootView>?
    private var pendingBindPlotId: String?
    private var lastBindKey: String?
    private var bindInFlight = false
    private var activeStyle: MSMessagesAppPresentationStyle = .compact
    /// Live-layout instances snapshot in `contentSizeThatFits` before auth.
    /// Once set, this VC never presents compose (ink on dark Messages = blank).
    private var isTranscriptInstance = false
    private var bag = Set<AnyCancellable>()

    override var messageTintColor: UIColor? {
        live.kind.fill.uiColor
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        // Default hot, not ink: live-layout snapshots can happen before
        // `willBecomeActive`, and ink on dark Messages reads as an empty bubble.
        if presentationStyle == .transcript {
            isTranscriptInstance = true
        }
        view.backgroundColor = Signal.UI.hot
        view.clipsToBounds = true
        view.layer.cornerRadius = 0
        view.insetsLayoutMarginsFromSafeArea = false

        live.onAppearanceChange = { [weak self] in
            self?.syncChrome()
            self?.syncTranscriptSlab()
        }

        let host = UIHostingController(rootView: makeRootView())
        host.safeAreaRegions = []
        host.view.backgroundColor = view.backgroundColor
        host.view.isOpaque = true
        host.view.clipsToBounds = true
        host.view.layer.cornerRadius = 0
        host.view.insetsLayoutMarginsFromSafeArea = false
        host.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(host)
        view.addSubview(host.view)
        transcriptSlab.translatesAutoresizingMaskIntoConstraints = false
        transcriptSlab.isHidden = !isTranscriptInstance
        host.view.isHidden = isTranscriptInstance
        view.addSubview(transcriptSlab)
        NSLayoutConstraint.activate([
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            transcriptSlab.topAnchor.constraint(equalTo: view.topAnchor),
            transcriptSlab.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            transcriptSlab.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            transcriptSlab.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        host.didMove(toParent: self)
        hostingController = host

        session.start()
        session.client.authState
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in
                if case .authenticated = state {
                    self?.attemptBind()
                }
                self?.presentRoot()
            }
            .store(in: &bag)
        if isTranscriptInstance {
            presentRoot()
        }
    }

    override func willBecomeActive(with conversation: MSConversation) {
        super.willBecomeActive(with: conversation)
        activeStyle = presentationStyle
        if presentationStyle != .transcript {
            isTranscriptInstance = false
        }
        session.apply(conversation: conversation, presentationStyle: presentationStyle)
        session.start()
        syncSelection(from: conversation)
        presentRoot()
        attemptBind()
    }

    override func willSelect(_ message: MSMessage, conversation: MSConversation) {
        super.willSelect(message, conversation: conversation)
        handleSelectedMessage(message, conversation: conversation)
    }

    override func didSelect(_ message: MSMessage, conversation: MSConversation) {
        super.didSelect(message, conversation: conversation)
        handleSelectedMessage(message, conversation: conversation)
    }

    override func willTransition(to presentationStyle: MSMessagesAppPresentationStyle) {
        super.willTransition(to: presentationStyle)
        activeStyle = presentationStyle
        if presentationStyle != .transcript {
            isTranscriptInstance = false
        }
        session.presentationStyle = presentationStyle
        presentRoot()
    }

    override func didTransition(to presentationStyle: MSMessagesAppPresentationStyle) {
        super.didTransition(to: presentationStyle)
        activeStyle = presentationStyle
        if presentationStyle != .transcript {
            isTranscriptInstance = false
        }
        session.presentationStyle = presentationStyle
        presentRoot()
    }

    override func contentSizeThatFits(_ size: CGSize) -> CGSize {
        // Live-layout snapshot (may run before presentationStyle is .transcript).
        // Compact/expanded must not stay on this path — `presentRoot` clears it.
        isTranscriptInstance = true
        activeStyle = .transcript
        if let message = activeConversation?.selectedMessage {
            captureSelectedPlot(message)
        }
        if live.payload == nil, let prompt = PlotBubble.prompt(from: nil) {
            live.seed(prompt: prompt)
        }
        chrome.isLive = true
        chrome.iconSafe = true
        chrome.showsDrawer = false
        hostingController?.view.isHidden = true
        transcriptSlab.isHidden = false
        syncTranscriptSlab()
        applySafeArea()
        syncChrome()
        let width = size.width > 0 ? size.width : 320
        let height = transcriptSlab.preferredHeight
        view.bounds = CGRect(origin: .zero, size: CGSize(width: width, height: height))
        view.setNeedsLayout()
        view.layoutIfNeeded()
        transcriptSlab.setNeedsDisplay()
        transcriptSlab.layer.displayIfNeeded()
        return CGSize(width: width, height: height)
    }

    private func sendPlot() {
        guard presentationContext != .media else {
            session.error = "open in messages."
            return
        }
        if presentationStyle == .compact, session.composedPrompt.isEmpty {
            requestPresentationStyle(.expanded)
            return
        }
        guard let conversation = activeConversation else {
            session.error = "no conversation."
            return
        }
        session.apply(conversation: conversation, presentationStyle: presentationStyle)
        Task { @MainActor in
            guard let plotId = await session.createPlot() else {
                return
            }
            let bubble = PlotBubble.makeMessage(
                plotId: plotId,
                prompt: session.composedPrompt,
                session: MSSession()
            )
            do {
                try await conversation.insert(bubble)
                self.dismiss()
            } catch {
                self.session.error = "could not insert."
            }
        }
    }

    private func openInApp() {
        guard let plotId = live.plotId ?? pendingBindPlotId,
            let url = PlotBubble.messageURL(plotId: plotId)
        else {
            return
        }
        extensionContext?.open(url, completionHandler: nil)
    }

    private func handleSelectedMessage(_ message: MSMessage, conversation: MSConversation) {
        session.apply(conversation: conversation, presentationStyle: presentationStyle)
        if let url = message.url, PlotLink.plotId(from: url) != nil {
            captureSelectedPlot(message)
            presentRoot()
            attemptBind()
            // Compact instance is the one that can expand into the status drawer.
            // Transcript live layout cannot change presentation style.
            if presentationStyle == .compact {
                requestPresentationStyle(.expanded)
            }
        } else if presentationStyle != .transcript {
            releaseSelectedPlot()
            presentRoot()
        }
    }

    private func syncSelection(from conversation: MSConversation) {
        if presentationStyle == .transcript {
            captureSelectedPlot(conversation.selectedMessage)
            return
        }
        if let message = conversation.selectedMessage, let url = message.url,
            PlotLink.plotId(from: url) != nil
        {
            captureSelectedPlot(message)
            if presentationStyle == .compact {
                requestPresentationStyle(.expanded)
            }
            return
        }
        releaseSelectedPlot()
    }

    private func captureSelectedPlot(_ message: MSMessage?) {
        guard let url = message?.url, let plotId = PlotLink.plotId(from: url) else {
            return
        }
        if pendingBindPlotId != plotId {
            lastBindKey = nil
        }
        pendingBindPlotId = plotId
        live.attach(
            plotId: plotId,
            prompt: PlotBubble.prompt(from: message) ?? PlotBubbleCache.prompt(plotId: plotId)
        )
    }

    private func releaseSelectedPlot() {
        pendingBindPlotId = nil
        lastBindKey = nil
        live.detach()
    }

    private func attemptBind() {
        guard session.isAuthenticated else {
            return
        }
        guard let plotId = pendingBindPlotId else {
            return
        }
        let conversationKey = session.conversationKey
        let localId = session.localParticipantId
        guard !conversationKey.isEmpty, !localId.isEmpty else {
            return
        }
        let bindKey = "\(plotId)|\(conversationKey)|\(localId)"
        guard bindKey != lastBindKey, !bindInFlight else {
            return
        }
        bindInFlight = true
        Task { @MainActor [weak self] in
            guard let self else {
                return
            }
            defer { self.bindInFlight = false }
            await PlotParticipants.bindMeIgnoringExpected(
                client: self.session.client,
                plotId: plotId,
                conversationKey: conversationKey,
                imessageParticipantId: localId
            )
            self.lastBindKey = bindKey
            self.live.retry()
        }
    }

    private func presentRoot() {
        let transcript = presentationStyle == .transcript || (
            isTranscriptInstance && presentationStyle != .compact && presentationStyle != .expanded
        )
        if transcript {
            isTranscriptInstance = true
            activeStyle = .transcript
            chrome.isLive = true
            chrome.iconSafe = true
            chrome.showsDrawer = false
            hostingController?.view.isHidden = true
            transcriptSlab.isHidden = false
            if let plotId = pendingBindPlotId {
                live.attach(plotId: plotId)
            }
            syncTranscriptSlab()
            applySafeArea()
            syncChrome()
            return
        }
        isTranscriptInstance = false
        hostingController?.view.isHidden = false
        transcriptSlab.isHidden = true
        let plotId = pendingBindPlotId
        let hasPlot = plotId != nil
        let isDrawer = activeStyle == .expanded && hasPlot
        let isLive = hasPlot
        chrome.isLive = isLive
        chrome.iconSafe = false
        chrome.showsDrawer = isDrawer
        if let plotId, isLive {
            live.attach(plotId: plotId)
        }
        applyRoot()
        applySafeArea()
        syncChrome()
    }

    private func syncTranscriptSlab() {
        transcriptSlab.apply(
            kind: live.kind,
            statusWord: live.statusWord,
            payload: live.payload,
            payloadIsTime: live.payloadIsTime
        )
        view.backgroundColor = live.kind.fill.uiColor
    }

    private func applySafeArea() {
        // Compact toast has no spare height — applying the system safe area
        // zeros the SwiftUI content and iMessage shows a blank gray bar.
        // Expanded keeps the grabber inset. Transcript is full-bleed.
        switch presentationStyle {
        case .expanded:
            hostingController?.safeAreaRegions = .all
        default:
            hostingController?.safeAreaRegions = SafeAreaRegions()
        }
    }

    private func makeRootView() -> MessagesRootView {
        MessagesRootView(
            session: session,
            live: live,
            chrome: chrome,
            onPlot: { [weak self] in self?.sendPlot() },
            onNeedExpanded: { [weak self] in
                self?.requestPresentationStyle(.expanded)
            },
            onOpenInApp: { [weak self] in self?.openInApp() },
            onExpand: { [weak self] in
                self?.requestPresentationStyle(.expanded)
            }
        )
    }

    private func applyRoot() {
        hostingController?.rootView = makeRootView()
    }

    private func syncChrome() {
        let fill: UIColor
        if chrome.showsDrawer {
            fill = Signal.UI.ink
        } else if chrome.isLive {
            fill = live.kind.fill.uiColor
        } else {
            fill = Signal.UI.ink
        }
        view.backgroundColor = fill
        hostingController?.view.backgroundColor = fill
        if activeStyle == .transcript {
            invalidateMessageTintColor()
        }
    }
}

@MainActor
@Observable
final class MessagesChrome {
    var isLive = false
    var iconSafe = false
    var showsDrawer = false
}

struct MessagesRootView: View {
    @Bindable var session: ComposeSession
    @Bindable var live: PlotLiveSession
    @Bindable var chrome: MessagesChrome
    var onPlot: () -> Void
    var onNeedExpanded: () -> Void
    var onOpenInApp: () -> Void
    var onExpand: () -> Void

    var body: some View {
        if chrome.isLive {
            PlotLiveView(
                live: live,
                iconSafe: chrome.iconSafe,
                showsDrawer: chrome.showsDrawer,
                onOpenInApp: onOpenInApp,
                onExpand: onExpand
            )
        } else {
            ComposeView(
                session: session,
                onPlot: onPlot,
                onNeedExpanded: onNeedExpanded
            )
        }
    }
}
