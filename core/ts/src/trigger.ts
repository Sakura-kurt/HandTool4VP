import type { Policy, GestureResult, GestureState } from "./types.js"
import { PolicyEngine } from "./engine.js"
import { WebXRHandAdapter } from "./webxr-adapter.js"

// ─── Public event type ────────────────────────────────────────────────────────

/** Delivered to the developer's callback whenever a gesture changes state. */
export type GestureEvent = {
  tag:        string
  hand:       "left" | "right" | "both"
  state:      GestureState   // "began" | "changed" | "ended"
  confidence: number         // 0.0 – 1.0
}

type GestureListener = (event: GestureEvent) => void

// ─── HandTrigger ──────────────────────────────────────────────────────────────

/**
 * High-level entry point for developers.
 *
 * Owns the WebXR frame loop, the hand adapter, and the policy engine.
 * Developers register event callbacks and call start() — everything else
 * is handled internally.
 *
 * Usage:
 *   const trigger = new HandTrigger(session, refSpace, policy)
 *   trigger.on("began",   e => console.log(e.tag, e.confidence))
 *   trigger.on("ended",   e => console.log(e.tag, "done"))
 *   trigger.start()
 */
export class HandTrigger {
  private session:   XRSession
  private refSpace:  XRReferenceSpace
  private engine:    PolicyEngine
  private adapter:   WebXRHandAdapter
  private listeners: Map<GestureState, GestureListener[]> = new Map()
  private running  = false
  private rafHandle: number | null = null

  constructor(session: XRSession, refSpace: XRReferenceSpace, policy: Policy) {
    this.session  = session
    this.refSpace = refSpace
    this.engine   = new PolicyEngine(policy)
    this.adapter  = new WebXRHandAdapter()
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Register a callback for a gesture lifecycle state.
   * Returns `this` so calls can be chained:
   *   trigger.on("began", ...).on("ended", ...)
   */
  on(state: GestureState, listener: GestureListener): this {
    const list = this.listeners.get(state) ?? []
    list.push(listener)
    this.listeners.set(state, list)
    return this
  }

  /**
   * Remove a previously registered callback.
   */
  off(state: GestureState, listener: GestureListener): this {
    const list = this.listeners.get(state) ?? []
    this.listeners.set(state, list.filter(l => l !== listener))
    return this
  }

  /**
   * Start the frame loop. Safe to call multiple times — only starts once.
   * Automatically stops when the XR session ends.
   */
  start(): void {
    if (this.running) return
    this.running = true
    this.session.addEventListener("end", this._onSessionEnd)
    this.rafHandle = this.session.requestAnimationFrame(this._onFrame)
  }

  /**
   * Stop the frame loop manually.
   */
  stop(): void {
    if (!this.running) return
    this.running = false
    this.session.removeEventListener("end", this._onSessionEnd)
    if (this.rafHandle !== null) {
      this.session.cancelAnimationFrame(this.rafHandle)
      this.rafHandle = null
    }
  }

  /**
   * Swap in a new policy without restarting the session.
   * Resets all gesture state.
   */
  loadPolicy(policy: Policy): void {
    this.engine.loadPolicy(policy)
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private _onFrame = (_time: number, frame: XRFrame): void => {
    // Re-queue first so the loop continues even if something throws below
    this.rafHandle = this.session.requestAnimationFrame(this._onFrame)
    if (!this.running) return

    const handFrame = this.adapter.process(frame, this.session.inputSources, this.refSpace)
    const output    = this.engine.process(handFrame)

    for (const gesture of output.gestures) {
      this._emit(gesture)
    }
  }

  private _emit(gesture: GestureResult): void {
    const list = this.listeners.get(gesture.state)
    if (!list || list.length === 0) return
    const event: GestureEvent = {
      tag:        gesture.tag,
      hand:       gesture.hand,
      state:      gesture.state,
      confidence: gesture.confidence,
    }
    for (const listener of list) {
      listener(event)
    }
  }

  private _onSessionEnd = (): void => {
    this.stop()
  }
}
