import SwiftUI
import RealityKit

/// Runs inside the mixed immersive space.
/// No visual content — just activates hand tracking via GestureModel.
struct ImmersiveView: View {
    @Environment(GestureModel.self) private var model

    var body: some View {
        RealityView { _ in
            // No 3D content needed for testing
        }
        .task {
            // Starts ARKit session and processes events until cancelled.
            // The .task modifier automatically cancels this when the view disappears.
            await model.start()
        }
        .onDisappear {
            model.stop()
        }
    }
}
