import simd

// ─── Finger joint layout ──────────────────────────────────────────────────────

private struct FingerJoints: Sendable {
    let metacarpal:   JointName
    let proximal:     JointName
    let intermediate: JointName
    let distal:       JointName
    let tip:          JointName
}

private let FINGER_JOINTS: [FingerName: FingerJoints] = [
    .thumb: FingerJoints(
        metacarpal:   .thumbMetacarpal,
        proximal:     .thumbProximal,
        intermediate: .thumbDistal,
        distal:       .thumbTip,
        tip:          .thumbTip
    ),
    .index: FingerJoints(
        metacarpal:   .indexMetacarpal,
        proximal:     .indexProximal,
        intermediate: .indexIntermediate,
        distal:       .indexDistal,
        tip:          .indexTip
    ),
    .middle: FingerJoints(
        metacarpal:   .middleMetacarpal,
        proximal:     .middleProximal,
        intermediate: .middleIntermediate,
        distal:       .middleDistal,
        tip:          .middleTip
    ),
    .ring: FingerJoints(
        metacarpal:   .ringMetacarpal,
        proximal:     .ringProximal,
        intermediate: .ringIntermediate,
        distal:       .ringDistal,
        tip:          .ringTip
    ),
    .little: FingerJoints(
        metacarpal:   .littleMetacarpal,
        proximal:     .littleProximal,
        intermediate: .littleIntermediate,
        distal:       .littleDistal,
        tip:          .littleTip
    ),
]

// ─── Normalisation constants ──────────────────────────────────────────────────

private let MAX_SPREAD_RAD: Float = .pi / 8
private let PINCH_MAX_DISTANCE: Float = 0.1

/// Angle at joint b formed by a → b → c (position-based fallback).
private func positionAngle(_ a: Vec3, _ b: Vec3, _ c: Vec3) -> Float {
    let ba = simd_normalize(a - b)
    let bc = simd_normalize(c - b)
    return acos(simd_clamp(simd_dot(ba, bc), -1, 1))
}

// ─── Public measurement functions ────────────────────────────────────────────

/// Full curl: PIP joint angle. 0 = straight, 1 = fully curled.
/// orientations stores parentFromJointTransform quaternions — .angle is the
/// bend at that joint relative to its parent, matching the official glove sample.
public func fingerCurl(_ hand: NormalizedHand, _ finger: FingerName) -> Float {
    guard let j = FINGER_JOINTS[finger] else { return 0 }

    // parentFromJointTransform of the intermediate joint = PIP bend angle directly
    if let oInter = hand.orientations[j.intermediate] {
        return min(1, max(0, oInter.angle / (.pi / 2)))
    }

    // Position fallback
    guard let pProx  = hand.joints[j.proximal],
          let pInter = hand.joints[j.intermediate],
          let pDist  = hand.joints[j.distal] else { return 0 }
    return min(1, max(0, positionAngle(pProx, pInter, pDist) / .pi))
}

/// Base curl: MCP joint angle. 0 = straight, 1 = fully curled.
public func fingerBaseCurl(_ hand: NormalizedHand, _ finger: FingerName) -> Float {
    guard let j = FINGER_JOINTS[finger] else { return 0 }

    // parentFromJointTransform of proximal = MCP bend angle
    if let oProx = hand.orientations[j.proximal] {
        return min(1, max(0, oProx.angle / (.pi / 2)))
    }

    guard let pMeta  = hand.joints[j.metacarpal],
          let pProx  = hand.joints[j.proximal],
          let pInter = hand.joints[j.intermediate] else { return 0 }
    return min(1, max(0, positionAngle(pMeta, pProx, pInter) / .pi))
}

/// Tip curl: DIP joint angle. 0 = straight, 1 = fully curled.
public func fingerTipCurl(_ hand: NormalizedHand, _ finger: FingerName) -> Float {
    if finger == .thumb { return fingerCurl(hand, finger) }
    guard let j = FINGER_JOINTS[finger] else { return 0 }

    // parentFromJointTransform of distal = DIP bend angle
    if let oDist = hand.orientations[j.distal] {
        return min(1, max(0, oDist.angle / (.pi / 2)))
    }

    guard let pInter = hand.joints[j.intermediate],
          let pDist  = hand.joints[j.distal],
          let pTip   = hand.joints[j.tip] else { return 0 }
    return min(1, max(0, positionAngle(pInter, pDist, pTip) / .pi))
}

/// Pinch strength: normalized distance between thumbTip and fingertip.
/// 0 = open, 1 = touching.
public func pinchStrength(_ hand: NormalizedHand, _ finger: FingerName) -> Float {
    guard let j       = FINGER_JOINTS[finger],
          let thumbTip  = hand.joints[.thumbTip],
          let fingerTip = hand.joints[j.tip] else { return 0 }
    let dist = simd_distance(thumbTip, fingerTip)
    return min(1, max(0, 1 - dist / PINCH_MAX_DISTANCE))
}

/// Finger spread: normalized angle between adjacent finger directions.
/// 0 = fingers together, 1 = maximally spread.
public func fingerSpread(_ hand: NormalizedHand, _ finger: FingerName) -> Float {
    guard let j     = FINGER_JOINTS[finger],
          let wrist = hand.joints[.wrist],
          let myPos = hand.joints[j.proximal] else { return 0 }

    let adjacentNames: [JointName]
    switch finger {
    case .thumb:  adjacentNames = [.indexProximal]
    case .index:  adjacentNames = [.middleProximal]
    case .middle: adjacentNames = [.indexProximal, .ringProximal]
    case .ring:   adjacentNames = [.middleProximal, .littleProximal]
    case .little: adjacentNames = [.ringProximal]
    }

    let myDir = simd_normalize(myPos - wrist)
    var total: Float = 0
    var count = 0

    for adjName in adjacentNames {
        guard let adjPos = hand.joints[adjName] else { continue }
        let adjDir = simd_normalize(adjPos - wrist)
        let d = simd_clamp(simd_dot(myDir, adjDir), -1, 1)
        total += acos(d)
        count += 1
    }

    guard count > 0 else { return 0 }
    return min(1, max(0, (total / Float(count)) / MAX_SPREAD_RAD))
}

/// Palm facing score: 0–1 representing how much the palm faces the given direction.
public func palmFacingScore(_ hand: NormalizedHand, _ direction: PalmDirection) -> Float {
    guard let wrist  = hand.joints[.wrist],
          let middle = hand.joints[.middleMetacarpal],
          let index  = hand.joints[.indexMetacarpal] else { return 0 }

    let normal = simd_normalize(simd_cross(middle - wrist, index - wrist))

    let target: Vec3
    switch direction {
    case .up:     target = Vec3(0,  1,  0)
    case .down:   target = Vec3(0, -1,  0)
    case .camera: target = Vec3(0,  0, -1)
    case .away:   target = Vec3(0,  0,  1)
    }

    let d = simd_dot(normal, target)
    return min(1, max(0, (d + 1) / 2))
}

/// Convenience: get a finger metric value by name.
public func getFingerMetric(_ hand: NormalizedHand, _ finger: FingerName, _ metric: FingerMetric) -> Float {
    switch metric {
    case .fullCurl: return fingerCurl(hand, finger)
    case .baseCurl: return fingerBaseCurl(hand, finger)
    case .tipCurl:  return fingerTipCurl(hand, finger)
    case .pinch:    return pinchStrength(hand, finger)
    case .spread:   return fingerSpread(hand, finger)
    }
}
