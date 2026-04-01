import ARKit
import simd

// ─── ARKit joint name → standard JointName ───────────────────────────────────

private let ARKIT_TO_STANDARD: [HandSkeleton.JointName: JointName] = [
    .wrist:                              .wrist,

    // Thumb
    .thumbKnuckle:                       .thumbMetacarpal,
    .thumbIntermediateBase:              .thumbProximal,
    .thumbIntermediateTip:               .thumbDistal,
    .thumbTip:                           .thumbTip,

    // Index
    .indexFingerMetacarpal:              .indexMetacarpal,
    .indexFingerKnuckle:                 .indexProximal,
    .indexFingerIntermediateBase:        .indexIntermediate,
    .indexFingerIntermediateTip:         .indexDistal,
    .indexFingerTip:                     .indexTip,

    // Middle
    .middleFingerMetacarpal:             .middleMetacarpal,
    .middleFingerKnuckle:                .middleProximal,
    .middleFingerIntermediateBase:       .middleIntermediate,
    .middleFingerIntermediateTip:        .middleDistal,
    .middleFingerTip:                    .middleTip,

    // Ring
    .ringFingerMetacarpal:               .ringMetacarpal,
    .ringFingerKnuckle:                  .ringProximal,
    .ringFingerIntermediateBase:         .ringIntermediate,
    .ringFingerIntermediateTip:          .ringDistal,
    .ringFingerTip:                      .ringTip,

    // Little
    .littleFingerMetacarpal:             .littleMetacarpal,
    .littleFingerKnuckle:                .littleProximal,
    .littleFingerIntermediateBase:       .littleIntermediate,
    .littleFingerIntermediateTip:        .littleDistal,
    .littleFingerTip:                    .littleTip,
]


// ─── ARKitAdapter ─────────────────────────────────────────────────────────────

/// Converts ARKit HandAnchor updates into NormalizedHand values
/// ready for the PolicyEngine.
public struct ARKitAdapter {

    public init() {}

    /// Convert a HandAnchor into a NormalizedHand.
    /// Returns nil if essential joints are missing or geometry is invalid.
    public func convert(_ anchor: HandAnchor) -> NormalizedHand? {
        guard anchor.isTracked else { return nil }
        guard let skeleton = anchor.handSkeleton else { return nil }

        var joints:       [JointName: Vec3] = [:]
        var orientations: [JointName: Quat] = [:]
        var trackedCount = 0

        for (arkitName, standardName) in ARKIT_TO_STANDARD {
            let joint = skeleton.joint(arkitName)

            // Position: world space (originFromAnchor × anchorFromJoint), take last column
            let world = anchor.originFromAnchorTransform * joint.anchorFromJointTransform
            joints[standardName] = Vec3(world.columns.3.x, world.columns.3.y, world.columns.3.z)

            // Orientation: parent-relative rotation — directly encodes the bend at this joint.
            // Matches the glove sample: simd_quatf(joint.parentFromJointTransform)
            orientations[standardName] = Quat(joint.parentFromJointTransform)

            // Count only actively tracked joints for the confidence score
            if joint.isTracked { trackedCount += 1 }
        }

        let chirality: Chirality = anchor.chirality == .left ? .left : .right

        return NormalizedHand(
            hand:               chirality,
            joints:             joints,
            orientations:       orientations,
            trackingConfidence: Float(trackedCount) / Float(ARKIT_TO_STANDARD.count)
        )
    }
}
