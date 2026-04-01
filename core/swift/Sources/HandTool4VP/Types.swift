import simd

// ─── Primitives ───────────────────────────────────────────────────────────────

public typealias Vec3 = SIMD3<Float>
public typealias Quat = simd_quatf

// ─── Joint and finger names ───────────────────────────────────────────────────

public enum JointName: String, CaseIterable, Codable, Sendable {
    case wrist
    case thumbMetacarpal, thumbProximal, thumbDistal, thumbTip
    case indexMetacarpal, indexProximal, indexIntermediate, indexDistal, indexTip
    case middleMetacarpal, middleProximal, middleIntermediate, middleDistal, middleTip
    case ringMetacarpal, ringProximal, ringIntermediate, ringDistal, ringTip
    case littleMetacarpal, littleProximal, littleIntermediate, littleDistal, littleTip
}

public enum FingerName: String, Codable, Sendable {
    case thumb, index, middle, ring, little
}

public enum FingerMetric: String, Codable {
    case fullCurl, baseCurl, tipCurl, pinch, spread
}

public enum Chirality: String, Codable {
    case left, right
}

// ─── Normalized hand ──────────────────────────────────────────────────────────

/// Platform-neutral hand data produced by the adapter layer.
/// Both positions and orientations are always populated on the ARKit path.
public struct NormalizedHand {
    public let hand:               Chirality
    public let joints:             [JointName: Vec3]
    public let orientations:       [JointName: Quat]
    public let trackingConfidence: Float
}

/// One frame of hand data — either or both hands may be present.
public struct HandFrame {
    public let timestamp: Double
    public var left:  NormalizedHand?
    public var right: NormalizedHand?

    public init(timestamp: Double, left: NormalizedHand? = nil, right: NormalizedHand? = nil) {
        self.timestamp = timestamp
        self.left  = left
        self.right = right
    }
}

// ─── Policy types (Codable for JSON loading) ──────────────────────────────────

public struct TemporalConfig: Codable {
    public let sustainMs:  Int?
    public let cooldownMs: Int?

    enum CodingKeys: String, CodingKey {
        case sustainMs  = "sustain_ms"
        case cooldownMs = "cooldown_ms"
    }
}

public enum Condition: Codable {
    case fingerShape(FingerShapeCondition)
    case distance(DistanceCondition)
    case palmFacing(PalmFacingCondition)

    // Custom decode: branch on "type" field
    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: TypeKey.self)
        let type_ = try container.decode(String.self, forKey: .type)
        switch type_ {
        case "finger_shape": self = .fingerShape(try FingerShapeCondition(from: decoder))
        case "distance":     self = .distance(try DistanceCondition(from: decoder))
        case "palm_facing":  self = .palmFacing(try PalmFacingCondition(from: decoder))
        default: throw DecodingError.dataCorruptedError(
            forKey: .type, in: container,
            debugDescription: "Unknown condition type: \(type_)"
        )
        }
    }

    public func encode(to encoder: Encoder) throws {
        switch self {
        case .fingerShape(let c): try c.encode(to: encoder)
        case .distance(let c):    try c.encode(to: encoder)
        case .palmFacing(let c):  try c.encode(to: encoder)
        }
    }

    private enum TypeKey: String, CodingKey { case type }
}

public struct FingerShapeCondition: Codable {
    public let type:           String
    public let finger:         FingerName
    public let metric:         FingerMetric
    public let target:         Float
    public let upperTolerance: Float
    public let lowerTolerance: Float
    public let buffer:         Float?
}

public struct DistanceCondition: Codable {
    public let type:           String
    public let jointA:         JointName
    public let jointB:         JointName
    public let target:         Float
    public let upperTolerance: Float
    public let lowerTolerance: Float
    public let buffer:         Float?

    enum CodingKeys: String, CodingKey {
        case type, target, upperTolerance = "upper_tolerance", lowerTolerance = "lower_tolerance", buffer
        case jointA = "joint_a", jointB = "joint_b"
    }
}

public struct PalmFacingCondition: Codable {
    public let type:      String
    public let direction: PalmDirection
}

public enum PalmDirection: String, Codable {
    case up, down, camera, away
}

public struct GestureDefinition: Codable {
    public let tag:        String
    public let hand:       HandTarget
    public let conditions: [Condition]
    public let temporal:   TemporalConfig?
}

public enum HandTarget: String, Codable, Sendable {
    case left, right, any, both
}

public struct Policy: Codable {
    public let version:  String
    public let gestures: [GestureDefinition]
}

// ─── Engine output ────────────────────────────────────────────────────────────

public enum GestureState: String, Codable, Sendable {
    case began, changed, ended
}

public struct GestureResult {
    public let tag:        String
    public let confidence: Float
    public let hand:       HandTarget
    public let state:      GestureState
}

public struct TriggerOutput {
    public let timestamp: Double
    public let gestures:  [GestureResult]
}
