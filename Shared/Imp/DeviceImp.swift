import EventKit
import Foundation

#if canImport(FoundationModels)
import FoundationModels
#endif

public struct MsInterval: Equatable, Sendable {
    public var start: Double
    public var end: Double

    public init(start: Double, end: Double) {
        self.start = start
        self.end = end
    }

    public var asBrief: BriefInterval {
        BriefInterval(start: start, end: end)
    }
}

public struct DeviceImpRequest {
    public var persona: String
    public var vibeTags: [String]
    public var shareEventNames: Bool
    public var now: Date
    public var calendar: Calendar

    public init(
        persona: String,
        vibeTags: [String],
        shareEventNames: Bool,
        now: Date = Date(),
        calendar: Calendar = .current
    ) {
        self.persona = persona
        self.vibeTags = vibeTags
        self.shareEventNames = shareEventNames
        self.now = now
        self.calendar = calendar
    }
}

public struct ProducedBrief: Sendable {
    public var windowStart: Double
    public var windowEnd: Double
    public var busy: [MsInterval]
    public var free: [MsInterval]
    public var noMornings: Bool
    public var notes: String?
    public var vibeTags: [String]
    public var source: String
    public var summary: String
}

public enum DeviceImpError: Error, Equatable {
    case modelUnavailable
    case calendarDenied
    case failed
}

/// On-device Brief: EventKit intervals + Foundation Models constraints. Never attendees/locations.
public enum DeviceImp {
    public static let weekSeconds: TimeInterval = 7 * 24 * 60 * 60
    public static let plottableStartHour = 8
    public static let plottableEndHour = 21
    public static let lateEndHour = 23
    private static let maxToolLines = 100
    private static let modelTimeoutSeconds: TimeInterval = 25

    public static var isLanguageModelAvailable: Bool {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            return SystemLanguageModel.default.isAvailable
        }
        #endif
        return false
    }

    public static var isCalendarGranted: Bool {
        let status = EKEventStore.authorizationStatus(for: .event)
        switch status {
        case .fullAccess:
            return true
        case .writeOnly, .denied, .restricted, .notDetermined:
            return false
        default:
            return status.rawValue == 3
        }
    }

    public static var canRun: Bool {
        isLanguageModelAvailable && isCalendarGranted
    }

    public static func produce(_ request: DeviceImpRequest) async throws -> ProducedBrief {
        guard isCalendarGranted else {
            throw DeviceImpError.calendarDenied
        }
        guard isLanguageModelAvailable else {
            throw DeviceImpError.modelUnavailable
        }

        let windowStart = request.now
        let windowEnd = request.calendar.date(byAdding: .day, value: 7, to: windowStart)
            ?? windowStart.addingTimeInterval(weekSeconds)
        let events = loadEvents(from: windowStart, to: windowEnd)
        let busy = IntervalMath.merge(events.map(\.interval))
        let plottableEndHour = request.vibeTags.contains("late") ? lateEndHour : Self.plottableEndHour
        let plottable = IntervalMath.plottableWindows(
            from: windowStart,
            to: windowEnd,
            calendar: request.calendar,
            startHour: plottableStartHour,
            endHour: plottableEndHour
        )
        let free = IntervalMath.subtract(windows: plottable, removing: busy)
        let toolLines = toolPayload(events: events, shareEventNames: request.shareEventNames)

        let draft: ConstraintDraft
        do {
            draft = try await constrain(
                request: request,
                windowStart: windowStart,
                windowEnd: windowEnd,
                toolLines: toolLines
            )
        } catch {
            throw DeviceImpError.failed
        }

        var notes = sanitizeNotes(draft.notes)
        if !request.shareEventNames {
            notes = stripTitles(notes, titles: events.compactMap(\.title))
        }

        return ProducedBrief(
            windowStart: ms(windowStart),
            windowEnd: ms(windowEnd),
            busy: busy,
            free: free,
            noMornings: draft.noMornings,
            notes: notes,
            vibeTags: request.vibeTags,
            source: "deviceImp",
            summary: formatSummary(free, calendar: request.calendar)
        )
    }
}

extension DeviceImp {
    fileprivate struct CalendarBlock {
        var interval: MsInterval
        var title: String?
    }

    fileprivate struct ConstraintDraft: Sendable {
        var noMornings: Bool
        var notes: String
    }

    fileprivate static func loadEvents(from start: Date, to end: Date) -> [CalendarBlock] {
        let store = EKEventStore()
        let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
        let events = store.events(matching: predicate)
        var blocks: [CalendarBlock] = []
        for event in events {
            if event.status == .canceled {
                continue
            }
            if event.availability == .free {
                continue
            }
            guard let eventStart = event.startDate, let eventEnd = event.endDate, eventEnd > eventStart else {
                continue
            }
            let startMs = max(ms(eventStart), ms(start))
            let endMs = min(ms(eventEnd), ms(end))
            guard endMs > startMs else {
                continue
            }
            blocks.append(
                CalendarBlock(
                    interval: MsInterval(start: startMs, end: endMs),
                    title: event.title
                )
            )
        }
        return blocks
    }

    fileprivate static func toolPayload(events: [CalendarBlock], shareEventNames: Bool) -> String {
        if events.isEmpty {
            return "busy intervals: none"
        }
        var lines: [String] = ["busy intervals (unix ms start-end):"]
        for event in events.prefix(maxToolLines) {
            var line = "\(Int64(event.interval.start))-\(Int64(event.interval.end))"
            if shareEventNames, let title = event.title, !title.isEmpty {
                line += " | \(title)"
            }
            lines.append(line)
        }
        return lines.joined(separator: "\n")
    }

    fileprivate static func constrain(
        request: DeviceImpRequest,
        windowStart: Date,
        windowEnd: Date,
        toolLines: String
    ) async throws -> ConstraintDraft {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            return try await constrainWithModel(
                request: request,
                windowStart: windowStart,
                windowEnd: windowEnd,
                toolLines: toolLines
            )
        }
        #endif
        throw DeviceImpError.modelUnavailable
    }

    #if canImport(FoundationModels)
    @available(iOS 26.0, *)
    fileprivate static func constrainWithModel(
        request: DeviceImpRequest,
        windowStart: Date,
        windowEnd: Date,
        toolLines: String
    ) async throws -> ConstraintDraft {
        let tool = ListEventIntervalsTool(payload: toolLines)
        let vibe = request.vibeTags.joined(separator: ", ")
        let persona = request.persona.trimmingCharacters(in: .whitespacesAndNewlines)
        let instructions = """
        You are a Device Imp. Build Brief constraints only. \
        Call listEventIntervals with confirm true. \
        Never mention attendees or locations. \
        Event titles only if the tool included them. \
        Do not invent times. Do not dump a calendar. \
        noMornings is true when this person should not meet before noon.
        """
        let prompt = """
        Persona: \(persona.isEmpty ? "none" : persona)
        Vibe tags: \(vibe.isEmpty ? "none" : vibe)
        Window unix ms: \(Int64(ms(windowStart))) to \(Int64(ms(windowEnd)))
        Share event names: \(request.shareEventNames ? "yes" : "no")
        Return noMornings and a single short notes sentence.
        """
        let session = LanguageModelSession(tools: [tool], instructions: instructions)
        let content = try await withThrowingTaskGroup(of: DeviceImpDraft.self) { group in
            group.addTask {
                let response = try await session.respond(to: prompt, generating: DeviceImpDraft.self)
                return response.content
            }
            group.addTask {
                try await Task.sleep(for: .seconds(Self.modelTimeoutSeconds))
                throw DeviceImpError.failed
            }
            guard let content = try await group.next() else {
                throw DeviceImpError.failed
            }
            group.cancelAll()
            return content
        }
        return ConstraintDraft(noMornings: content.noMornings, notes: content.notes)
    }
    #endif

    fileprivate static func sanitizeNotes(_ notes: String?) -> String? {
        guard let notes else {
            return nil
        }
        let trimmed = notes
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            return nil
        }
        if trimmed.lowercased() == "none" || trimmed.lowercased() == "n/a" {
            return nil
        }
        return String(trimmed.prefix(500))
    }

    fileprivate static func stripTitles(_ notes: String?, titles: [String]) -> String? {
        guard var notes = sanitizeNotes(notes) else {
            return nil
        }
        for title in titles where title.count > 2 {
            notes = notes.replacingOccurrences(of: title, with: "", options: .caseInsensitive)
        }
        return sanitizeNotes(notes)
    }

    fileprivate static func formatSummary(_ free: [MsInterval], calendar: Calendar) -> String {
        if free.isEmpty {
            return "no free windows this week."
        }
        let parts = free.prefix(6).map { formatRange($0, calendar: calendar) }
        return parts.joined(separator: " · ")
    }

    fileprivate static func formatRange(_ interval: MsInterval, calendar: Calendar) -> String {
        let start = Date(timeIntervalSince1970: interval.start / 1000)
        let end = Date(timeIntervalSince1970: interval.end / 1000)
        let day = weekdayFormatter.string(from: start).lowercased()
        return "\(day) \(hourLabel(start, calendar: calendar))–\(hourLabel(end, calendar: calendar))"
    }

    fileprivate static func hourLabel(_ date: Date, calendar: Calendar) -> String {
        let hour = calendar.component(.hour, from: date)
        let minute = calendar.component(.minute, from: date)
        let suffix = hour >= 12 ? "p" : "a"
        var hour12 = hour % 12
        if hour12 == 0 {
            hour12 = 12
        }
        if minute == 0 {
            return "\(hour12)\(suffix)"
        }
        return "\(hour12):\(String(format: "%02d", minute))\(suffix)"
    }

    fileprivate static let weekdayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "EEE"
        return formatter
    }()

    fileprivate static func ms(_ date: Date) -> Double {
        (date.timeIntervalSince1970 * 1000).rounded()
    }
}

enum IntervalMath {
    static func merge(_ intervals: [MsInterval]) -> [MsInterval] {
        let sorted = intervals
            .filter { $0.end > $0.start }
            .sorted { a, b in a.start == b.start ? a.end < b.end : a.start < b.start }
        var out: [MsInterval] = []
        for interval in sorted {
            if var last = out.last, interval.start <= last.end {
                last.end = max(last.end, interval.end)
                out[out.count - 1] = last
            } else {
                out.append(interval)
            }
        }
        return Array(out.prefix(256))
    }

    static func plottableWindows(
        from start: Date,
        to end: Date,
        calendar: Calendar,
        startHour: Int,
        endHour: Int
    ) -> [MsInterval] {
        var out: [MsInterval] = []
        var day = calendar.startOfDay(for: start)
        var guardCount = 0
        while day < end && guardCount < 10 {
            guardCount += 1
            let dayStart = calendar.date(bySettingHour: startHour, minute: 0, second: 0, of: day) ?? day
            let dayEnd = calendar.date(bySettingHour: endHour, minute: 0, second: 0, of: day) ?? day
            let clippedStart = max(dayStart, start)
            let clippedEnd = min(dayEnd, end)
            if clippedEnd > clippedStart {
                out.append(
                    MsInterval(
                        start: (clippedStart.timeIntervalSince1970 * 1000).rounded(),
                        end: (clippedEnd.timeIntervalSince1970 * 1000).rounded()
                    )
                )
            }
            guard let next = calendar.date(byAdding: .day, value: 1, to: day) else {
                break
            }
            day = next
        }
        return out
    }

    static func subtract(windows: [MsInterval], removing busy: [MsInterval]) -> [MsInterval] {
        let blocked = merge(busy)
        var free: [MsInterval] = []
        for window in windows {
            var cursor = window.start
            for block in blocked {
                if block.end <= cursor {
                    continue
                }
                if block.start >= window.end {
                    break
                }
                let cutStart = max(block.start, window.start)
                let cutEnd = min(block.end, window.end)
                if cutStart > cursor {
                    free.append(MsInterval(start: cursor, end: cutStart))
                }
                cursor = max(cursor, cutEnd)
                if cursor >= window.end {
                    break
                }
            }
            if cursor < window.end {
                free.append(MsInterval(start: cursor, end: window.end))
            }
        }
        return merge(free)
    }
}

#if canImport(FoundationModels)
@available(iOS 26.0, *)
@Generable
struct DeviceImpDraft {
    @Guide(description: "True when this person should not be scheduled before noon.")
    var noMornings: Bool
    @Guide(description: "One short sentence. No attendees. No locations. Titles only if the tool included them.")
    var notes: String
}

@available(iOS 26.0, *)
struct ListEventIntervalsTool: Tool {
    let name = "listEventIntervals"
    let description =
        "Returns busy intervals in the brief window as unix millisecond start and end. Never attendees or locations."
    let payload: String

    @Generable
    struct Arguments {
        @Guide(description: "Pass true to list intervals in the current brief window.")
        var confirm: Bool
    }

    func call(arguments: Arguments) async throws -> String {
        _ = arguments.confirm
        return payload
    }
}
#endif
