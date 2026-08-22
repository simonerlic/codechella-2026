import ConvexMobile
import PhotosUI
import SwiftUI
import UIKit

/// IMP tab: persona, vibe, calendar, standing blocks. Plot threads live on PLOTS.
struct ImpTabView: View {
    var personaSeed: String

    @Environment(SessionController.self) private var session
    @State private var persona = ""
    @State private var displayName = ""
    @State private var selected: Set<VibeTag> = []
    @State private var standing: [StandingBlock] = []
    @State private var draftDays: Set<Int> = [1, 2, 3, 4, 5]
    @State private var draftStartHour = 17
    @State private var draftEndHour = 24
    @State private var error: String?
    @State private var briefSummary: String?
    @State private var rebuilding = false
    @State private var showManual = false
    @State private var personaSaveTask: Task<Void, Never>?
    @State private var nameSaveTask: Task<Void, Never>?
    @State private var photoItem: PhotosPickerItem?
    @State private var uploadingPhoto = false

    init(personaSeed: String) {
        self.personaSeed = personaSeed
        _persona = State(initialValue: personaSeed)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Signal.Space.gutter) {
                Text("IMP")
                    .signalStyle(.displayL)
                    .foregroundStyle(Signal.paper)
                    .padding(.horizontal, Signal.Space.pad)
                    .padding(.top, Signal.Space.pad)

                section("YOU")
                inkCaption("apple sends a name once. edit if it's wrong.")
                youRow

                section("PERSONA")
                FieldSlab(
                    text: $persona,
                    placeholder: "blunt, hates brunch, will walk"
                )

                section("VIBE")
                vibeGrid

                section("CALENDAR")
                calendarSlab
                if rebuilding {
                    workingSlab
                } else {
                    BlockButton("REBUILD BRIEF", fill: .lime) {
                        Task { await rebuildBrief() }
                    }
                }
                if let briefSummary, !briefSummary.isEmpty {
                    paperBody(briefSummary)
                }

                section("STANDING")
                inkCaption("blocked even when the calendar is empty.")
                standingList
                standingEditor

                if let error, !error.isEmpty {
                    Text(error)
                        .signalStyle(.body)
                        .foregroundStyle(Signal.paper)
                        .padding(Signal.Space.pad)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.bottom, Signal.Space.pad)
        }
        .scrollEdgeEffectHidden(true)
        .scrollIndicators(.hidden)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Signal.ink)
        .clipShape(Rectangle())
        .preferredColorScheme(.dark)
        .onAppear { seedFromSession() }
        .onChange(of: session.me?.id) { _, _ in
            seedFromSession()
        }
        .onChange(of: session.me?.standingBusy) { _, _ in
            seedFromSession()
        }
        .onChange(of: persona) { _, _ in
            schedulePersonaSave()
        }
        .onChange(of: displayName) { _, _ in
            scheduleNameSave()
        }
        .onChange(of: photoItem) { _, item in
            guard let item else {
                return
            }
            Task { await uploadPhoto(item) }
        }
        .onDisappear {
            personaSaveTask?.cancel()
            nameSaveTask?.cancel()
        }
        .fullScreenCover(isPresented: $showManual) {
            manualCover
        }
    }

    private func section(_ title: String) -> some View {
        Text(title)
            .signalStyle(.label)
            .foregroundStyle(Signal.paper)
            .padding(.horizontal, Signal.Space.pad)
            .padding(.top, Signal.Space.pad)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var youRow: some View {
        HStack(spacing: 0) {
            PhotosPicker(selection: $photoItem, matching: .images) {
                youPhoto
            }
            .buttonStyle(SignalRawButtonStyle())
            FieldSlab(
                text: $displayName,
                placeholder: "your name"
            )
        }
        .clipShape(Rectangle())
    }

    @ViewBuilder
    private var youPhoto: some View {
        ZStack {
            youPhotoFill
            if uploadingPhoto {
                Rectangle().fill(Signal.ink.opacity(0.4))
            }
        }
        .frame(width: Signal.Space.blockH, height: Signal.Space.blockH)
        .clipShape(Rectangle())
        .contentShape(Rectangle())
        .accessibilityLabel("photo")
    }

    @ViewBuilder
    private var youPhotoFill: some View {
        if let urlString = session.me?.imageUrl, let url = URL(string: urlString) {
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
                    youInitial
                }
            }
        } else {
            youInitial
        }
    }

    private var youInitial: some View {
        ZStack {
            youFill.color
            Text(youGlyph)
                .signalStyle(.label)
                .foregroundStyle(youFill.typeColor)
        }
    }

    private var youFill: Signal.Fill {
        switch session.me?.avatarColor {
        case "lime": .lime
        case "hot": .hot
        default: .blue
        }
    }

    private var youGlyph: String {
        let name = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        if let first = name.first, name.lowercased() != "friend" {
            return String(first)
        }
        return "Y"
    }

    private var vibeGrid: some View {
        LazyVGrid(
            columns: [
                GridItem(.flexible(), spacing: Signal.Space.gutter),
                GridItem(.flexible(), spacing: Signal.Space.gutter),
            ],
            spacing: Signal.Space.gutter
        ) {
            ForEach(VibeTag.allCases) { tag in
                vibeSlab(tag)
            }
        }
    }

    private func vibeSlab(_ tag: VibeTag) -> some View {
        let on = selected.contains(tag)
        return Button {
            toggle(tag)
        } label: {
            Text(tag.rawValue)
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
                .padding(.horizontal, Signal.Space.pad)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH)
                .background(on ? Signal.lime : Signal.paper)
                .clipShape(Rectangle())
                .contentShape(Rectangle())
        }
        .buttonStyle(SignalRawButtonStyle())
        .animation(Signal.Motion.easeOut, value: on)
    }

    private var calendarSlab: some View {
        Text(DeviceImp.isCalendarGranted ? "granted" : "denied")
            .signalStyle(.body)
            .foregroundStyle(Signal.ink)
            .padding(Signal.Space.pad)
            .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, alignment: .leading)
            .background(Signal.paper)
            .clipShape(Rectangle())
    }

    private var workingSlab: some View {
        Text("your imp is reading your week.")
            .signalStyle(.body)
            .foregroundStyle(Signal.ink)
            .padding(Signal.Space.pad)
            .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, alignment: .leading)
            .background(Signal.lime)
            .clipShape(Rectangle())
    }

    private func paperBody(_ text: String) -> some View {
        Text(text)
            .signalStyle(.body)
            .foregroundStyle(Signal.ink)
            .padding(Signal.Space.pad)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Signal.paper)
            .clipShape(Rectangle())
    }

    /// Type on ink. Not a slab — paper slabs are controls.
    private func inkCaption(_ text: String) -> some View {
        Text(text)
            .signalStyle(.body)
            .foregroundStyle(Signal.paper)
            .padding(.horizontal, Signal.Space.pad)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var standingList: some View {
        if standing.isEmpty {
            inkCaption("none yet. weekdays 5P–12A is a common one.")
        } else {
            ForEach(Array(standing.enumerated()), id: \.offset) { index, block in
                Grid(alignment: .leading, horizontalSpacing: 0, verticalSpacing: 0) {
                    GridRow {
                        Text(StandingTime.label(block))
                            .signalStyle(.title)
                            .foregroundStyle(Signal.ink)
                            .padding(Signal.Space.pad)
                            .frame(
                                maxWidth: .infinity,
                                minHeight: Signal.Space.blockH,
                                maxHeight: .infinity,
                                alignment: .leading
                            )
                            .background(Signal.paper)
                        Button {
                            removeStanding(at: index)
                        } label: {
                            Text("REMOVE")
                                .signalStyle(.label)
                                .foregroundStyle(Signal.paper)
                                .padding(.horizontal, Signal.Space.pad)
                                .frame(maxHeight: .infinity)
                                .background(Signal.ink)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(SignalRawButtonStyle())
                    }
                }
                .clipShape(Rectangle())
            }
        }
    }

    private var standingEditor: some View {
        VStack(alignment: .leading, spacing: Signal.Space.gutter) {
            dayRow
            hourRow(title: "FROM", hour: $draftStartHour, range: 0...23)
            hourRow(title: "TO", hour: $draftEndHour, range: 1...24)
            BlockButton("ADD BLOCK", fill: .lime) {
                addStanding()
            }
        }
    }

    private var dayRow: some View {
        HStack(spacing: 0) {
            ForEach(StandingTime.uiDays, id: \.self) { day in
                let on = draftDays.contains(day)
                Button {
                    if on {
                        if draftDays.count > 1 {
                            draftDays.remove(day)
                        }
                    } else {
                        draftDays.insert(day)
                    }
                } label: {
                    Text(StandingTime.dayChip(day))
                        .signalStyle(.label)
                        .foregroundStyle(Signal.ink)
                        .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH)
                        .background(on ? Signal.lime : Signal.paper)
                        .contentShape(Rectangle())
                }
                .buttonStyle(SignalRawButtonStyle())
                .accessibilityLabel(StandingTime.dayWord(day))
            }
        }
        .clipShape(Rectangle())
    }

    private func hourRow(title: String, hour: Binding<Int>, range: ClosedRange<Int>) -> some View {
        HStack(spacing: 0) {
            Text(title)
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
                .padding(.horizontal, Signal.Space.pad)
                .frame(width: 88, height: Signal.Space.blockH, alignment: .leading)
                .background(Signal.paper)
            Text(StandingTime.hourToken(hour.wrappedValue))
                .signalStyle(.title)
                .foregroundStyle(Signal.ink)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH)
                .background(Signal.lime)
            Button {
                hour.wrappedValue = max(range.lowerBound, hour.wrappedValue - 1)
            } label: {
                Text("−")
                    .signalStyle(.title)
                    .foregroundStyle(Signal.paper)
                    .frame(width: Signal.Space.blockH, height: Signal.Space.blockH)
                    .background(Signal.ink)
                    .contentShape(Rectangle())
            }
            .buttonStyle(SignalRawButtonStyle())
            Button {
                hour.wrappedValue = min(range.upperBound, hour.wrappedValue + 1)
            } label: {
                Text("+")
                    .signalStyle(.title)
                    .foregroundStyle(Signal.ink)
                    .frame(width: Signal.Space.blockH, height: Signal.Space.blockH)
                    .background(Signal.paper)
                    .contentShape(Rectangle())
            }
            .buttonStyle(SignalRawButtonStyle())
        }
        .clipShape(Rectangle())
    }

    private var manualCover: some View {
        VStack(spacing: 0) {
            Button {
                showManual = false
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
            ManualBriefGrid(
                client: session.client,
                vibeTags: selectedRaw,
                submitTitle: "SAVE",
                onSaved: { showManual = false }
            )
        }
        .background(Signal.ink.ignoresSafeArea())
        .clipShape(Rectangle())
        .preferredColorScheme(.dark)
    }

    private var selectedRaw: [String] {
        VibeTag.allCases.filter { selected.contains($0) }.map(\.rawValue)
    }

    private func seedFromSession() {
        if persona.isEmpty {
            persona = session.me?.impPersona ?? personaSeed
        }
        if displayName.isEmpty {
            let fromMe = session.me?.displayName
                ?? AppleDisplayNameCache.stored
                ?? ""
            displayName = fromMe.lowercased() == "friend" ? "" : fromMe
        }
        if selected.isEmpty {
            selected = Set((session.me?.vibeTags ?? []).compactMap(VibeTag.init(rawValue:)))
        }
        if let blocks = session.me?.standingBusy {
            standing = blocks
        }
    }

    private func addStanding() {
        let days = StandingTime.uiDays.filter { draftDays.contains($0) }
        guard !days.isEmpty else {
            error = "pick at least one day."
            return
        }
        let startMin = draftStartHour * 60
        let endMin = draftEndHour * 60
        guard startMin != endMin else {
            error = "start and end need to differ."
            return
        }
        var next = standing
        next.append(StandingBlock(days: days, startMin: startMin, endMin: endMin))
        if next.count > 8 {
            error = "eight standing blocks is the cap."
            return
        }
        standing = next
        error = nil
        Task { await persistStanding() }
    }

    private func removeStanding(at index: Int) {
        guard standing.indices.contains(index) else {
            return
        }
        standing.remove(at: index)
        Task { await persistStanding() }
    }

    private func persistStanding() async {
        do {
            try await session.updateImp(standingBusy: standing)
            error = nil
        } catch {
            self.error = "standing did not save."
        }
    }

    private func toggle(_ tag: VibeTag) {
        error = nil
        if selected.contains(tag) {
            if selected.count == 1 {
                error = "pick at least one vibe."
                return
            }
            selected.remove(tag)
        } else {
            selected.insert(tag)
        }
        Task { await persistVibes() }
    }

    private func scheduleNameSave() {
        nameSaveTask?.cancel()
        nameSaveTask = Task {
            try? await Task.sleep(nanoseconds: 500_000_000)
            guard !Task.isCancelled else {
                return
            }
            await persistName()
        }
    }

    private func persistName() async {
        let next = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !next.isEmpty else {
            return
        }
        guard next != (session.me?.displayName ?? "") else {
            return
        }
        do {
            try await session.updateImp(displayName: next)
            error = nil
        } catch {
            self.error = "name did not save."
        }
    }

    private func uploadPhoto(_ item: PhotosPickerItem) async {
        guard !uploadingPhoto else {
            return
        }
        uploadingPhoto = true
        error = nil
        defer { uploadingPhoto = false }
        do {
            guard let data = try await item.loadTransferable(type: Data.self),
                  let image = UIImage(data: data),
                  let jpeg = AvatarImage.squareJpeg(image)
            else {
                error = "photo did not load."
                return
            }
            try await session.uploadAvatar(jpeg: jpeg)
        } catch {
            self.error = "photo did not save."
        }
    }

    private func schedulePersonaSave() {
        personaSaveTask?.cancel()
        personaSaveTask = Task {
            try? await Task.sleep(nanoseconds: 500_000_000)
            guard !Task.isCancelled else {
                return
            }
            await persistPersona()
        }
    }

    private func persistPersona() async {
        let next = persona
        guard next != (session.me?.impPersona ?? "") else {
            return
        }
        do {
            try await session.updateImp(persona: next)
        } catch {
            self.error = "imp did not save."
        }
    }

    private func persistVibes() async {
        do {
            try await session.updateImp(vibeTags: selectedRaw)
        } catch {
            self.error = "imp did not save."
        }
    }

    private func rebuildBrief() async {
        guard !rebuilding else {
            return
        }
        rebuilding = true
        error = nil
        defer { rebuilding = false }
        await persistPersona()
        if DeviceImp.canRun {
            do {
                let produced = try await DeviceImp.produce(
                    DeviceImpRequest(
                        persona: persona,
                        vibeTags: selectedRaw,
                        shareEventNames: session.me?.shareEventNames ?? false
                    )
                )
                _ = try await Briefs.upsert(
                    client: session.client,
                    windowStart: produced.windowStart,
                    windowEnd: produced.windowEnd,
                    busy: produced.busy.map(\.asBrief),
                    free: produced.free.map(\.asBrief),
                    noMornings: produced.noMornings,
                    notes: produced.notes,
                    vibeTags: produced.vibeTags,
                    source: produced.source
                )
                briefSummary = produced.summary
                return
            } catch {
                briefSummary = nil
            }
        }
        if !DeviceImp.isCalendarGranted {
            error = "calendar is off. using the manual grid."
        }
        showManual = true
    }
}

private enum AvatarImage {
    static func squareJpeg(_ image: UIImage, side: CGFloat = 256) -> Data? {
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: side, height: side))
        let drawn = renderer.image { _ in
            let scale = max(side / max(image.size.width, 1), side / max(image.size.height, 1))
            let width = image.size.width * scale
            let height = image.size.height * scale
            image.draw(
                in: CGRect(
                    x: (side - width) / 2,
                    y: (side - height) / 2,
                    width: width,
                    height: height
                )
            )
        }
        return drawn.jpegData(compressionQuality: 0.7)
    }
}

private enum StandingTime {
    static let uiDays = [1, 2, 3, 4, 5, 6, 0]
    private static let words = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]

    static func dayWord(_ day: Int) -> String {
        guard words.indices.contains(day) else {
            return "?"
        }
        return words[day]
    }

    /// One-row chips: M T W TH F S SU. TH/SU so Tuesday and Saturday stay unique.
    static func dayChip(_ day: Int) -> String {
        let chips = ["SU", "M", "T", "W", "TH", "F", "S"]
        guard chips.indices.contains(day) else {
            return "?"
        }
        return chips[day]
    }

    static func label(_ block: StandingBlock) -> String {
        "\(dayPhrase(block.days)) \(hourToken(block.startMin / 60))–\(hourToken(block.endMin / 60))"
    }

    static func dayPhrase(_ days: [Int]) -> String {
        let set = Set(days)
        if set == Set([1, 2, 3, 4, 5]) {
            return "WEEKDAYS"
        }
        if set == Set([0, 6]) {
            return "WEEKENDS"
        }
        return uiDays.filter { set.contains($0) }.map { words[$0] }.joined(separator: " ")
    }

    static func hourToken(_ hour: Int) -> String {
        let wrapped = hour == 24 ? 0 : hour
        let suffix = wrapped >= 12 ? "P" : "A"
        var hour12 = wrapped % 12
        if hour12 == 0 {
            hour12 = 12
        }
        return "\(hour12)\(suffix)"
    }
}

// MARK: - Models

struct ImpPlot: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let prompt: String
    let title: String?
    let status: String
    let createdAt: Double
    let lockedSlot: ImpSlot?
    let threadId: String?

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case prompt
        case title
        case status
        case createdAt
        case lockedSlot
        case threadId
    }

    var displayTitle: String {
        let raw = (title ?? prompt).trimmingCharacters(in: .whitespacesAndNewlines)
        if raw.isEmpty {
            return "plot"
        }
        return raw
    }

    var statusWord: String {
        switch status {
        case "locked": "LOCKED"
        case "cancelled": "CANCELLED"
        default: "PLOTTING"
        }
    }

    var metaLine: String? {
        guard status == "locked", let lockedSlot else {
            return nil
        }
        return ImpThreadMap.slotLabel(lockedSlot.start)
    }

    static func == (lhs: ImpPlot, rhs: ImpPlot) -> Bool {
        lhs.id == rhs.id
    }

    func hash(into hasher: inout Hasher) {
        hasher.combine(id)
    }
}

struct ImpSlot: Decodable, Hashable, Sendable {
    var start: Double
    var end: Double
}

struct ImpThreadPage: Decodable, Sendable {
    var threadId: String?
    var messages: [ImpThreadMessage]
}

struct ImpThreadMessage: Decodable, Identifiable, Sendable {
    let id: String
    let role: String
    let text: String
    let agentName: String?
    let createdAt: Double
    let order: Double?
}

private enum ImpThreadMap {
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

    static func slotLabel(_ startMs: Double) -> String {
        let date = Date(timeIntervalSince1970: startMs / 1000)
        let day = weekdayFormatter.string(from: date).uppercased()
        return "\(day) \(hourToken(date))"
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
