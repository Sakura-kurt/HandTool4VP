import type { NormalizedHand, HandFrame, JointName, Vec3 } from "./types.js"

// ─── WebXR joint name → standard JointName ───────────────────────────────────

const WEBXR_TO_STANDARD: Record<string, JointName> = {
  "wrist": "wrist",
  "thumb-metacarpal":                   "thumbMetacarpal",
  "thumb-phalanx-proximal":             "thumbProximal",
  "thumb-phalanx-distal":               "thumbDistal",
  "thumb-tip":                          "thumbTip",
  "index-finger-metacarpal":            "indexMetacarpal",
  "index-finger-phalanx-proximal":      "indexProximal",
  "index-finger-phalanx-intermediate":  "indexIntermediate",
  "index-finger-phalanx-distal":        "indexDistal",
  "index-finger-tip":                   "indexTip",
  "middle-finger-metacarpal":           "middleMetacarpal",
  "middle-finger-phalanx-proximal":     "middleProximal",
  "middle-finger-phalanx-intermediate": "middleIntermediate",
  "middle-finger-phalanx-distal":       "middleDistal",
  "middle-finger-tip":                  "middleTip",
  "ring-finger-metacarpal":             "ringMetacarpal",
  "ring-finger-phalanx-proximal":       "ringProximal",
  "ring-finger-phalanx-intermediate":   "ringIntermediate",
  "ring-finger-phalanx-distal":         "ringDistal",
  "ring-finger-tip":                    "ringTip",
  "pinky-finger-metacarpal":            "littleMetacarpal",
  "pinky-finger-phalanx-proximal":      "littleProximal",
  "pinky-finger-phalanx-intermediate":  "littleIntermediate",
  "pinky-finger-phalanx-distal":        "littleDistal",
  "pinky-finger-tip":                   "littleTip",
}

// Joints that must have real poses from the XRFrame.
// Tips and distals are allowed to be filled by fallback.
const ESSENTIAL_JOINTS = new Set<JointName>([
  "wrist",
  "thumbMetacarpal",  "thumbProximal",
  "indexMetacarpal",  "indexProximal",  "indexIntermediate",
  "middleMetacarpal", "middleProximal", "middleIntermediate",
  "ringMetacarpal",   "ringProximal",   "ringIntermediate",
  "littleMetacarpal", "littleProximal", "littleIntermediate",
])

// Fallback chain for tip/distal joints when occluded
const FALLBACK: Partial<Record<JointName, JointName[]>> = {
  thumbTip:     ["thumbDistal",        "thumbProximal"],
  thumbDistal:  ["thumbProximal",      "thumbMetacarpal"],
  indexTip:     ["indexDistal",        "indexIntermediate"],
  indexDistal:  ["indexIntermediate",  "indexProximal"],
  middleTip:    ["middleDistal",       "middleIntermediate"],
  middleDistal: ["middleIntermediate", "middleProximal"],
  ringTip:      ["ringDistal",         "ringIntermediate"],
  ringDistal:   ["ringIntermediate",   "ringProximal"],
  littleTip:    ["littleDistal",       "littleIntermediate"],
  littleDistal: ["littleIntermediate", "littleProximal"],
}

// ─── Debug types ──────────────────────────────────────────────────────────────

export interface HandAdapterDebug {
  hand: "left" | "right"
  /** Joints with a real pose from the XRFrame */
  tracked: number
  /** Joints filled from the fallback chain (occluded) */
  fallback: number
  /** Whether the hand passed geometry validation */
  valid: boolean
  /** Reason for rejection, if not valid */
  reason?: string
}

export interface FrameAdapterDebug {
  /** Total XRInputSource entries seen this frame */
  inputSources: number
  /** Sources that had .hand data */
  handsWithData: number
  left?: HandAdapterDebug
  right?: HandAdapterDebug
}

// ─── WebXRHandAdapter ─────────────────────────────────────────────────────────

/**
 * Self-contained WebXR → HandFrame adapter for Vision Pro (and any WebXR device).
 *
 * Responsibilities:
 *   1. Iterate input sources and extract XRHand joint poses
 *   2. Fill occluded tip/distal joints via a fallback chain
 *   3. Validate geometry before passing data to the engine
 *   4. Expose per-frame debug info when debugMode is true
 */
export class WebXRHandAdapter {
  /** Enable to populate lastDebug each frame */
  debugMode: boolean

  private _lastDebug: FrameAdapterDebug | null = null

  constructor(options: { debugMode?: boolean } = {}) {
    this.debugMode = options.debugMode ?? false
  }

  /** Last frame's debug snapshot (only populated when debugMode = true) */
  get lastDebug(): FrameAdapterDebug | null {
    return this._lastDebug
  }

  /**
   * Process an XRFrame and return a HandFrame ready for PolicyEngine.
   * Handles input source iteration, joint extraction, fallback, and validation.
   */
  process(
    frame: XRFrame,
    inputSources: Iterable<XRInputSource>,
    referenceSpace: XRReferenceSpace
  ): HandFrame {
    const handFrame: HandFrame = { timestamp: performance.now() }
    const debug: FrameAdapterDebug = { inputSources: 0, handsWithData: 0 }

    for (const source of inputSources) {
      debug.inputSources++
      if (!source.hand) continue
      if (source.handedness !== "left" && source.handedness !== "right") continue

      debug.handsWithData++
      const { hand, handDebug } = this._convertHand(
        source.hand, frame, referenceSpace, source.handedness
      )

      if (this.debugMode) {
        if (source.handedness === "left") debug.left = handDebug
        else debug.right = handDebug
      }

      if (hand !== null) {
        if (source.handedness === "left") handFrame.left = hand
        else handFrame.right = hand
      }
    }

    if (this.debugMode) this._lastDebug = debug
    return handFrame
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private _convertHand(
    xrHand: XRHand,
    frame: XRFrame,
    referenceSpace: XRReferenceSpace,
    handedness: "left" | "right"
  ): { hand: NormalizedHand | null; handDebug: HandAdapterDebug } {
    const handDebug: HandAdapterDebug = {
      hand: handedness, tracked: 0, fallback: 0, valid: false,
    }

    if (frame.getJointPose === undefined) {
      handDebug.reason = "getJointPose not available on XRFrame"
      return { hand: null, handDebug }
    }

    const joints: Partial<Record<JointName, Vec3>> = {}

    // Step 1 — collect all joints that have real poses
    for (const [webxrName, standardName] of Object.entries(WEBXR_TO_STANDARD)) {
      const jointSpace = (xrHand as unknown as Map<string, XRJointSpace>).get(webxrName)
      if (jointSpace === undefined) continue

      const pose = frame.getJointPose(jointSpace, referenceSpace)
      if (pose == null) continue  // occluded — try fallback below

      handDebug.tracked++
      const { x, y, z } = pose.transform.position
      joints[standardName] = { x, y, z }
    }

    // Step 2 — essential joints must be real; no fallback for these
    for (const name of ESSENTIAL_JOINTS) {
      if (joints[name] === undefined) {
        handDebug.reason = `essential joint missing: ${name} (${handDebug.tracked}/25 joints tracked)`
        return { hand: null, handDebug }
      }
    }

    // Step 3 — fill occluded tip/distal joints from fallback chain
    for (const [name, fallbacks] of Object.entries(FALLBACK) as [JointName, JointName[]][]) {
      if (joints[name] !== undefined) continue
      for (const fb of fallbacks) {
        if (joints[fb] !== undefined) {
          joints[name] = joints[fb]
          handDebug.fallback++
          break
        }
      }
      if (joints[name] === undefined) {
        handDebug.reason = `no fallback resolved for ${name}`
        return { hand: null, handDebug }
      }
    }

    const normalized: NormalizedHand = {
      hand: handedness,
      joints: joints as Record<JointName, Vec3>,
      trackingConfidence: handDebug.tracked / 25,
    }

    // Step 4 — geometry validation
    const validation = this._validate(normalized)
    if (!validation.valid) {
      if (validation.reason !== undefined) handDebug.reason = validation.reason
      return { hand: null, handDebug }
    }

    handDebug.valid = true
    return { hand: normalized, handDebug }
  }

  /**
   * Validates that joint positions are geometrically plausible.
   * Catches all-zero positions (bad tracking) and NaN from corrupt data.
   */
  private _validate(hand: NormalizedHand): { valid: boolean; reason?: string } {
    // All positions must be finite
    for (const [name, pos] of Object.entries(hand.joints)) {
      if (!isFinite(pos.x) || !isFinite(pos.y) || !isFinite(pos.z)) {
        return { valid: false, reason: `${name}: non-finite position` }
      }
    }

    // Wrist → index proximal distance must be in human range (3 – 20 cm)
    const w  = hand.joints.wrist
    const ip = hand.joints.indexProximal
    const dist = Math.sqrt((ip.x-w.x)**2 + (ip.y-w.y)**2 + (ip.z-w.z)**2)
    if (dist < 0.03 || dist > 0.20) {
      return { valid: false, reason: `wrist→indexProximal: ${dist.toFixed(3)}m (expect 0.03–0.20m)` }
    }

    return { valid: true }
  }
}

// ─── Legacy function API (kept for backward compatibility) ────────────────────

const _legacyAdapter = new WebXRHandAdapter()

/** @deprecated Use WebXRHandAdapter instead */
export function fromXRHand(
  xrHand: XRHand,
  frame: XRFrame,
  referenceSpace: XRReferenceSpace,
  handedness: "left" | "right"
): NormalizedHand | null {
  const { hand } = (_legacyAdapter as unknown as {
    _convertHand: (a: XRHand, b: XRFrame, c: XRReferenceSpace, d: "left" | "right") => { hand: NormalizedHand | null; handDebug: HandAdapterDebug }
  })._convertHand(xrHand, frame, referenceSpace, handedness)
  return hand
}