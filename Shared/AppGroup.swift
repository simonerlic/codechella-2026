import Foundation

enum AppGroup {
    static let identifier = "group.plottingwithfriends"
    /// Team-prefixed at codesign via `$(AppIdentifierPrefix)plottingwithfriends`.
    static let keychainAccessGroupName = "plottingwithfriends"
}

/// Apple `fullName` is only on the first SIWA grant. Keep a non-placeholder copy.
enum AppleDisplayNameCache {
    private static let key = "appleDisplayName"

    static var stored: String? {
        get {
            let raw = UserDefaults(suiteName: AppGroup.identifier)?
                .string(forKey: key)?
                .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if raw.isEmpty || raw.lowercased() == "friend" {
                return nil
            }
            return raw
        }
        set {
            let defaults = UserDefaults(suiteName: AppGroup.identifier)
            let trimmed = newValue?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if trimmed.isEmpty || trimmed.lowercased() == "friend" {
                defaults?.removeObject(forKey: key)
            } else {
                defaults?.set(trimmed, forKey: key)
            }
        }
    }
}
