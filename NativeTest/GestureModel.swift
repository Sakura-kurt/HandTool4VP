import SwiftUI
import HandTool4VP

@Observable
@MainActor
final class GestureModel {

    // ─── State the UI reads ───────────────────────────────────────────────────
    var activeGestures: [GestureEvent] = []
    var status:         String  = "No policy loaded"
    var isRunning:      Bool    = false
    var policyLoaded:   Bool    = false
    var errorMessage:   String? = nil

    // ─── Private ──────────────────────────────────────────────────────────────
    private var trigger: HandTrigger?

    // ─── Policy loading ───────────────────────────────────────────────────────

    func loadPolicy(_ jsonString: String) {
        guard let data    = jsonString.data(using: .utf8),
              let policy  = try? JSONDecoder().decode(Policy.self, from: data) else {
            status       = "✗ Invalid JSON"
            policyLoaded = false
            return
        }
        trigger      = HandTrigger(policy: policy)
        status       = "✓ \(policy.gestures.count) gesture(s) loaded"
        policyLoaded = true
        errorMessage = nil
    }

    // ─── Session control ──────────────────────────────────────────────────────

    /// Called when the immersive space appears. Starts ARKit + event loop.
    func start() async {
        guard let trigger else { return }
        isRunning      = true
        activeGestures = []
        errorMessage   = nil
        status         = "Hand tracking active…"

        do {
            try await trigger.start()
            for await event in trigger.events {
                handle(event)
            }
        } catch {
            errorMessage = error.localizedDescription
            status       = "Error: \(error.localizedDescription)"
        }

        isRunning = false
        status    = policyLoaded ? "Session ended" : "No policy loaded"
    }

    /// Called when the immersive space disappears.
    func stop() {
        trigger?.stop()
        isRunning      = false
        activeGestures = []
    }

    // ─── Event handling ───────────────────────────────────────────────────────

    private func handle(_ event: GestureEvent) {
        let id = "\(event.tag):\(event.hand.rawValue)"

        switch event.state {
        case .began, .changed:
            if let idx = activeGestures.firstIndex(where: {
                "\($0.tag):\($0.hand.rawValue)" == id
            }) {
                activeGestures[idx] = event
            } else {
                activeGestures.append(event)
            }
        case .ended:
            activeGestures.removeAll { "\($0.tag):\($0.hand.rawValue)" == id }
        }

        // Keep sorted by confidence
        activeGestures.sort { $0.confidence > $1.confidence }
    }
}
