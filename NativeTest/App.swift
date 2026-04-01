import SwiftUI

@main
struct HandTestApp: App {
    // Shared across the window and immersive space
    @State private var model = GestureModel()

    var body: some Scene {
        // ── Main window ───────────────────────────────────────────────────────
        WindowGroup {
            ContentView()
                .environment(model)
        }
        .windowResizability(.contentSize)

        // ── Mixed immersive space for hand tracking ───────────────────────────
        ImmersiveSpace(id: "HandTracking") {
            ImmersiveView()
                .environment(model)
        }
        .immersionStyle(selection: .constant(.mixed), in: .mixed)
    }
}
