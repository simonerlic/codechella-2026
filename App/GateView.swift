import SwiftUI

/// Full ink. Centered displayL "PLOT". Bottom lime SIGN IN.
struct GateView: View {
    var isBusy: Bool
    var error: String?
    var onSignIn: () -> Void

    var body: some View {
        ZStack {
            Signal.ink
                .ignoresSafeArea()
            Text("PLOT")
                .signalStyle(.displayL)
                .foregroundStyle(Signal.paper)
            VStack(spacing: 0) {
                Spacer()
                if let error, !error.isEmpty {
                    Text(error)
                        .signalStyle(.body)
                        .foregroundStyle(Signal.paper)
                        .padding(Signal.Space.pad)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                if !isBusy {
                    BlockButton("SIGN IN", fill: .lime, action: onSignIn)
                }
            }
        }
        .clipShape(Rectangle())
        .preferredColorScheme(.dark)
    }
}
