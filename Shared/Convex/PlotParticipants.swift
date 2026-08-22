import ConvexMobile
import Foundation

/// `plottingwithfriends://plot/{plotId}` on `MSMessage.url` and the host deep link.
/// Optional `?prompt=` carries the plan so the iMessage bubble can paint
/// before Convex is up.
public enum PlotLink {
    public static let scheme = "plottingwithfriends"
    public static let host = "plot"
    public static let promptQuery = "prompt"

    public static func url(plotId: String, prompt: String? = nil) -> URL? {
        var components = URLComponents()
        components.scheme = scheme
        components.host = host
        components.path = "/\(plotId)"
        if let prompt {
            let trimmed = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                components.queryItems = [URLQueryItem(name: promptQuery, value: trimmed)]
            }
        }
        return components.url
    }

    public static func plotId(from url: URL) -> String? {
        guard url.scheme == scheme else {
            return nil
        }
        if url.host == host {
            let id = url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            return id.isEmpty ? nil : id
        }
        let parts = url.path.split(separator: "/").map(String.init)
        guard parts.count >= 2, parts[0] == host else {
            return nil
        }
        let id = parts[1]
        return id.isEmpty ? nil : id
    }

    public static func prompt(from url: URL) -> String? {
        let value = URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?
            .first(where: { $0.name == promptQuery })?
            .value
        let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let trimmed, !trimmed.isEmpty else {
            return nil
        }
        return trimmed
    }
}

/// Client for `plotParticipants.bindMe`. Bind is extension-primary: the host
/// URL has `plotId` only and usually cannot supply iMessage participant ids.
public enum PlotParticipants {
    public static func bindMe(
        client: ConvexClient,
        plotId: String,
        conversationKey: String,
        imessageParticipantId: String
    ) async throws {
        try await client.mutation(
            "plotParticipants:bindMe",
            with: [
                "plotId": plotId,
                "conversationKey": conversationKey,
                "imessageParticipantId": imessageParticipantId,
            ]
        )
    }

    /// Same-user bind is idempotent. Expected failures (already bound) must not crash.
    public static func bindMeIgnoringExpected(
        client: ConvexClient,
        plotId: String,
        conversationKey: String,
        imessageParticipantId: String
    ) async {
        do {
            try await bindMe(
                client: client,
                plotId: plotId,
                conversationKey: conversationKey,
                imessageParticipantId: imessageParticipantId
            )
        } catch {
            if isExpectedBindFailure(error) {
                return
            }
        }
    }

    public static func setRsvp(
        client: ConvexClient,
        plotId: String,
        rsvp: String
    ) async throws {
        try await client.mutation(
            "plotParticipants:setRsvp",
            with: [
                "plotId": plotId,
                "rsvp": rsvp,
            ]
        )
    }

    public static func isExpectedBindFailure(_ error: Error) -> Bool {
        let text = String(describing: error)
        return text.contains("Already bound to another user")
            || text.contains("Already a participant")
            || text.contains("Participant not found")
            || text.contains("Plot not found")
            || text.contains("Not authenticated")
    }
}
