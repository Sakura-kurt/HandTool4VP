export type Vec3 = { x: number; y: number; z: number }

export type JointName =
  | "wrist"
  | "thumbMetacarpal" | "thumbProximal" | "thumbDistal" | "thumbTip"
  | "indexMetacarpal" | "indexProximal" | "indexIntermediate" | "indexDistal" | "indexTip"
  | "middleMetacarpal" | "middleProximal" | "middleIntermediate" | "middleDistal" | "middleTip"
  | "ringMetacarpal" | "ringProximal" | "ringIntermediate" | "ringDistal" | "ringTip"
  | "littleMetacarpal" | "littleProximal" | "littleIntermediate" | "littleDistal" | "littleTip"

export type FingerName = "thumb" | "index" | "middle" | "ring" | "little"

export type FingerMetric = "fullCurl" | "baseCurl" | "tipCurl" | "pinch" | "spread"

export type NormalizedHand = {
  hand: "left" | "right"
  joints: Record<JointName, Vec3>
  trackingConfidence: number
}

export type HandFrame = {
  timestamp: number
  left?: NormalizedHand
  right?: NormalizedHand
}

export type Condition =
  | {
      type: "finger_shape"
      finger: FingerName
      metric: FingerMetric
      target: number
      upperTolerance: number
      lowerTolerance: number
      buffer?: number
    }
  | {
      type: "distance"
      joint_a: JointName
      joint_b: JointName
      target: number
      upperTolerance: number
      lowerTolerance: number
      buffer?: number
    }
  | {
      type: "palm_facing"
      direction: "up" | "down" | "camera" | "away"
    }

export type TemporalConfig = {
  sustain_ms?: number
  cooldown_ms?: number
}

export type GestureDefinition = {
  tag: string
  hand: "left" | "right" | "any" | "both"
  conditions: Condition[]
  temporal?: TemporalConfig
}

export type Policy = {
  version: string
  gestures: GestureDefinition[]
}

export type GestureState = "began" | "changed" | "ended"

export type GestureResult = {
  tag: string
  confidence: number
  hand: "left" | "right" | "both"
  state: GestureState
}

export type TriggerOutput = {
  timestamp: number
  gestures: GestureResult[]
}
