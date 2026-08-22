import Combine
import ConvexMobile
import SwiftUI

/// Plot detail: BACK header, status, people, ImpTranscript. CANCEL PLOT is a bottom action.
struct PlotDetailView: View {
    var plotId: String

    @Environment(SessionController.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var plot: PlotDoc?
    @State private var people: [PlotPerson] = []
    @State private var page = ImpThreadPage(threadId: nil, messages: [])
    @State private var error: String?
    @State private var acting = false
    @State private var placeDraft = ""
    @State private var didSeedPlace = false
    @State private var placeSaveTask: Task<Void, Never>?
    @State private var plotCancellable: AnyCancellable?
    @State private var peopleCancellable: AnyCancellable?
    @State private var threadCancellable: AnyCancellable?

    var body: some View {
        VStack(spacing: 0) {
            header
            if let error, !error.isEmpty {
                Text(error)
                    .signalStyle(.body)
                    .foregroundStyle(Signal.paper)
                    .padding(Signal.Space.pad)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    statusBlock
                    placeBlock
                    peopleBlock
                    threadBlock
                }
            }
            .scrollEdgeEffectHidden(true)
            .scrollIndicators(.hidden)
            actions
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Signal.ink)
        .clipShape(Rectangle())
        .navigationBarBackButtonHidden(true)
        .toolbar(.hidden, for: .navigationBar)
        .preferredColorScheme(.dark)
        .task { subscribe() }
        .onChange(of: placeDraft) { _, _ in
            schedulePlaceSave()
        }
        .onDisappear {
            placeSaveTask?.cancel()
            plotCancellable?.cancel()
            peopleCancellable?.cancel()
            threadCancellable?.cancel()
        }
    }

    private var header: some View {
        Button {
            dismiss()
        } label: {
            Text("BACK")
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
                .padding(.horizontal, Signal.Space.pad)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, alignment: .leading)
                .background(Signal.paper)
                .contentShape(Rectangle())
        }
        .buttonStyle(SignalRawButtonStyle())
        .background(Signal.paper.ignoresSafeArea(edges: .top))
    }

    @ViewBuilder
    private var statusBlock: some View {
        if let plot {
            switch plot.status {
            case "locked":
                if let slot = plot.lockedSlot {
                    StatusSlab(
                        kind: .locked,
                        payload: PlotTime.monumental(slot.start),
                        payloadStyle: .displayXL,
                        meta: plot.displayTitle
                    )
                } else {
                    StatusSlab(kind: .locked, payload: plot.displayTitle)
                }
            case "cancelled":
                StatusSlab(kind: .cancelled, payload: plot.displayTitle)
            default:
                StatusSlab(
                    kind: .plotting,
                    payload: plot.displayTitle,
                    meta: plot.proposedSlot.map { PlotTime.monumental($0.start) }
                )
            }
        }
    }

    @ViewBuilder
    private var placeBlock: some View {
        if isCreator && isPlotting {
            section("WHERE")
            FieldSlab(
                text: $placeDraft,
                placeholder: "dolores park, or skip"
            )
        } else if let place = plot?.place, !place.isEmpty {
            section("WHERE")
            Text(place)
                .signalStyle(.body)
                .foregroundStyle(Signal.ink)
                .padding(Signal.Space.pad)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, alignment: .leading)
                .background(Signal.paper)
                .clipShape(Rectangle())
        }
    }

    @ViewBuilder
    private var peopleBlock: some View {
        if !people.isEmpty {
            section("PEOPLE")
            participantRow
            if people.contains(where: { !$0.isBound }) {
                Text("? has not opened the app yet.")
                    .signalStyle(.body)
                    .foregroundStyle(Signal.paper)
                    .padding(.horizontal, Signal.Space.pad)
                    .padding(.vertical, Signal.Space.pad)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private func section(_ title: String) -> some View {
        Text(title)
            .signalStyle(.label)
            .foregroundStyle(Signal.paper)
            .padding(.horizontal, Signal.Space.pad)
            .padding(.top, Signal.Space.pad)
            .padding(.bottom, Signal.Space.gutter)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var participantRow: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 0) {
                ForEach(people) { person in
                    participantSquare(person)
                }
            }
        }
        .scrollEdgeEffectHidden(true)
        .scrollIndicators(.hidden)
        .frame(height: Signal.Space.blockH + 24)
    }

    private func participantSquare(_ person: PlotPerson) -> some View {
        let fill = person.fill
        let isYou = person.userId != nil && person.userId == session.me?.id
        return VStack(spacing: 0) {
            ZStack {
                Rectangle().fill(fill.color)
                if let urlString = person.imageUrl, let url = URL(string: urlString) {
                    AsyncImage(url: url) { phase in
                        switch phase {
                        case .success(let image):
                            image
                                .resizable()
                                .scaledToFill()
                                .frame(
                                    width: Signal.Space.blockH,
                                    height: Signal.Space.blockH
                                )
                        default:
                            Text(person.glyph)
                                .signalStyle(.label)
                                .foregroundStyle(fill.typeColor)
                        }
                    }
                } else {
                    Text(person.glyph)
                        .signalStyle(.label)
                        .foregroundStyle(fill.typeColor)
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                }
            }
            .frame(width: Signal.Space.blockH, height: Signal.Space.blockH)
            .clipped()
            Text(person.shortName(isYou: isYou))
                .signalStyle(.label)
                .foregroundStyle(Signal.paper)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .frame(width: Signal.Space.blockH, height: 24)
        }
        .clipShape(Rectangle())
        .contentShape(Rectangle())
        .accessibilityLabel(person.accessibilityName)
    }

    @ViewBuilder
    private var threadBlock: some View {
        if lines.isEmpty {
            Text("your imp has not spoken yet.")
                .signalStyle(.body)
                .foregroundStyle(Signal.ink)
                .padding(Signal.Space.pad)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Signal.paper)
                .clipShape(Rectangle())
        } else {
            ImpTranscript(lines: lines, onInkScreen: true)
        }
    }

    @ViewBuilder
    private var actions: some View {
        if showsRsvpPair || showsAgree || showsDecline || showsShare || showsCancel || showsOut {
            VStack(spacing: Signal.Space.gutter) {
                if showsOut {
                    Text("you're out.")
                        .signalStyle(.body)
                        .foregroundStyle(Signal.ink)
                        .padding(Signal.Space.pad)
                        .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, alignment: .leading)
                        .background(Signal.paper)
                        .clipShape(Rectangle())
                } else if showsRsvpPair {
                    HStack(spacing: 0) {
                        BlockButton("AGREE", fill: .hot) {
                            Task { await setRsvp("agreed") }
                        }
                        BlockButton("DECLINE", fill: .ink) {
                            Task { await setRsvp("declined") }
                        }
                    }
                } else if showsAgree {
                    BlockButton("AGREE", fill: .hot) {
                        Task { await setRsvp("agreed") }
                    }
                } else if showsDecline {
                    BlockButton("DECLINE", fill: .hot) {
                        Task { await setRsvp("declined") }
                    }
                } else if showsShare, let text = shareText {
                    ShareLink(item: text) {
                        Text("SHARE")
                            .signalStyle(.label)
                            .foregroundStyle(Signal.ink)
                            .frame(
                                maxWidth: .infinity,
                                minHeight: Signal.Space.blockH,
                                maxHeight: Signal.Space.blockH
                            )
                            .background(Signal.lime)
                            .clipShape(Rectangle())
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(SignalRawButtonStyle())
                }
                if showsCancel {
                    BlockButton("CANCEL PLOT", fill: .hot) {
                        Task { await cancelPlot() }
                    }
                }
            }
        }
    }

    private var isPlotting: Bool { plot?.status == "plotting" }
    private var hasProposedSlot: Bool { plot?.proposedSlot != nil }
    private var isCreator: Bool {
        guard let createdBy = plot?.createdBy, let me = session.me?.id else {
            return false
        }
        return createdBy == me
    }

    private var myRsvp: String? {
        guard let me = session.me?.id else {
            return nil
        }
        return people.first { $0.userId == me }?.rsvp
    }

    private var hasDeclined: Bool { myRsvp == "declined" }
    private var hasAgreed: Bool { myRsvp == "agreed" }

    private var showsAgree: Bool {
        isPlotting && hasProposedSlot && !hasDeclined && !hasAgreed
    }

    private var showsDecline: Bool {
        isPlotting && !isCreator && !hasDeclined
    }

    private var showsRsvpPair: Bool { showsAgree && showsDecline }
    private var showsOut: Bool { isPlotting && hasDeclined && !isCreator }
    private var showsShare: Bool { plot?.status == "locked" && shareText != nil }
    private var showsCancel: Bool { isCreator && isPlotting }

    private var lines: [ImpTranscript.Line] {
        PlotThreadMap.lines(from: page.messages)
    }

    private var shareText: String? {
        guard let plot, let slot = plot.lockedSlot else {
            return nil
        }
        var parts = [plot.displayTitle, PlotTime.monumental(slot.start)]
        if let activity = plot.lockedActivity, !activity.isEmpty {
            parts.insert(activity, at: 1)
        }
        if let place = plot.place, !place.isEmpty {
            parts.append(place)
        }
        return parts.joined(separator: " · ")
    }

    private func subscribe() {
        plotCancellable?.cancel()
        peopleCancellable?.cancel()
        threadCancellable?.cancel()
        let id = plotId
        plotCancellable = session.client
            .subscribe(
                to: "plots:get",
                with: ["plotId": id],
                yielding: PlotDoc.self
            )
            .receive(on: DispatchQueue.main)
            .sink(
                receiveCompletion: { completion in
                    if case .failure = completion {
                        error = "could not load plot."
                    }
                },
                receiveValue: { plot in
                    self.plot = plot
                    if !didSeedPlace {
                        placeDraft = plot.place ?? ""
                        didSeedPlace = true
                    } else if plot.createdBy != session.me?.id {
                        placeDraft = plot.place ?? ""
                    }
                    error = nil
                }
            )
        peopleCancellable = session.client
            .subscribe(
                to: "plotParticipants:listForPlot",
                with: ["plotId": id],
                yielding: [PlotPerson].self
            )
            .receive(on: DispatchQueue.main)
            .sink(
                receiveCompletion: { _ in },
                receiveValue: { people in
                    self.people = people
                }
            )
        threadCancellable = session.client
            .subscribe(
                to: "convoy:listThread",
                with: ["plotId": id],
                yielding: ImpThreadPage.self
            )
            .receive(on: DispatchQueue.main)
            .sink(
                receiveCompletion: { completion in
                    if case .failure = completion {
                        error = "could not load thread."
                    }
                },
                receiveValue: { page in
                    self.page = page
                }
            )
    }

    private func setRsvp(_ rsvp: String) async {
        guard !acting else {
            return
        }
        acting = true
        defer { acting = false }
        do {
            try await PlotParticipants.setRsvp(
                client: session.client,
                plotId: plotId,
                rsvp: rsvp
            )
            error = nil
        } catch {
            self.error = rsvp == "agreed" ? "could not agree." : "could not decline."
        }
    }

    private func schedulePlaceSave() {
        guard isCreator, isPlotting, didSeedPlace else {
            return
        }
        let next = placeDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        let current = (plot?.place ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard next != current else {
            return
        }
        placeSaveTask?.cancel()
        placeSaveTask = Task {
            try? await Task.sleep(nanoseconds: 500_000_000)
            guard !Task.isCancelled else {
                return
            }
            await persistPlace()
        }
    }

    private func persistPlace() async {
        let next = placeDraft
        do {
            try await session.client.mutation(
                "plots:setPlace",
                with: ["plotId": plotId, "place": next]
            )
            error = nil
        } catch {
            self.error = "place did not save."
        }
    }

    private func cancelPlot() async {
        guard !acting else {
            return
        }
        acting = true
        defer { acting = false }
        do {
            try await session.client.mutation(
                "plots:cancel",
                with: ["plotId": plotId]
            )
            error = nil
        } catch {
            self.error = "could not cancel."
        }
    }
}

// MARK: - Models

struct PlotDoc: Decodable, Sendable {
    let id: String
    let prompt: String
    let title: String?
    let status: String
    let createdBy: String
    let proposedSlot: ImpSlot?
    let lockedSlot: ImpSlot?
    let lockedActivity: String?
    let place: String?
    let threadId: String?
    let createdAt: Double

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case prompt
        case title
        case status
        case createdBy
        case proposedSlot
        case lockedSlot
        case lockedActivity
        case place
        case threadId
        case createdAt
    }

    var displayTitle: String {
        let raw = (title ?? prompt).trimmingCharacters(in: .whitespacesAndNewlines)
        if raw.isEmpty {
            return "plot"
        }
        return raw
    }
}

struct PlotPerson: Decodable, Identifiable, Sendable {
    let id: String
    let userId: String?
    let rsvp: String
    let displayName: String?
    let avatarColor: String?
    let imageUrl: String?

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case userId
        case rsvp
        case displayName
        case avatarColor
        case imageUrl
    }

    var isBound: Bool { userId != nil }

    var glyph: String {
        if !isBound {
            return "?"
        }
        let name = (displayName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard let first = name.first else {
            return "?"
        }
        return String(first)
    }

    var fill: Signal.Fill {
        if !isBound {
            return .ink
        }
        switch avatarColor {
        case "lime":
            return .lime
        case "hot":
            return .hot
        default:
            return .blue
        }
    }

    var accessibilityName: String {
        if !isBound {
            return "unbound"
        }
        let name = (displayName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? "friend" : name
    }

    func shortName(isYou: Bool) -> String {
        if !isBound {
            return "?"
        }
        let name = (displayName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty || name.lowercased() == "friend" {
            return isYou ? "YOU" : "FRIEND"
        }
        return name.split(separator: " ").first.map(String.init) ?? name
    }
}

enum PlotTime {
    static func monumental(_ startMs: Double) -> String {
        let date = Date(timeIntervalSince1970: startMs / 1000)
        let day = weekdayFormatter.string(from: date).uppercased()
        return "\(day) \(hourToken(date))"
    }

    private static func hourToken(_ date: Date) -> String {
        let hour = Calendar.current.component(.hour, from: date)
        let minute = Calendar.current.component(.minute, from: date)
        let suffix = hour >= 12 ? "P" : "A"
        var hour12 = hour % 12
        if hour12 == 0 {
            hour12 = 12
        }
        if minute == 0 {
            return "\(hour12)\(suffix)"
        }
        return "\(hour12):\(String(format: "%02d", minute))\(suffix)"
    }

    private static let weekdayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "EEE"
        return formatter
    }()
}

private enum PlotThreadMap {
    static func lines(from messages: [ImpThreadMessage]) -> [ImpTranscript.Line] {
        var out: [ImpTranscript.Line] = []
        var lastDay: String?
        for message in messages {
            let text = message.text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else {
                continue
            }
            let day = dayLabel(message.createdAt)
            if !day.isEmpty, day != lastDay {
                out.append(.dayBreak(id: "day-\(message.id)", text: day))
                lastDay = day
            }
            if isTool(message) {
                out.append(.tool(id: message.id, text: toolText(message, text: text)))
            } else {
                out.append(
                    .message(
                        id: message.id,
                        speaker: speaker(message),
                        body: text
                    )
                )
            }
        }
        return out
    }

    private static func isTool(_ message: ImpThreadMessage) -> Bool {
        if message.role == "system" {
            return true
        }
        let name = (message.agentName ?? "").lowercased()
        if name == "solver" || name == "system" {
            return true
        }
        let text = message.text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return text.hasPrefix("solver:") || text.hasPrefix("solver ")
    }

    private static func toolText(_ message: ImpThreadMessage, text: String) -> String {
        let name = (message.agentName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if name.lowercased() == "solver", !text.lowercased().hasPrefix("solver") {
            return "solver: \(text)"
        }
        return text
    }

    private static func speaker(_ message: ImpThreadMessage) -> String {
        let name = (message.agentName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty {
            return "imp"
        }
        return name
    }

    private static func dayLabel(_ createdAt: Double) -> String {
        let date = Date(timeIntervalSince1970: createdAt / 1000)
        return weekdayFormatter.string(from: date).lowercased()
    }

    private static let weekdayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "EEE"
        return formatter
    }()
}
