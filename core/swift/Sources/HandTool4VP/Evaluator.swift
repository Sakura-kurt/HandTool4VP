import simd

// ─── Tolerance band scoring ───────────────────────────────────────────────────
//
// Mirrors the TypeScript evaluator exactly:
//   · actual within [target - lowerTolerance, target + upperTolerance] → 1.0
//   · actual within buffer zone outside tolerance               → linear 1→0
//   · actual outside buffer                                     → 0.0

private func toleranceBandScore(
    actual: Float,
    target: Float,
    upperTolerance: Float,
    lowerTolerance: Float,
    buffer: Float
) -> Float {
    let lower = target - lowerTolerance
    let upper = target + upperTolerance

    if actual >= lower && actual <= upper { return 1.0 }

    if actual < lower {
        let dist = lower - actual
        return buffer <= 0 ? 0 : max(0, 1 - dist / buffer)
    }

    let dist = actual - upper
    return buffer <= 0 ? 0 : max(0, 1 - dist / buffer)
}

// ─── Condition evaluation ─────────────────────────────────────────────────────

/// Score a single condition against a NormalizedHand.
/// Returns [0.0, 1.0] where 1.0 is fully satisfied.
public func evaluateCondition(_ condition: Condition, hand: NormalizedHand) -> Float {
    switch condition {
    case .fingerShape(let c):
        let actual = getFingerMetric(hand, c.finger, c.metric)
        return toleranceBandScore(
            actual:         actual,
            target:         c.target,
            upperTolerance: c.upperTolerance,
            lowerTolerance: c.lowerTolerance,
            buffer:         c.buffer ?? 0.1
        )

    case .distance(let c):
        guard let posA = hand.joints[c.jointA],
              let posB = hand.joints[c.jointB] else { return 0 }
        let actual = simd_distance(posA, posB)
        return toleranceBandScore(
            actual:         actual,
            target:         c.target,
            upperTolerance: c.upperTolerance,
            lowerTolerance: c.lowerTolerance,
            buffer:         c.buffer ?? 0.01
        )

    case .palmFacing(let c):
        return palmFacingScore(hand, c.direction)
    }
}

/// Score a full gesture against a hand.
/// Returns the average score across all conditions.
/// Returns 0 if there are no conditions.
public func evaluateGesture(_ gesture: GestureDefinition, hand: NormalizedHand) -> Float {
    guard !gesture.conditions.isEmpty else { return 0 }
    let sum = gesture.conditions.reduce(0) { $0 + evaluateCondition($1, hand: hand) }
    return sum / Float(gesture.conditions.count)
}
