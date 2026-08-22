import ConvexMobile
import SwiftUI

/// Manual Brief fallback grid. Tapped slabs are FREE; untapped (and overnight) are BUSY.
/// Morning 00:00–12:00, afternoon 12:00–17:00, evening 17:00–21:00, local.
/// Window is now → +7 calendar days. Free + busy cover that window so the solver can intersect.
/// `source: "manual"`. Call `briefs:upsert` (PWF-021 backend). Does not request calendar.
struct ManualBriefGrid: View {
    var client: ConvexClient
    var vibeTags: [String]
    var submitTitle: String
    var onSaved: () -> Void

    @State private var selected: Set<CellID> = []
    @State private var busy = false
    @State private var error: String?

    init(
        client: ConvexClient,
        vibeTags: [String] = [],
        submitTitle: String = "SAVE",
        onSaved: @escaping () -> Void = {}
    ) {
        self.client = client
        self.vibeTags = vibeTags
        self.submitTitle = submitTitle
        self.onSaved = onSaved
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                grid
                    .padding(.bottom, Signal.Space.pad)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            if let error, !error.isEmpty {
                Text(error)
                    .signalStyle(.body)
                    .foregroundStyle(Signal.paper)
                    .padding(Signal.Space.pad)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            BlockButton(submitTitle, fill: .lime) {
                save()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Signal.ink)
        .clipShape(Rectangle())
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Signal.Space.gutter) {
            Text("BRIEF")
                .signalStyle(.displayL)
                .foregroundStyle(Signal.paper)
            Text("tap when you are free.")
                .signalStyle(.body)
                .foregroundStyle(Signal.paper)
        }
        .padding(Signal.Space.pad)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var grid: some View {
        VStack(spacing: Signal.Space.gutter) {
            ForEach(days) { day in
                HStack(spacing: Signal.Space.gutter) {
                    Text(Self.weekdayLabel(day.start))
                        .signalStyle(.label)
                        .foregroundStyle(Signal.paper)
                        .frame(width: 40, alignment: .leading)
                        .padding(.leading, Signal.Space.pad)
                    ForEach(DayPart.allCases) { part in
                        partSlab(day: day, part: part)
                    }
                }
            }
        }
    }

    private func partSlab(day: GridDay, part: DayPart) -> some View {
        let id = CellID(dayIndex: day.id, part: part)
        let on = selected.contains(id)
        return Button {
            if on {
                selected.remove(id)
            } else {
                selected.insert(id)
            }
            error = nil
        } label: {
            Text(part.rawValue)
                .signalStyle(.label)
                .foregroundStyle(Signal.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .padding(.horizontal, 4)
                .frame(maxWidth: .infinity, minHeight: Signal.Space.blockH, maxHeight: Signal.Space.blockH)
                .background(on ? Signal.lime : Signal.paper)
                .clipShape(Rectangle())
                .contentShape(Rectangle())
        }
        .buttonStyle(SignalRawButtonStyle())
        .animation(Signal.Motion.easeOut, value: on)
    }

    private var days: [GridDay] {
        ManualBriefMath.days(from: Date(), calendar: .current)
    }

    private func save() {
        guard !busy else {
            return
        }
        error = nil
        busy = true
        let vibeTags = self.vibeTags
        let selected = self.selected
        let client = self.client
        Task {
            defer { busy = false }
            do {
                let payload = ManualBriefMath.payload(
                    selected: selected,
                    now: Date(),
                    calendar: .current
                )
                try await BriefsAPI.upsertManual(
                    client: client,
                    windowStart: payload.windowStart,
                    windowEnd: payload.windowEnd,
                    busy: payload.busy,
                    free: payload.free,
                    vibeTags: vibeTags
                )
                onSaved()
            } catch {
                self.error = "brief did not save."
            }
        }
    }

    private static func weekdayLabel(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "EEE"
        return formatter.string(from: date)
    }
}

private struct CellID: Hashable {
    var dayIndex: Int
    var part: DayPart
}

private struct GridDay: Identifiable {
    var id: Int
    var start: Date
}

private enum DayPart: String, CaseIterable, Identifiable {
    case morning
    case afternoon
    case evening

    var id: String { rawValue }

    /// Inclusive local start hour, exclusive end hour.
    var hours: (start: Int, end: Int) {
        switch self {
        case .morning: (0, 12)
        case .afternoon: (12, 17)
        case .evening: (17, 21)
        }
    }
}

private struct ManualInterval {
    var start: Double
    var end: Double

    var convex: [String: ConvexEncodable?] {
        ["start": start, "end": end]
    }
}

private enum ManualBriefMath {
    static func days(from now: Date, calendar: Calendar) -> [GridDay] {
        let today = calendar.startOfDay(for: now)
        return (0..<7).compactMap { offset in
            guard let start = calendar.date(byAdding: .day, value: offset, to: today) else {
                return nil
            }
            return GridDay(id: offset, start: start)
        }
    }

    static func payload(
        selected: Set<CellID>,
        now: Date,
        calendar: Calendar
    ) -> (windowStart: Double, windowEnd: Double, busy: [ManualInterval], free: [ManualInterval]) {
        let windowEndDate = calendar.date(byAdding: .day, value: 7, to: now) ?? now.addingTimeInterval(7 * 24 * 60 * 60)
        let windowStart = ms(now)
        let windowEnd = ms(windowEndDate)
        var free: [ManualInterval] = []
        for day in days(from: now, calendar: calendar) {
            for part in DayPart.allCases {
                guard selected.contains(CellID(dayIndex: day.id, part: part)) else {
                    continue
                }
                guard let range = localRange(dayStart: day.start, part: part, calendar: calendar) else {
                    continue
                }
                if let clipped = clip(range, windowStart: now, windowEnd: windowEndDate) {
                    free.append(ManualInterval(start: ms(clipped.start), end: ms(clipped.end)))
                }
            }
        }
        free = merge(free)
        let busy = complement(free: free, windowStart: windowStart, windowEnd: windowEnd)
        return (windowStart, windowEnd, busy, free)
    }

    private static func localRange(
        dayStart: Date,
        part: DayPart,
        calendar: Calendar
    ) -> (start: Date, end: Date)? {
        guard
            let start = calendar.date(
                bySettingHour: part.hours.start,
                minute: 0,
                second: 0,
                of: dayStart
            ),
            let end = calendar.date(
                bySettingHour: part.hours.end,
                minute: 0,
                second: 0,
                of: dayStart
            )
        else {
            return nil
        }
        return (start, end)
    }

    private static func clip(
        _ range: (start: Date, end: Date),
        windowStart: Date,
        windowEnd: Date
    ) -> (start: Date, end: Date)? {
        let start = max(range.start, windowStart)
        let end = min(range.end, windowEnd)
        guard end > start else {
            return nil
        }
        return (start, end)
    }

    private static func merge(_ intervals: [ManualInterval]) -> [ManualInterval] {
        let sorted = intervals.sorted { a, b in
            a.start == b.start ? a.end < b.end : a.start < b.start
        }
        var out: [ManualInterval] = []
        for interval in sorted where interval.end > interval.start {
            if var last = out.last, interval.start <= last.end {
                last.end = max(last.end, interval.end)
                out[out.count - 1] = last
            } else {
                out.append(interval)
            }
        }
        return out
    }

    private static func complement(
        free: [ManualInterval],
        windowStart: Double,
        windowEnd: Double
    ) -> [ManualInterval] {
        guard windowEnd > windowStart else {
            return []
        }
        var busy: [ManualInterval] = []
        var cursor = windowStart
        for interval in free {
            if cursor < interval.start {
                busy.append(ManualInterval(start: cursor, end: interval.start))
            }
            cursor = max(cursor, interval.end)
        }
        if cursor < windowEnd {
            busy.append(ManualInterval(start: cursor, end: windowEnd))
        }
        return busy
    }

    private static func ms(_ date: Date) -> Double {
        (date.timeIntervalSince1970 * 1000).rounded()
    }
}

/// Tiny client call. Prefer a Shared/Convex helper if PWF-021 lands one.
private enum BriefsAPI {
    static func upsertManual(
        client: ConvexClient,
        windowStart: Double,
        windowEnd: Double,
        busy: [ManualInterval],
        free: [ManualInterval],
        vibeTags: [String]
    ) async throws {
        let busyArgs: [ConvexEncodable?] = busy.map { $0.convex }
        let freeArgs: [ConvexEncodable?] = free.map { $0.convex }
        try await client.mutation(
            "briefs:upsert",
            with: [
                "windowStart": windowStart,
                "windowEnd": windowEnd,
                "busy": busyArgs,
                "free": freeArgs,
                "constraints": [:] as [String: ConvexEncodable?],
                "vibeTags": vibeTags.map { $0 as ConvexEncodable? },
                "source": "manual",
            ]
        )
    }
}
