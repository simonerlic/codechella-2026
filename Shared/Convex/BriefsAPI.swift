import Combine
import ConvexMobile
import Foundation

public struct BriefInterval: Decodable, Equatable, Sendable {
    public var start: Double
    public var end: Double

    public init(start: Double, end: Double) {
        self.start = start
        self.end = end
    }

    var convex: [String: ConvexEncodable?] {
        ["start": start, "end": end]
    }
}

public struct BriefConstraints: Decodable, Equatable, Sendable {
    public var noMornings: Bool?
    public var notes: String?
}

public struct BriefDocument: Decodable, Equatable, Sendable {
    public let id: String
    public let userId: String
    public let windowStart: Double
    public let windowEnd: Double
    public let busy: [BriefInterval]
    public let free: [BriefInterval]
    public let constraints: BriefConstraints
    public let vibeTags: [String]
    public let source: String
    public let updatedAt: Double

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case userId
        case windowStart
        case windowEnd
        case busy
        case free
        case constraints
        case vibeTags
        case source
        case updatedAt
    }
}

public enum Briefs {
    public static func upsert(
        client: ConvexClient,
        windowStart: Double,
        windowEnd: Double,
        busy: [BriefInterval],
        free: [BriefInterval],
        noMornings: Bool? = nil,
        notes: String? = nil,
        vibeTags: [String],
        source: String
    ) async throws -> BriefDocument {
        var constraints: [String: ConvexEncodable?] = [:]
        if let noMornings {
            constraints["noMornings"] = noMornings
        }
        if let notes {
            let trimmed = notes.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                constraints["notes"] = trimmed
            }
        }
        return try await client.mutation(
            "briefs:upsert",
            with: [
                "windowStart": windowStart,
                "windowEnd": windowEnd,
                "busy": busy.map { $0.convex } as [ConvexEncodable?],
                "free": free.map { $0.convex } as [ConvexEncodable?],
                "constraints": constraints,
                "vibeTags": vibeTags.map { $0 as ConvexEncodable? },
                "source": source,
            ]
        )
    }

    public static func subscribeMine(
        client: ConvexClient
    ) -> AnyPublisher<BriefDocument?, ClientError> {
        client.subscribe(to: "briefs:getMine")
    }
}
