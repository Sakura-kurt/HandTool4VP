import type { Policy, GestureResult, HandFrame, FingerName, Condition, NormalizedHand } from "@handtool4vp/core"
import { PolicyEngine, WebXRHandAdapter, getFingerMetric, evaluateCondition, distance } from "@handtool4vp/core"

// ─── UI elements ──────────────────────────────────────────────────────────────

const statusEl   = document.getElementById("status")!
const policyText = document.getElementById("policy-text") as HTMLTextAreaElement
const loadBtn    = document.getElementById("load-policy") as HTMLButtonElement
const enterBtn   = document.getElementById("enter-xr") as HTMLButtonElement
const debugEl    = document.getElementById("debug-log")!

let engine: PolicyEngine | null = null
let loadedPolicy: Policy | null = null
let supportedMode: "immersive-ar" | "immersive-vr" | null = null

// Check session support at page load (not inside click handler — consumes user gesture)
if (navigator.xr) {
  navigator.xr.isSessionSupported("immersive-ar")
    .then(ok => {
      if (ok) { supportedMode = "immersive-ar"; log("AR supported") }
      else return navigator.xr!.isSessionSupported("immersive-vr")
    })
    .then(ok => {
      if (ok && !supportedMode) { supportedMode = "immersive-vr"; log("VR supported") }
      if (!supportedMode) log("WARNING: no immersive mode supported")
    })
    .catch(() => log("WARNING: isSessionSupported failed"))
} else {
  log("WARNING: WebXR not available")
}

// ─── Debug log ────────────────────────────────────────────────────────────────

const logLines: string[] = []

function log(msg: string): void {
  const ts = new Date().toLocaleTimeString("en-US", { hour12: false })
  logLines.push(`${ts}  ${msg}`)
  if (logLines.length > 12) logLines.shift()
  console.log("[HT4VP]", msg)
  debugEl.textContent = logLines.join("\n")
}

// ─── Policy loader ────────────────────────────────────────────────────────────

loadBtn.addEventListener("click", () => {
  try {
    const policy = JSON.parse(policyText.value) as Policy
    engine = new PolicyEngine(policy)
    loadedPolicy = policy
    statusEl.className = "ok"
    statusEl.textContent = `✓ ${policy.gestures.length} gesture(s) loaded`
    enterBtn.disabled = false
    log(`Policy loaded: ${policy.gestures.map(g => g.tag).join(", ")}`)
  } catch {
    statusEl.className = "err"
    statusEl.textContent = "✗ Invalid JSON"
    log("Policy load failed: invalid JSON")
  }
})

// ─── 2D canvas — gesture HUD drawn as an image ───────────────────────────────

const W = 1024, H = 720
const textCanvas = document.createElement("canvas")
textCanvas.width = W
textCanvas.height = H
const ctx2d = textCanvas.getContext("2d")!

import type { FrameAdapterDebug } from "@handtool4vp/core"

// ─── HUD layout ───────────────────────────────────────────────────────────────

const GESTURE_H    = 110  // active gesture cards
const EVALUATOR_H  = 240  // per-condition scores
const METRICS_H    = 300  // finger metric table
const STATUS_H     = 60   // adapter status bar
// total = 710 ≈ H (720)

const FINGERS: FingerName[] = ["thumb", "index", "middle", "ring", "little"]

function metricColor(v: number): string {
  if (v > 0.65) return "#4ade80"
  if (v > 0.35) return "#facc15"
  return "#94a3b8"
}

function scoreColor(s: number): string {
  if (s > 0.65) return "#4ade80"
  if (s > 0.30) return "#facc15"
  return "#f87171"
}

function condLabel(c: Condition): string {
  switch (c.type) {
    case "finger_shape": return `${c.finger} ${c.metric}  t:${c.target.toFixed(2)}`
    case "distance":     return `${c.joint_a.slice(0,8)}→${c.joint_b.slice(0,8)}  t:${c.target.toFixed(3)}m`
    case "palm_facing":  return `palm → ${c.direction}`
  }
}

function condActual(c: Condition, hand: NormalizedHand): string {
  switch (c.type) {
    case "finger_shape": return getFingerMetric(hand, c.finger, c.metric).toFixed(2)
    case "distance":     return distance(hand.joints[c.joint_a], hand.joints[c.joint_b]).toFixed(3)
    case "palm_facing":  return ""
  }
}

function drawEvaluatorDebug(policy: Policy, handFrame: HandFrame, y: number): void {
  ctx2d.fillStyle = "rgba(6,6,6,0.85)"
  ctx2d.fillRect(0, y, W, EVALUATOR_H)
  ctx2d.fillStyle = "rgba(255,255,255,0.06)"
  ctx2d.fillRect(0, y, W, 1)

  ctx2d.fillStyle = "#334155"
  ctx2d.font = "11px monospace"
  ctx2d.textAlign = "left"
  ctx2d.fillText("EVALUATOR", 16, y + 14)

  let curY = y + 20

  for (const gesture of policy.gestures.slice(0, 3)) {
    if (curY >= y + EVALUATOR_H - 8) break

    const hand = gesture.hand === "left"  ? handFrame.left
               : gesture.hand === "right" ? handFrame.right
               : (handFrame.right ?? handFrame.left)

    const overall = hand
      ? gesture.conditions.reduce((s, c) => s + evaluateCondition(c, hand), 0) / gesture.conditions.length
      : 0

    // Gesture header
    ctx2d.fillStyle = "#e2e8f0"
    ctx2d.font = "bold 15px monospace"
    ctx2d.textAlign = "left"
    ctx2d.fillText(gesture.tag, 16, curY + 15)

    const hbX = 220, hbW = W - 330, hbH = 9
    ctx2d.fillStyle = "rgba(255,255,255,0.08)"
    ctx2d.fillRect(hbX, curY + 5, hbW, hbH)
    ctx2d.fillStyle = scoreColor(overall)
    ctx2d.fillRect(hbX, curY + 5, Math.max(2, hbW * overall), hbH)
    ctx2d.textAlign = "right"
    ctx2d.font = "bold 13px monospace"
    ctx2d.fillText(overall.toFixed(2), W - 16, curY + 15)
    curY += 22

    if (!hand) {
      ctx2d.fillStyle = "#475569"
      ctx2d.font = "12px monospace"
      ctx2d.textAlign = "left"
      ctx2d.fillText("  no hand", 28, curY + 13)
      curY += 18
    } else {
      for (const cond of gesture.conditions) {
        if (curY >= y + EVALUATOR_H - 4) break
        const score  = evaluateCondition(cond, hand)
        const actual = condActual(cond, hand)
        const label  = condLabel(cond)

        ctx2d.fillStyle = "#475569"
        ctx2d.font = "12px monospace"
        ctx2d.textAlign = "left"
        ctx2d.fillText(label, 28, curY + 13)

        if (actual !== "") {
          ctx2d.fillStyle = "#64748b"
          ctx2d.fillText(`= ${actual}`, 420, curY + 13)
        }

        const sbX = 510, sbW = W - 610, sbH = 7
        ctx2d.fillStyle = "rgba(255,255,255,0.06)"
        ctx2d.fillRect(sbX, curY + 3, sbW, sbH)
        ctx2d.fillStyle = scoreColor(score)
        ctx2d.fillRect(sbX, curY + 3, Math.max(2, sbW * score), sbH)
        ctx2d.textAlign = "right"
        ctx2d.font = "bold 12px monospace"
        ctx2d.fillText(score.toFixed(2), W - 16, curY + 13)
        curY += 19
      }
    }
    curY += 5  // gap between gestures
  }
}

function drawMetricBar(x: number, y: number, w: number, h: number, v: number): void {
  ctx2d.fillStyle = "rgba(255,255,255,0.08)"
  ctx2d.fillRect(x, y, w, h)
  ctx2d.fillStyle = metricColor(v)
  ctx2d.fillRect(x, y, Math.max(2, w * v), h)
}

function drawHandMetrics(hand: NormalizedHand | undefined, x: number, y: number, w: number, label: string): void {
  ctx2d.fillStyle = hand ? "#e2e8f0" : "#444"
  ctx2d.font = "bold 18px monospace"
  ctx2d.textAlign = "left"
  ctx2d.fillText(label, x + 10, y + 22)

  if (!hand) {
    ctx2d.fillStyle = "#444"
    ctx2d.font = "16px monospace"
    ctx2d.fillText("no data", x + 10, y + 52)
    return
  }

  // Column headers
  ctx2d.fillStyle = "#475569"
  ctx2d.font = "13px monospace"
  const barW = Math.floor(w * 0.26)
  const curlX  = x + 108
  const pinchX = x + w - barW - 56
  ctx2d.fillText("curl",  curlX,  y + 42)
  ctx2d.fillText("pinch", pinchX, y + 42)

  const rowH = Math.floor((METRICS_H - 52) / FINGERS.length)

  FINGERS.forEach((finger, i) => {
    const ry   = y + 50 + i * rowH
    const curl  = getFingerMetric(hand, finger, "fullCurl")
    const pinch = getFingerMetric(hand, finger, "pinch")

    ctx2d.fillStyle = "#64748b"
    ctx2d.font = "15px monospace"
    ctx2d.textAlign = "left"
    ctx2d.fillText(finger, x + 10, ry + 15)

    drawMetricBar(curlX,  ry + 2, barW, 12, curl)
    ctx2d.fillStyle = metricColor(curl)
    ctx2d.font = "bold 14px monospace"
    ctx2d.fillText(curl.toFixed(2), curlX + barW + 4, ry + 14)

    drawMetricBar(pinchX, ry + 2, barW, 12, pinch)
    ctx2d.fillStyle = metricColor(pinch)
    ctx2d.fillText(pinch.toFixed(2), pinchX + barW + 4, ry + 14)
  })
}

function drawHUD(
  gestures: GestureResult[],
  adapterDebug: FrameAdapterDebug | null,
  handFrame: HandFrame
): void {
  ctx2d.clearRect(0, 0, W, H)

  const evaluatorY = GESTURE_H
  const metricsY2  = GESTURE_H + EVALUATOR_H
  const statusY    = GESTURE_H + EVALUATOR_H + METRICS_H

  // ── Gesture section ────────────────────────────────────────────────────────
  if (gestures.length === 0) {
    ctx2d.fillStyle = "rgba(255,255,255,0.18)"
    ctx2d.font = "22px system-ui"
    ctx2d.textAlign = "center"
    ctx2d.fillText("Waiting for gestures…", W / 2, GESTURE_H / 2 + 8)
  } else {
    const pad = 20, cardH = 80
    gestures.slice(0, 2).forEach((g, i) => {
      const y   = 8 + i * (cardH + 6)
      const pct = Math.min(1, Math.max(0, g.confidence))

      ctx2d.fillStyle = "rgba(15,15,15,0.88)"
      rrect(ctx2d, pad, y, W - pad * 2, cardH, 10); ctx2d.fill()

      ctx2d.fillStyle = "#fff"
      ctx2d.font = "bold 24px system-ui"
      ctx2d.textAlign = "left"
      ctx2d.fillText(g.tag, pad + 16, y + 28)

      ctx2d.fillStyle = "#888"
      ctx2d.font = "14px system-ui"
      ctx2d.fillText(`${g.hand} · ${g.state}`, pad + 16, y + 50)

      const bx = pad + 16, by = y + 60, bw = W - pad * 2 - 80, bh = 6
      ctx2d.fillStyle = "rgba(255,255,255,0.1)"
      rrect(ctx2d, bx, by, bw, bh, 3); ctx2d.fill()
      if (pct > 0) {
        ctx2d.fillStyle = "#2563eb"
        rrect(ctx2d, bx, by, Math.max(6, bw * pct), bh, 3); ctx2d.fill()
      }
      ctx2d.fillStyle = "#aaa"
      ctx2d.font = "13px system-ui"
      ctx2d.textAlign = "right"
      ctx2d.fillText(`${(pct * 100).toFixed(0)}%`, W - pad - 4, y + 70)
    })
  }

  // ── Evaluator section ──────────────────────────────────────────────────────
  if (loadedPolicy) drawEvaluatorDebug(loadedPolicy, handFrame, evaluatorY)

  // ── Metrics section ────────────────────────────────────────────────────────
  ctx2d.fillStyle = "rgba(255,255,255,0.06)"
  ctx2d.fillRect(0, metricsY2, W, 1)

  ctx2d.fillStyle = "rgba(8,8,8,0.7)"
  ctx2d.fillRect(0, metricsY2, W, METRICS_H)

  ctx2d.fillStyle = "rgba(255,255,255,0.06)"
  ctx2d.fillRect(W / 2, metricsY2, 1, METRICS_H)

  drawHandMetrics(handFrame.left,  0,     metricsY2, W / 2, "LEFT")
  drawHandMetrics(handFrame.right, W / 2, metricsY2, W / 2, "RIGHT")

  // ── Status bar ─────────────────────────────────────────────────────────────
  ctx2d.fillStyle = "rgba(10,10,10,0.9)"
  ctx2d.fillRect(0, statusY, W, STATUS_H)
  ctx2d.fillStyle = "rgba(255,255,255,0.06)"
  ctx2d.fillRect(0, statusY, W, 1)

  ctx2d.font = "18px monospace"
  ctx2d.textAlign = "left"

  if (!adapterDebug) {
    ctx2d.fillStyle = "#555"
    ctx2d.fillText("adapter: waiting…", 40, statusY + 30)
  } else {
    ctx2d.fillStyle = "#475569"
    ctx2d.fillText(`src:${adapterDebug.inputSources}  hands:${adapterDebug.handsWithData}`, 40, statusY + 28)

    const fmt = (d: FrameAdapterDebug["left"], side: string) =>
      !d ? `${side}—` : d.valid ? `${side}✓ ${d.tracked}/25` : `${side}✗ ${d.reason ?? "?"}`
    const col = (d: FrameAdapterDebug["left"]) => !d ? "#555" : d.valid ? "#4ade80" : "#f87171"

    ctx2d.fillStyle = col(adapterDebug.left)
    ctx2d.fillText(fmt(adapterDebug.left, "L "), 40, statusY + 58)
    ctx2d.fillStyle = col(adapterDebug.right)
    ctx2d.fillText(fmt(adapterDebug.right, "R "), W / 2, statusY + 58)
  }
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

// ─── Matrix helpers ───────────────────────────────────────────────────────────

/** Column-major 4×4 multiply: returns a * b */
function mat4mul(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16)
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[k * 4 + row]! * b[col * 4 + k]!
      o[col * 4 + row] = s
    }
  }
  return o
}

/**
 * Panel model matrix: places a quad of `width` × `height` metres at (px, py, pz).
 * Column-major, same convention as WebXR projection/view matrices.
 */
function panelModel(px: number, py: number, pz: number, width: number, height: number): Float32Array {
  const hw = width / 2, hh = height / 2
  // scale(hw, hh, 1) then translate(px, py, pz)
  return new Float32Array([
    hw, 0,  0, 0,
    0,  hh, 0, 0,
    0,  0,  1, 0,
    px, py, pz, 1,
  ])
}

// ─── WebGL renderer ───────────────────────────────────────────────────────────

interface GLRenderer {
  gl: WebGLRenderingContext
  renderView: (layer: XRWebGLLayer, view: XRView) => void
}

function buildRenderer(canvas: HTMLCanvasElement, panelY = 0.0): GLRenderer | null {
  const gl = canvas.getContext("webgl", { xrCompatible: true, alpha: true }) as WebGLRenderingContext | null
  if (!gl) return null

  // ── Shaders ──────────────────────────────────────────────────────────────
  const vs = `
    attribute vec2 aPos;
    attribute vec2 aUV;
    uniform mat4 uMVP;
    varying vec2 vUV;
    void main() {
      gl_Position = uMVP * vec4(aPos, 0.0, 1.0);
      vUV = aUV;
    }
  `
  const fs = `
    precision mediump float;
    uniform sampler2D uTex;
    varying vec2 vUV;
    void main() { gl_FragColor = texture2D(uTex, vUV); }
  `

  const mkShader = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s)
    return s
  }
  const prog = gl.createProgram()!
  gl.attachShader(prog, mkShader(gl.VERTEX_SHADER, vs))
  gl.attachShader(prog, mkShader(gl.FRAGMENT_SHADER, fs))
  gl.linkProgram(prog)
  gl.useProgram(prog)

  // ── Geometry: unit quad [-1..1] × [-1..1] ────────────────────────────────
  const verts = new Float32Array([-1,-1, 0,1,  1,-1, 1,1,  -1,1, 0,0,  1,1, 1,0])
  const buf = gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW)

  const aPos = gl.getAttribLocation(prog, "aPos")
  const aUV  = gl.getAttribLocation(prog, "aUV")
  gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0)
  gl.enableVertexAttribArray(aUV);  gl.vertexAttribPointer(aUV,  2, gl.FLOAT, false, 16, 8)

  // ── Texture ───────────────────────────────────────────────────────────────
  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.uniform1i(gl.getUniformLocation(prog, "uTex"), 0)

  // ── Blend for transparency ────────────────────────────────────────────────
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

  // Scissor test: limit gl.clear to the current viewport so stereo views
  // don't erase each other's pixels in the shared XR framebuffer.
  gl.enable(gl.SCISSOR_TEST)

  // Don't write depth values — visionOS uses the app's depth buffer to occlude
  // virtual content behind real-world objects. Without this, hands closer than
  // 1.5m hide the panel because the system compositor sees our panel's depth
  // and composites the hand mesh on top.
  gl.depthMask(false)

  const uMVP = gl.getUniformLocation(prog, "uMVP")!

  // Panel: 0.9m wide × 0.633m tall (1024×720 aspect), 1.5m forward.
  // panelY = 1.2 for local-floor (below avg eye height), 0 for local space.
  const model = panelModel(0, panelY, -1.5, 0.9, 0.633)

  const renderView = (layer: XRWebGLLayer, view: XRView): void => {
    const vp = layer.getViewport(view)
    if (!vp) return

    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer)
    gl.viewport(vp.x, vp.y, vp.width, vp.height)
    gl.scissor(vp.x, vp.y, vp.width, vp.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)

    const proj    = view.projectionMatrix as Float32Array
    const viewMat = view.transform.inverse.matrix as Float32Array
    const mvp     = mat4mul(proj, mat4mul(viewMat, model))

    gl.uniformMatrix4fv(uMVP, false, mvp)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  return { gl, renderView }
}

// ─── Enter XR ────────────────────────────────────────────────────────────────

enterBtn.addEventListener("click", async () => {
  if (!engine) return

  if (!navigator.xr || !supportedMode) {
    log("ERROR: no XR mode available")
    statusEl.className = "err"
    statusEl.textContent = "XR not supported"
    return
  }

  const mode = supportedMode

  try {
    log(`Requesting session: ${mode}`)
    const session = await navigator.xr.requestSession(mode, {
      requiredFeatures: ["hand-tracking"],
    })
    log("Session granted")

    // Determine reference space first so we can set the right panel Y.
    // local-floor: Y=0 is floor, panel at 1.2m = roughly chest height.
    // local/viewer: Y=0 is eye level, panel at 0 = straight ahead.
    let gotFloor = false
    const refSpace = await session.requestReferenceSpace("local-floor")
      .then(rs => { gotFloor = true; log("local-floor ok"); return rs })
      .catch(() => { log("local-floor unavailable, trying local"); return session.requestReferenceSpace("local") })
      .catch(() => { log("local unavailable, trying viewer"); return session.requestReferenceSpace("viewer") })
    log(`Reference space ready (floor=${gotFloor})`)

    const glCanvas = document.createElement("canvas")
    const renderer = buildRenderer(glCanvas, gotFloor ? 1.2 : 0.0)
    if (!renderer) {
      log("ERROR: WebGL unavailable")
      session.end(); return
    }

    const { gl, renderView } = renderer
    const glLayer = new XRWebGLLayer(session, gl as unknown as WebGLRenderingContext)
    session.updateRenderState({ baseLayer: glLayer })
    log(`WebGL layer created (${glLayer.framebufferWidth}×${glLayer.framebufferHeight})`)

    session.addEventListener("end", () => {
      enterBtn.disabled = false
      statusEl.className = ""
      statusEl.textContent = "Session ended"
      log("Session ended")
    })

    enterBtn.disabled = true
    statusEl.textContent = `XR active (${mode})`

    const adapter = new WebXRHandAdapter({ debugMode: true })
    let handsSeen = false
    let frameCount = 0
    let lastDebugLog = 0

    const onFrame = (_t: number, frame: XRFrame) => {
      session.requestAnimationFrame(onFrame)
      if (!engine) return

      frameCount++
      if (frameCount === 1) log("First XR frame rendered")

      // Adapter handles input sources, fallback, and geometry validation
      const handFrame = adapter.process(frame, session.inputSources, refSpace)
      const dbg = adapter.lastDebug!

      // Log adapter state once per second
      const now = performance.now()
      if (now - lastDebugLog > 1000) {
        lastDebugLog = now
        if (!handsSeen && dbg.handsWithData > 0) {
          handsSeen = true
          log("Hands data received")
        }
        const lv = dbg.left  ? (dbg.left.valid  ? `L✓(${dbg.left.tracked}/25)`  : `L✗ ${dbg.left.reason}`)  : "L—"
        const rv = dbg.right ? (dbg.right.valid ? `R✓(${dbg.right.tracked}/25)` : `R✗ ${dbg.right.reason}`) : "R—"
        log(`src=${dbg.inputSources} hands=${dbg.handsWithData} ${lv} ${rv}`)
      }

      const output = engine.process(handFrame)

      for (const g of output.gestures) {
        if (g.state === "began") log(`↑ ${g.tag} · ${g.hand} · ${(g.confidence * 100).toFixed(0)}%`)
        if (g.state === "ended") log(`↓ ${g.tag} · ${g.hand}`)
      }

      drawHUD(output.gestures, adapter.lastDebug, handFrame)

      const pose = frame.getViewerPose(refSpace)
      if (!pose) return
      for (const view of pose.views) {
        renderView(glLayer, view)
      }
    }

    session.requestAnimationFrame(onFrame)

  } catch (err) {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
    log(`ERROR: ${msg}`)
    statusEl.className = "err"
    statusEl.textContent = msg
    enterBtn.disabled = false
  }
})
