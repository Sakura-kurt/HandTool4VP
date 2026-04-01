import { HandTrigger } from "@handtool4vp/core"
import type { Policy } from "@handtool4vp/core"

// ─── Policy ───────────────────────────────────────────────────────────────────
//
// Define your gestures here. Export this JSON from the GUI policy builder
// and paste it in, or load it from a file.

const policy: Policy = {
  version: "1.0",
  gestures: [
    {
      tag: "pinch",
      hand: "right",
      conditions: [
        {
          type: "finger_shape",
          finger: "index",
          metric: "pinch",
          target: 0.8,
          upperTolerance: 0.15,
          lowerTolerance: 0.3,
        },
      ],
      temporal: { sustain_ms: 80, cooldown_ms: 300 },
    },
    {
      tag: "point",
      hand: "any",
      conditions: [
        {
          type: "finger_shape",
          finger: "index",
          metric: "fullCurl",
          target: 0.0,
          upperTolerance: 0.2,
          lowerTolerance: 0.0,
        },
        {
          type: "finger_shape",
          finger: "middle",
          metric: "fullCurl",
          target: 1.0,
          upperTolerance: 0.0,
          lowerTolerance: 0.4,
        },
      ],
    },
  ],
}

// ─── UI ───────────────────────────────────────────────────────────────────────

const startBtn = document.getElementById("start-btn") as HTMLButtonElement
const statusEl = document.getElementById("status")!
const logEl    = document.getElementById("event-log")!

const logLines: string[] = []

function log(msg: string): void {
  const ts = new Date().toLocaleTimeString("en-US", { hour12: false })
  logLines.push(`${ts}  ${msg}`)
  if (logLines.length > 30) logLines.shift()
  logEl.textContent = logLines.join("\n")
  logEl.scrollTop   = logEl.scrollHeight
}

// ─── Entry point ──────────────────────────────────────────────────────────────

startBtn.addEventListener("click", async () => {
  if (!navigator.xr) {
    statusEl.textContent = "WebXR not supported"
    return
  }

  const arSupported = await navigator.xr.isSessionSupported("immersive-ar")
  const mode = arSupported ? "immersive-ar" : "immersive-vr"

  try {
    startBtn.disabled    = true
    statusEl.textContent = "Starting…"

    const session  = await navigator.xr.requestSession(mode, {
      requiredFeatures: ["hand-tracking"],
    })

    const refSpace = await session.requestReferenceSpace("local-floor")
      .catch(() => session.requestReferenceSpace("local"))

    statusEl.textContent = `Active (${mode})`
    log(`Session started: ${mode}`)

    // ── HandTrigger — the only API a developer needs ──────────────────────────

    const trigger = new HandTrigger(session, refSpace, policy)

    trigger.on("began", (e) => {
      log(`↑ ${e.tag.padEnd(12)} ${e.hand.padEnd(6)} ${(e.confidence * 100).toFixed(0)}%`)
    })

    trigger.on("changed", (e) => {
      // "changed" fires every frame while the gesture is held.
      // Update your app state here — e.g. move an object, track position.
    })

    trigger.on("ended", (e) => {
      log(`↓ ${e.tag.padEnd(12)} ${e.hand}`)
    })

    trigger.start()

    // ── Session end ───────────────────────────────────────────────────────────

    session.addEventListener("end", () => {
      trigger.stop()
      startBtn.disabled    = false
      statusEl.textContent = "Session ended"
      log("Session ended")
    })

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    statusEl.textContent = `Error: ${msg}`
    log(`ERROR: ${msg}`)
    startBtn.disabled = false
  }
})
