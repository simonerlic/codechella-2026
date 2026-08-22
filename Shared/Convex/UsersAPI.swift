import ConvexMobile
import Foundation

/// Closed vibe set from `docs/PRODUCT.md`. Do not add cases without a doc change.
public enum VibeTag: String, CaseIterable, Identifiable, Sendable {
    case food
    case walk
    case outside
    case inside
    case late
    case daytime
    case cheap
    case anything
    case smallGroup = "small-group"
    case active

    public var id: String { rawValue }
}

public struct StandingBlock: Decodable, Equatable, Sendable {
    public var days: [Int]
    public var startMin: Int
    public var endMin: Int

    public init(days: [Int], startMin: Int, endMin: Int) {
        self.days = days
        self.startMin = startMin
        self.endMin = endMin
    }

    enum CodingKeys: String, CodingKey {
        case days
        case startMin
        case endMin
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        days = try Self.decodeDays(container)
        startMin = try Self.decodeMinutes(container, .startMin)
        endMin = try Self.decodeMinutes(container, .endMin)
    }

    private static func decodeDays(
        _ container: KeyedDecodingContainer<CodingKeys>
    ) throws -> [Int] {
        if let value = try? container.decode([Int].self, forKey: .days) {
            return value
        }
        return try container.decode([Double].self, forKey: .days).map { Int($0) }
    }

    private static func decodeMinutes(
        _ container: KeyedDecodingContainer<CodingKeys>,
        _ key: CodingKeys
    ) throws -> Int {
        if let value = try? container.decode(Int.self, forKey: key) {
            return value
        }
        return Int(try container.decode(Double.self, forKey: key))
    }
}

public struct ProductUser: Decodable, Equatable, Sendable {
    public let id: String
    public let displayName: String
    public let impPersona: String
    public let vibeTags: [String]
    public let shareEventNames: Bool
    public let timeZone: String
    public let avatarColor: String
    public let setupComplete: Bool
    public let standingBusy: [StandingBlock]
    public let imageUrl: String?

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case displayName
        case impPersona
        case vibeTags
        case shareEventNames
        case timeZone
        case avatarColor
        case setupComplete
        case standingBusy
        case imageUrl
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        displayName = try container.decode(String.self, forKey: .displayName)
        impPersona = try container.decode(String.self, forKey: .impPersona)
        vibeTags = try container.decode([String].self, forKey: .vibeTags)
        shareEventNames = try container.decode(Bool.self, forKey: .shareEventNames)
        timeZone = try container.decode(String.self, forKey: .timeZone)
        avatarColor = try container.decode(String.self, forKey: .avatarColor)
        setupComplete = try container.decode(Bool.self, forKey: .setupComplete)
        standingBusy = try container.decodeIfPresent([StandingBlock].self, forKey: .standingBusy) ?? []
        imageUrl = try container.decodeIfPresent(String.self, forKey: .imageUrl)
    }
}

public enum UsersAPI {
    public static func getMe(client: ConvexClient) async throws -> ProductUser {
        try await client.mutation("users:getMe")
    }

    public static func completeSetup(
        client: ConvexClient,
        persona: String,
        vibeTags: [String]
    ) async throws -> ProductUser {
        try await client.mutation(
            "users:completeSetup",
            with: [
                "persona": persona,
                "vibeTags": vibeTags.map { $0 as ConvexEncodable? },
            ]
        )
    }

    public static func updateImp(
        client: ConvexClient,
        persona: String? = nil,
        vibeTags: [String]? = nil,
        standingBusy: [StandingBlock]? = nil,
        displayName: String? = nil
    ) async throws -> ProductUser {
        var args: [String: ConvexEncodable?] = [:]
        if let persona {
            args["persona"] = persona
        }
        if let vibeTags {
            args["vibeTags"] = vibeTags.map { $0 as ConvexEncodable? }
        }
        if let standingBusy {
            args["standingBusy"] = standingBusy.map { block -> [String: ConvexEncodable?] in
                [
                    "days": block.days.map { $0 as ConvexEncodable? },
                    "startMin": Double(block.startMin),
                    "endMin": Double(block.endMin),
                ]
            } as [ConvexEncodable?]
        }
        if let displayName {
            args["displayName"] = displayName
        }
        return try await client.mutation("users:updateImp", with: args)
    }

    public static func uploadAvatar(
        client: ConvexClient,
        jpeg: Data
    ) async throws -> ProductUser {
        let uploadUrl: String = try await client.mutation("users:generateAvatarUploadUrl")
        guard let url = URL(string: uploadUrl) else {
            throw AvatarUploadError.badURL
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        let (data, response) = try await URLSession.shared.upload(for: request, from: jpeg)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            throw AvatarUploadError.rejected
        }
        let parsed = try JSONDecoder().decode(StorageUploadResponse.self, from: data)
        return try await client.mutation(
            "users:setAvatar",
            with: ["storageId": parsed.storageId]
        )
    }

    private struct StorageUploadResponse: Decodable {
        let storageId: String
    }

    private enum AvatarUploadError: Error {
        case badURL
        case rejected
    }
}
