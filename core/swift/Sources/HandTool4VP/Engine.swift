import Foundation

// ─── Internal temporal state per gesture per hand ────────────────────────────

private struct GestureTrack {
    var lifecycleState: GestureState? = nil
    var activeSince:    Double?       = nil
    var endedAt:        Double?       = nil
}

private func trackKey(_ tag: String, _ hand: HandTarget) -> String {
    "\(tag):\(hand.rawValue)"
}

private let CONFIDENCE_THRESHOLD: Float = 0.5

// ─── PolicyEngine ─────────────────────────────────────────────────────────────

/// Stateful gesture evaluation engine.
/// Call process(_:) every frame (from HandTrigger or your own loop).
public class PolicyEngine {
    private var policy: Policy
    private var tracks: [String: GestureTrack] = [:]

    public init(policy: Policy) {
        self.policy = policy
    }

    /// Replace the active policy and reset all temporal state.
    public func loadPolicy(_ policy: Policy) {
        self.policy = policy
        tracks.removeAll()
    }

    /// Evaluate all gestures against the provided HandFrame.
    /// Returns a TriggerOutput with active gestures sorted by confidence.
    public func process(_ frame: HandFrame) -> TriggerOutput {
        var results: [GestureResult] = []
        let now = frame.timestamp

        for gesture in policy.gestures {
            for (hand, side) in resolveHands(gesture: gesture, frame: frame) {
                let score = evaluateGesture(gesture, hand: hand)
                let key   = trackKey(gesture.tag, side)
                let result = advanceTrack(
                    gesture: gesture,
                    track:   &tracks[key, default: GestureTrack()],
                    score:   score,
                    now:     now,
                    side:    side
                )
                if let result { results.append(result) }
            }
        }

        results.sort { $0.confidence > $1.confidence }
        return TriggerOutput(timestamp: now, gestures: results)
    }

    // ─── Private helpers ────────────────────────────────────────────────────

    private func resolveHands(
        gesture: GestureDefinition,
        frame: HandFrame
    ) -> [(NormalizedHand, HandTarget)] {
        var out: [(NormalizedHand, HandTarget)] = []

        if (gesture.hand == .left || gesture.hand == .any), let left = frame.left {
            out.append((left, .left))
        }
        if (gesture.hand == .right || gesture.hand == .any), let right = frame.right {
            out.append((right, .right))
        }
        if gesture.hand == .both, let left = frame.left, frame.right != nil {
            out.append((left, .both))
        }

        return out
    }

    private func advanceTrack(
        gesture: GestureDefinition,
        track:   inout GestureTrack,
        score:   Float,
        now:     Double,
        side:    HandTarget
    ) -> GestureResult? {
        let sustainMs  = Double(gesture.temporal?.sustainMs  ?? 0) / 1000.0
        let cooldownMs = Double(gesture.temporal?.cooldownMs ?? 0) / 1000.0
        let active     = score >= CONFIDENCE_THRESHOLD

        if !active {
            if let state = track.lifecycleState, state != .ended {
                track.lifecycleState = .ended
                track.endedAt        = now
                track.activeSince    = nil
                return GestureResult(tag: gesture.tag, confidence: score, hand: side, state: .ended)
            }
            if track.lifecycleState == .ended, let endedAt = track.endedAt {
                if now - endedAt >= cooldownMs {
                    track.lifecycleState = nil
                    track.endedAt        = nil
                }
            }
            if score > 0 && track.lifecycleState == nil {
                return GestureResult(tag: gesture.tag, confidence: score, hand: side, state: .ended)
            }
            return nil
        }

        // Gesture firing — check cooldown
        if track.lifecycleState == nil || track.lifecycleState == .ended {
            if let endedAt = track.endedAt, now - endedAt < cooldownMs {
                return nil
            }
        }

        if track.lifecycleState == nil || track.lifecycleState == .ended {
            if track.activeSince == nil { track.activeSince = now }
            let elapsed = now - track.activeSince!
            if elapsed >= sustainMs {
                track.lifecycleState = .began
            }
            return GestureResult(tag: gesture.tag, confidence: score, hand: side, state: .began)
        }

        if track.lifecycleState == .began {
            track.lifecycleState = .changed
            return GestureResult(tag: gesture.tag, confidence: score, hand: side, state: .changed)
        }

        return GestureResult(tag: gesture.tag, confidence: score, hand: side, state: .changed)
    }
}
