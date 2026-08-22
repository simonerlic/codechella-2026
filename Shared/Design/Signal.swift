import SwiftUI
import UIKit

/// Signal visual identity. Hex, names, type, space, and motion from `docs/VISUAL_IDENTITY.md`.
public enum Signal {
    public static let ink = Color(uiColor: UI.ink)
    public static let paper = Color(uiColor: UI.paper)
    public static let lime = Color(uiColor: UI.lime)
    public static let hot = Color(uiColor: UI.hot)
    public static let blue = Color(uiColor: UI.blue)
    public static let mute = Color(uiColor: UI.mute)

    public enum UI {
        public static let ink = UIColor(signalHex: 0x0B0B0B)
        public static let paper = UIColor(signalHex: 0xF3EFE4)
        public static let lime = UIColor(signalHex: 0xC8FF00)
        public static let hot = UIColor(signalHex: 0xFF2B1B)
        public static let blue = UIColor(signalHex: 0x3D8BFF)
        public static let mute = UIColor(signalHex: 0x8A867A)
    }

    /// Named fills. Type color follows contrast rules; mute is meta on paper only.
    public enum Fill: String, CaseIterable, Sendable {
        case ink
        case paper
        case lime
        case hot
        case blue
        case mute

        public var color: Color {
            switch self {
            case .ink: Signal.ink
            case .paper: Signal.paper
            case .lime: Signal.lime
            case .hot: Signal.hot
            case .blue: Signal.blue
            case .mute: Signal.mute
            }
        }

        public var uiColor: UIColor {
            switch self {
            case .ink: UI.ink
            case .paper: UI.paper
            case .lime: UI.lime
            case .hot: UI.hot
            case .blue: UI.blue
            case .mute: UI.mute
            }
        }

        /// Type on ink/hot/blue is paper. Type on paper/lime is ink.
        public var typeColor: Color {
            switch self {
            case .ink, .hot, .blue: Signal.paper
            case .paper, .lime, .mute: Signal.ink
            }
        }

        /// mute only for meta on paper. Never mute on ink (or hot/blue).
        public var metaColor: Color {
            switch self {
            case .paper: Signal.mute
            case .lime, .mute: Signal.ink
            case .ink, .hot, .blue: Signal.paper
            }
        }
    }

    public enum Space {
        public static let gutter: CGFloat = 8
        public static let pad: CGFloat = 16
        public static let padL: CGFloat = 24
        public static let blockH: CGFloat = 56
        public static let blockH2: CGFloat = 88
        public static let chip: CGFloat = 24
        /// iMessage app-icon overlay. PlotBubble type starts after this.
        public static let bubbleIcon: CGFloat = 40
    }

    public enum Motion {
        public static let duration: TimeInterval = 0.12
        public static let easeOut: Animation = .easeOut(duration: duration)
    }

    public enum TextStyle: String, CaseIterable, Sendable {
        case displayXL
        case displayL
        case title
        case body
        case label
        case meta

        public var size: CGFloat {
            switch self {
            case .displayXL: 64
            case .displayL: 40
            case .title: 24
            case .body: 17
            case .label, .meta: 13
            }
        }

        public var weight: Font.Weight {
            switch self {
            case .displayXL, .displayL: .bold
            case .title, .label: .semibold
            case .body, .meta: .regular
            }
        }

        public var uiWeight: UIFont.Weight {
            switch self {
            case .displayXL, .displayL: .bold
            case .title, .label: .semibold
            case .body, .meta: .regular
            }
        }

        public var isCondensed: Bool {
            switch self {
            case .displayXL, .displayL, .title, .label: true
            case .body, .meta: false
            }
        }

        /// Tracking in points = em × size.
        public var tracking: CGFloat {
            switch self {
            case .displayXL, .displayL: -0.04 * size
            case .title: -0.03 * size
            case .body: -0.02 * size
            case .label: 0.08 * size
            case .meta: 0
            }
        }

        public var font: Font {
            let base = Font.system(size: size, weight: weight)
            return isCondensed ? base.width(.condensed) : base
        }

        public var uiFont: UIFont {
            if isCondensed {
                UIFont.systemFont(ofSize: size, weight: uiWeight, width: .condensed)
            } else {
                UIFont.systemFont(ofSize: size, weight: uiWeight)
            }
        }

        public var fontWidth: Font.Width {
            isCondensed ? .condensed : .standard
        }
    }
}

extension View {
    public func signalStyle(_ style: Signal.TextStyle) -> some View {
        modifier(SignalTextModifier(style: style))
    }
}

struct SignalTextModifier: ViewModifier {
    var style: Signal.TextStyle

    func body(content: Content) -> some View {
        content
            .font(style.font)
            .fontWidth(style.fontWidth)
            .tracking(style.tracking)
            .textCase(style == .label ? .uppercase : nil)
    }
}

/// No opacity dim, no glass, no system chrome. Used by TabBar and SwitchSlab.
struct SignalRawButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
    }
}

extension UIColor {
    fileprivate convenience init(signalHex hex: UInt32) {
        let r = CGFloat((hex >> 16) & 0xFF) / 255.0
        let g = CGFloat((hex >> 8) & 0xFF) / 255.0
        let b = CGFloat(hex & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b, alpha: 1)
    }
}
