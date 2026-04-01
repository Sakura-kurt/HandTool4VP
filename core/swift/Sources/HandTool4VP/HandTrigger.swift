import ARKit
import Foundation

// ─── Public event type ────────────────────────────────────────────────────────

/// Delivered to the developer whenever a gesture changes state.
public struct GestureEvent: Sendable {
    public let tag:        String
    public let hand:       HandTarget
    public let state:      GestureState
    public let confidence: Float
}

// ─── HandTrigger ──────────────────────────────────────────────────────────────

/// High-level entry point for developers.
///
/// Owns the ARKit session, the hand adapter, and the policy engine.
/// Delivers gesture events via an AsyncStream — no frame loop management needed.
///
/// Usage:
///   let trigger = HandTrigger(policy: policy)
///
///   Task {
///     for await event in trigger.events {
///       if event.tag == "pinch", event.state == .began {
///         // respond to gesture
///       }
///     }
///   }
///
///   try await trigger.start()
public final class HandTrigger: @unchecked Sendable {
    private let engine:  PolicyEngine
    private let adapter: ARKitAdapter = ARKitAdapter()

    private var arkitSession:    ARKitSession?
    private var handProvider:    HandTrackingProvider?
    private var runTask:         Task<Void, Never>?

    private let continuation: AsyncStream<GestureEvent>.Continuation
    public  let events:       AsyncStream<GestureEvent>

    public init(policy: Policy) {
        self.engine = PolicyEngine(policy: policy)
        (events, continuation) = AsyncStream.makeStream(of: GestureEvent.self)
    }

    // ─── Public API ──────────────────────────────────────────────────────────

    /// Start ARKit hand tracking and begin emitting gesture events.
    /// Must be called from an async context (e.g. a SwiftUI task or Task { }).
    /// Throws if ARKit authorization is denied or the session fails to run.
    public func start() async throws {
        let provider = HandTrackingProvider()
        let session  = ARKitSession()

        self.handProvider = provider
        self.arkitSession = session

        try await session.run([provider])

        runTask = Task { [weak self] in
            guard let self else { return }
            await self.processUpdates(provider: provider)
        }
    }

    /// Stop hand tracking and finish the events stream.
    public func stop() {
        runTask?.cancel()
        runTask = nil
        arkitSession = nil
        handProvider = nil
        continuation.finish()
    }

    /// Swap in a new policy without restarting the session.
    public func loadPolicy(_ policy: Policy) {
        engine.loadPolicy(policy)
    }

    // ─── Private ─────────────────────────────────────────────────────────────

    private func processUpdates(provider: HandTrackingProvider) async {
        for await update in provider.anchorUpdates {
            guard !Task.isCancelled else { break }

            // Only process updated or added anchors — ignore removed
            guard update.event == .updated || update.event == .added else { continue }

            let anchor = update.anchor
            guard let normalizedHand = adapter.convert(anchor) else { continue }

            // Build a HandFrame with this single hand
            var frame = HandFrame(timestamp: Date().timeIntervalSinceReferenceDate)
            switch normalizedHand.hand {
            case .left:  frame.left  = normalizedHand
            case .right: frame.right = normalizedHand
            }

            let output = engine.process(frame)

            for gesture in output.gestures {
                let event = GestureEvent(
                    tag:        gesture.tag,
                    hand:       gesture.hand,
                    state:      gesture.state,
                    confidence: gesture.confidence
                )
                continuation.yield(event)
            }
        }
    }
}
