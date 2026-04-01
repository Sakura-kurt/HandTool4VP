import type {
  Policy,
  HandFrame,
  TriggerOutput,
  GestureResult,
  GestureState,
  NormalizedHand,
  GestureDefinition,
} from "./types.js"
import { evaluateGesture } from "./evaluator.js"

// ---------------------------------------------------------------------------
// Internal per-gesture-per-hand temporal state
// ---------------------------------------------------------------------------

interface GestureTrack {
  /** Current lifecycle state; undefined means not yet active. */
  lifecycleState: GestureState | null
  /** Timestamp when confidence first crossed 0.5 (used for sustain check). */
  activeSince: number | null
  /** Timestamp when the gesture last ended (used for cooldown check). */
  endedAt: number | null
}

function makeKey(tag: string, hand: "left" | "right" | "both"): string {
  return `${tag}:${hand}`
}

const CONFIDENCE_THRESHOLD = 0.5

// ---------------------------------------------------------------------------
// PolicyEngine
// ---------------------------------------------------------------------------

export class PolicyEngine {
  private policy: Policy
  /** Map from "tag:hand" → temporal track */
  private tracks: Map<string, GestureTrack> = new Map()

  constructor(policy: Policy) {
    this.policy = policy
  }

  /** Replace the active policy and reset all temporal state. */
  loadPolicy(policy: Policy): void {
    this.policy = policy
    this.tracks.clear()
  }

  /**
   * Main entry point — call every animation frame.
   * Evaluates all gestures against the provided HandFrame and returns
   * a TriggerOutput containing all gestures with confidence > 0,
   * sorted by confidence descending.
   */
  process(frame: HandFrame): TriggerOutput {
    const results: GestureResult[] = []
    const now = frame.timestamp

    for (const gesture of this.policy.gestures) {
      if (gesture.hand === "both") {
        // Both hands must satisfy — use the minimum score so neither hand can carry the other.
        if (frame.left && frame.right) {
          const score = Math.min(
            evaluateGesture(gesture, frame.left),
            evaluateGesture(gesture, frame.right)
          )
          const key = makeKey(gesture.tag, "both")
          const track = this.getOrCreateTrack(key)
          const result = this.advanceTrack(gesture, track, score, now, "both")
          if (result !== null) results.push(result)
        }
        continue
      }

      for (const { hand, side } of this.resolveHands(gesture, frame)) {
        const score = evaluateGesture(gesture, hand)
        const key = makeKey(gesture.tag, side)
        const track = this.getOrCreateTrack(key)
        const result = this.advanceTrack(gesture, track, score, now, side)
        if (result !== null) results.push(result)
      }
    }

    // Sort by confidence descending
    results.sort((a, b) => b.confidence - a.confidence)

    return { timestamp: now, gestures: results }
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private resolveHands(
    gesture: GestureDefinition,
    frame: HandFrame
  ): Array<{ hand: NormalizedHand; side: "left" | "right" }> {
    const out: Array<{ hand: NormalizedHand; side: "left" | "right" }> = []

    if ((gesture.hand === "left" || gesture.hand === "any") && frame.left) {
      out.push({ hand: frame.left, side: "left" })
    }
    if ((gesture.hand === "right" || gesture.hand === "any") && frame.right) {
      out.push({ hand: frame.right, side: "right" })
    }

    return out
  }

  private getOrCreateTrack(key: string): GestureTrack {
    let track = this.tracks.get(key)
    if (track === undefined) {
      track = { lifecycleState: null, activeSince: null, endedAt: null }
      this.tracks.set(key, track)
    }
    return track
  }

  private advanceTrack(
    gesture: GestureDefinition,
    track: GestureTrack,
    score: number,
    now: number,
    side: "left" | "right" | "both"
  ): GestureResult | null {
    const sustainMs = gesture.temporal?.sustain_ms ?? 0
    const cooldownMs = gesture.temporal?.cooldown_ms ?? 0
    const active = score >= CONFIDENCE_THRESHOLD

    if (!active) {
      // Gesture not firing
      if (track.lifecycleState !== null && track.lifecycleState !== "ended") {
        // Was active — emit "ended" once
        track.lifecycleState = "ended"
        track.endedAt = now
        track.activeSince = null
        return { tag: gesture.tag, confidence: score, hand: side, state: "ended" }
      }
      // Already ended or never started; reset ended state if cooldown elapsed
      if (track.lifecycleState === "ended" && track.endedAt !== null) {
        if (now - track.endedAt >= cooldownMs) {
          track.lifecycleState = null
          track.endedAt = null
        }
      }
      // Only include in output if score > 0 and not in cooldown
      if (score > 0 && track.lifecycleState === null) {
        return { tag: gesture.tag, confidence: score, hand: side, state: "ended" }
      }
      return null
    }

    // Gesture is firing (score >= threshold)

    // Check cooldown — don't re-trigger while in cooldown
    if (track.lifecycleState === "ended" || track.lifecycleState === null) {
      if (track.endedAt !== null && now - track.endedAt < cooldownMs) {
        // Still in cooldown; suppress
        return null
      }
    }

    if (track.lifecycleState === null || track.lifecycleState === "ended") {
      // Starting a new activation
      if (track.activeSince === null) {
        track.activeSince = now
      }
      const elapsed = now - track.activeSince
      if (elapsed >= sustainMs) {
        // Sustain condition met — emit "began"
        track.lifecycleState = "began"
        return { tag: gesture.tag, confidence: score, hand: side, state: "began" }
      }
      // Still waiting for sustain — include in output with current score but no lifecycle state change
      return { tag: gesture.tag, confidence: score, hand: side, state: "began" }
    }

    if (track.lifecycleState === "began") {
      // Transition to "changed" after the first "began" frame
      track.lifecycleState = "changed"
      return { tag: gesture.tag, confidence: score, hand: side, state: "changed" }
    }

    // lifecycleState === "changed"
    return { tag: gesture.tag, confidence: score, hand: side, state: "changed" }
  }
}
