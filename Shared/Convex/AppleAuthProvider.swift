import AuthenticationServices
import ConvexMobile
import Foundation
import Security
import UIKit

public struct ConvexAuthSession: Equatable, Sendable {
    public let token: String
    public let refreshToken: String
}

public enum AppleAuthError: Error, Equatable {
    case missingIdentityToken
    case signInRejected
    case notSignedIn
    case noPresentationAnchor
}

public final class AppleAuthProvider: AuthProvider {
    public typealias T = ConvexAuthSession

    private let deploymentUrl: String
    private let keychain: AuthKeychain

    public init(deploymentUrl: String) {
        self.deploymentUrl = deploymentUrl
        self.keychain = AuthKeychain()
    }

    public func login(onIdToken: @Sendable @escaping (String?) -> Void) async throws -> ConvexAuthSession {
        let apple = try await AppleSignInCoordinator.shared.requestCredential()
        let session = try await exchangeAppleToken(
            identityToken: apple.identityToken,
            displayName: apple.displayName
        )
        try keychain.save(session)
        onIdToken(session.token)
        return session
    }

    public func loginFromCache(onIdToken: @Sendable @escaping (String?) -> Void) async throws
        -> ConvexAuthSession
    {
        guard let stored = try keychain.load() else {
            throw AppleAuthError.notSignedIn
        }
        do {
            let refreshed = try await refreshSession(refreshToken: stored.refreshToken)
            try keychain.save(refreshed)
            onIdToken(refreshed.token)
            return refreshed
        } catch {
            if jwtIsUnexpired(stored.token) {
                onIdToken(stored.token)
                return stored
            }
            try? keychain.delete()
            throw error
        }
    }

    public func logout() async throws {
        let token = try? keychain.load()?.token
        try? keychain.delete()
        if let token {
            await invalidateRemoteSession(token: token)
        }
    }

    public func extractIdToken(from authResult: ConvexAuthSession) -> String {
        authResult.token
    }

    private func exchangeAppleToken(identityToken: String, displayName: String) async throws
        -> ConvexAuthSession
    {
        try await signInAction(
            args: [
                "provider": "apple",
                "params": [
                    "identityToken": identityToken,
                    "displayName": displayName,
                    "timeZone": TimeZone.current.identifier,
                ],
            ]
        )
    }

    private func refreshSession(refreshToken: String) async throws -> ConvexAuthSession {
        try await signInAction(args: ["refreshToken": refreshToken])
    }

    private func signInAction(args: [String: Any]) async throws -> ConvexAuthSession {
        let data = try await postAction(path: "auth:signIn", args: args)
        let envelope = try JSONDecoder().decode(
            ActionEnvelope<AuthSignInResponse>.self,
            from: data
        )
        guard envelope.status == "success", let tokens = envelope.value?.tokens else {
            throw AppleAuthError.signInRejected
        }
        return ConvexAuthSession(token: tokens.token, refreshToken: tokens.refreshToken)
    }

    private func invalidateRemoteSession(token: String) async {
        _ = try? await postAction(path: "auth:signOut", args: [:], bearer: token)
    }

    /// HTTP `/api/action` instead of a second ConvexMobile WebSocket.
    /// The extra UniFFI client was dying with `channel closed` before `auth:signIn` ran.
    private func postAction(path: String, args: [String: Any], bearer: String? = nil) async throws
        -> Data
    {
        guard let url = URL(string: "\(deploymentUrl)/api/action") else {
            throw AppleAuthError.signInRejected
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("swift-http-auth", forHTTPHeaderField: "Convex-Client")
        if let bearer {
            request.setValue("Bearer \(bearer)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONSerialization.data(
            withJSONObject: [
                "path": path,
                "format": "json",
                "args": args,
            ]
        )
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            throw AppleAuthError.signInRejected
        }
        return data
    }
}

public func makePlottingConvexClient() -> ConvexClientWithAuth<ConvexAuthSession> {
    ConvexClientWithAuth(
        deploymentUrl: deploymentUrl,
        authProvider: AppleAuthProvider(deploymentUrl: deploymentUrl)
    )
}

private struct AuthSignInResponse: Decodable {
    struct Tokens: Decodable {
        let token: String
        let refreshToken: String
    }

    let tokens: Tokens?
}

private struct ActionEnvelope<T: Decodable>: Decodable {
    let status: String
    let value: T?
    let errorMessage: String?
}

private struct AppleSignInResult {
    let identityToken: String
    let displayName: String
}

@MainActor
private final class AppleSignInCoordinator: NSObject, ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding
{
    static let shared = AppleSignInCoordinator()

    private var continuation: CheckedContinuation<AppleSignInResult, Error>?

    func requestCredential() async throws -> AppleSignInResult {
        try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            let provider = ASAuthorizationAppleIDProvider()
            let request = provider.createRequest()
            request.requestedScopes = [.fullName]
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        if let window = Self.keyWindow() {
            return window
        }
        return ASPresentationAnchor()
    }

    func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        guard
            let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
            let tokenData = credential.identityToken,
            let identityToken = String(data: tokenData, encoding: .utf8),
            identityToken.isEmpty == false
        else {
            finish(.failure(AppleAuthError.missingIdentityToken))
            return
        }
        finish(
            .success(
                AppleSignInResult(
                    identityToken: identityToken,
                    displayName: Self.displayName(from: credential)
                )
            )
        )
    }

    func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithError error: Error
    ) {
        finish(.failure(error))
    }

    private func finish(_ result: Result<AppleSignInResult, Error>) {
        guard let continuation else {
            return
        }
        self.continuation = nil
        continuation.resume(with: result)
    }

    private static func displayName(from credential: ASAuthorizationAppleIDCredential) -> String {
        if let fullName = credential.fullName {
            let formatted = PersonNameComponentsFormatter().string(from: fullName)
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !formatted.isEmpty, formatted.lowercased() != "friend" {
                AppleDisplayNameCache.stored = formatted
                return formatted
            }
        }
        return AppleDisplayNameCache.stored ?? "friend"
    }

    private static func keyWindow() -> UIWindow? {
        let app = UIApplication.perform(NSSelectorFromString("sharedApplication"))?
            .takeUnretainedValue() as? UIApplication
        let scenes = (app?.connectedScenes ?? []).compactMap { $0 as? UIWindowScene }
        for scene in scenes {
            if let window = scene.windows.first(where: \.isKeyWindow) {
                return window
            }
        }
        return scenes.first?.windows.first
    }
}

private struct AuthKeychain {
    private let service = "com.plottingwithfriends.auth"
    private let account = "convexAuthSession"

    func load() throws -> ConvexAuthSession? {
        var query = baseQuery()
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound {
            return nil
        }
        guard status == errSecSuccess, let data = item as? Data else {
            throw KeychainError.unexpectedStatus(status)
        }
        let stored = try JSONDecoder().decode(StoredSession.self, from: data)
        return ConvexAuthSession(token: stored.token, refreshToken: stored.refreshToken)
    }

    func save(_ session: ConvexAuthSession) throws {
        let data = try JSONEncoder().encode(
            StoredSession(token: session.token, refreshToken: session.refreshToken)
        )
        try? delete()
        var query = baseQuery()
        query[kSecValueData as String] = data
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError.unexpectedStatus(status)
        }
    }

    func delete() throws {
        let status = SecItemDelete(baseQuery() as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw KeychainError.unexpectedStatus(status)
        }
    }

    private func baseQuery() -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        if let accessGroup = Self.sharedAccessGroup() {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        return query
    }

    private static func sharedAccessGroup() -> String? {
        let name = AppGroup.keychainAccessGroupName
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: "pwf.bundleSeedID",
            kSecAttrService as String: "com.plottingwithfriends.seed",
            kSecReturnAttributes as String: true,
        ]
        var result: CFTypeRef?
        var status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            var add = query
            add[kSecValueData as String] = Data("seed".utf8)
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            status = SecItemAdd(add as CFDictionary, &result)
        }
        guard status == errSecSuccess,
            let attrs = result as? [String: Any],
            let group = attrs[kSecAttrAccessGroup as String] as? String
        else {
            return nil
        }
        let teamID = group.split(separator: ".").first.map(String.init) ?? ""
        if teamID.isEmpty {
            return name
        }
        return "\(teamID).\(name)"
    }

    private struct StoredSession: Codable {
        let token: String
        let refreshToken: String
    }

    private enum KeychainError: Error {
        case unexpectedStatus(OSStatus)
    }
}

private func jwtIsUnexpired(_ jwt: String) -> Bool {
    let parts = jwt.split(separator: ".")
    guard parts.count >= 2 else {
        return false
    }
    var base64 = String(parts[1])
        .replacingOccurrences(of: "-", with: "+")
        .replacingOccurrences(of: "_", with: "/")
    while base64.count % 4 != 0 {
        base64.append("=")
    }
    guard
        let data = Data(base64Encoded: base64),
        let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else {
        return false
    }
    let exp: TimeInterval
    if let value = obj["exp"] as? TimeInterval {
        exp = value
    } else if let value = obj["exp"] as? Int {
        exp = TimeInterval(value)
    } else {
        return false
    }
    return Date().timeIntervalSince1970 < exp - 30
}
