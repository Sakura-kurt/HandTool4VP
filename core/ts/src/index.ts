// Public API — re-export everything consumers need

// Types
export type {
  Vec3,
  JointName,
  FingerName,
  FingerMetric,
  NormalizedHand,
  HandFrame,
  Condition,
  TemporalConfig,
  GestureDefinition,
  Policy,
  GestureState,
  GestureResult,
  TriggerOutput,
} from "./types.js"

// Measurement primitives
export {
  distance,
  fingerCurl,
  fingerBaseCurl,
  fingerTipCurl,
  pinchStrength,
  fingerSpread,
  getFingerMetric,
  palmFacingScore,
  angle,
  subtract,
  dot,
  cross,
  magnitude,
  normalize,
} from "./measurement.js"

// Evaluator
export { evaluateCondition, evaluateGesture } from "./evaluator.js"

// Engine
export { PolicyEngine } from "./engine.js"

// WebXR adapter
export { WebXRHandAdapter, fromXRHand } from "./webxr-adapter.js"
export type { FrameAdapterDebug, HandAdapterDebug } from "./webxr-adapter.js"

// High-level trigger
export { HandTrigger } from "./trigger.js"
export type { GestureEvent } from "./trigger.js"