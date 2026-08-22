import SwiftUI

/// Down control. Whole StatusSlab is the hit target. Not `Toggle`.
public struct SwitchSlab: View {
    @Binding private var isOn: Bool
    private let ttl: String?
    private let hasLocation: Bool

    public init(isOn: Binding<Bool>, ttl: String? = nil, hasLocation: Bool = true) {
        self._isOn = isOn
        self.ttl = ttl
        self.hasLocation = hasLocation
    }

    public var body: some View {
        Button {
            withAnimation(Signal.Motion.easeOut) {
                isOn.toggle()
            }
        } label: {
            StatusSlab(
                kind: isOn ? .downOn : .downOff,
                statusWord: statusWord,
                payload: payload,
                payloadStyle: .displayL,
                meta: isOn ? ttl : nil
            )
        }
        .buttonStyle(SignalRawButtonStyle())
        .accessibilityAddTraits(.isButton)
        .accessibilityValue(isOn ? "on" : "off")
        .accessibilityLabel(statusWord)
    }

    private var statusWord: String {
        if isOn, !hasLocation {
            return "DOWN · NO LOCATION"
        }
        return "DOWN"
    }

    private var payload: String? {
        if isOn {
            return "YOU ARE DOWN"
        }
        return "TAP IF YOU'RE DOWN"
    }
}
