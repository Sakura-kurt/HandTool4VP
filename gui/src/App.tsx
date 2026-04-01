import { useState } from "react"
import type { ReactElement, CSSProperties } from "react"
import type {
  Policy,
  GestureDefinition,
  Condition,
  JointName,
  FingerName,
  FingerMetric,
  TemporalConfig,
} from "@handtool4vp/core"

// ─── Constants ────────────────────────────────────────────────────────────────

const JOINT_NAMES: JointName[] = [
  "wrist",
  "thumbMetacarpal", "thumbProximal", "thumbDistal", "thumbTip",
  "indexMetacarpal", "indexProximal", "indexIntermediate", "indexDistal", "indexTip",
  "middleMetacarpal", "middleProximal", "middleIntermediate", "middleDistal", "middleTip",
  "ringMetacarpal", "ringProximal", "ringIntermediate", "ringDistal", "ringTip",
  "littleMetacarpal", "littleProximal", "littleIntermediate", "littleDistal", "littleTip",
]

const FINGER_NAMES: FingerName[] = ["thumb", "index", "middle", "ring", "little"]

const FINGER_METRICS: { value: FingerMetric; label: string }[] = [
  { value: "fullCurl", label: "Full Curl (PIP)" },
  { value: "baseCurl", label: "Base Curl (MCP)" },
  { value: "tipCurl",  label: "Tip Curl (DIP)" },
  { value: "pinch",    label: "Pinch (thumb proximity)" },
  { value: "spread",   label: "Spread (finger splay)" },
]

const COND_TYPES: Condition["type"][] = ["finger_shape", "distance", "palm_facing"]
const PALM_DIRS = ["up", "down", "camera", "away"] as const
const HAND_OPTS = ["left", "right", "any", "both"] as const

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeCondition(type: Condition["type"]): Condition {
  switch (type) {
    case "finger_shape": return {
      type,
      finger: "index",
      metric: "fullCurl",
      target: 0.8,
      upperTolerance: 0.1,
      lowerTolerance: 0.1,
    }
    case "distance": return {
      type,
      joint_a: "thumbTip",
      joint_b: "indexTip",
      target: 0.02,
      upperTolerance: 0.01,
      lowerTolerance: 0.01,
    }
    case "palm_facing": return { type, direction: "camera" }
  }
}

function makeGesture(): GestureDefinition {
  return {
    tag: "new_gesture",
    hand: "any",
    conditions: [makeCondition("finger_shape")],
    temporal: { sustain_ms: 80, cooldown_ms: 300 },
  }
}

function downloadPolicy(policy: Policy): void {
  const blob = new Blob([JSON.stringify(policy, null, 2)], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = "policy.json"
  a.click()
  URL.revokeObjectURL(url)
}

// ─── ConditionRow ─────────────────────────────────────────────────────────────

function ConditionRow({ condition, onChange, onRemove }: {
  condition: Condition
  onChange:  (c: Condition) => void
  onRemove:  () => void
}): ReactElement {
  const patch  = (field: string, value: unknown) =>
    onChange({ ...condition, [field]: value } as Condition)
  const setNum = (field: string, raw: string) => {
    const v = parseFloat(raw)
    if (!isNaN(v)) patch(field, v)
  }

  return (
    <div style={cs.card}>
      <div style={cs.cardHeader}>
        <select style={cs.sel} value={condition.type}
          onChange={e => onChange(makeCondition(e.target.value as Condition["type"]))}>
          {COND_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <button style={cs.x} onClick={onRemove}>×</button>
      </div>

      {condition.type === "finger_shape" && (
        <div style={cs.grid}>
          <Row label="Finger">
            <select style={cs.sel} value={condition.finger}
              onChange={e => patch("finger", e.target.value)}>
              {FINGER_NAMES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </Row>
          <Row label="Metric">
            <select style={cs.sel} value={condition.metric}
              onChange={e => patch("metric", e.target.value)}>
              {FINGER_METRICS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </Row>
          <Row label="Target">
            <input style={cs.num} type="number" step="0.05" min="0" max="1"
              value={condition.target}
              onChange={e => setNum("target", e.target.value)} />
            <span style={cs.muted}>0–1</span>
          </Row>
          <Row label="Upper tol.">
            <input style={cs.num} type="number" step="0.05" min="0"
              value={condition.upperTolerance}
              onChange={e => setNum("upperTolerance", e.target.value)} />
          </Row>
          <Row label="Lower tol.">
            <input style={cs.num} type="number" step="0.05" min="0"
              value={condition.lowerTolerance}
              onChange={e => setNum("lowerTolerance", e.target.value)} />
          </Row>
          <Row label="Buffer">
            <input style={cs.num} type="number" step="0.05" min="0"
              placeholder="0.1"
              value={"buffer" in condition && condition.buffer !== undefined ? condition.buffer : ""}
              onChange={e => {
                const v = e.target.value === "" ? undefined : parseFloat(e.target.value)
                onChange({ ...condition, buffer: v } as Condition)
              }} />
          </Row>
        </div>
      )}

      {condition.type === "distance" && (
        <div style={cs.grid}>
          <Row label="Joint A">
            <select style={cs.sel} value={condition.joint_a}
              onChange={e => patch("joint_a", e.target.value)}>
              {JOINT_NAMES.map(j => <option key={j} value={j}>{j}</option>)}
            </select>
          </Row>
          <Row label="Joint B">
            <select style={cs.sel} value={condition.joint_b}
              onChange={e => patch("joint_b", e.target.value)}>
              {JOINT_NAMES.map(j => <option key={j} value={j}>{j}</option>)}
            </select>
          </Row>
          <Row label="Target">
            <input style={cs.num} type="number" step="0.005" min="0"
              value={condition.target}
              onChange={e => setNum("target", e.target.value)} />
            <span style={cs.muted}>m</span>
          </Row>
          <Row label="Upper tol.">
            <input style={cs.num} type="number" step="0.005" min="0"
              value={condition.upperTolerance}
              onChange={e => setNum("upperTolerance", e.target.value)} />
          </Row>
          <Row label="Lower tol.">
            <input style={cs.num} type="number" step="0.005" min="0"
              value={condition.lowerTolerance}
              onChange={e => setNum("lowerTolerance", e.target.value)} />
          </Row>
          <Row label="Buffer">
            <input style={cs.num} type="number" step="0.005" min="0"
              placeholder="0.01"
              value={"buffer" in condition && condition.buffer !== undefined ? condition.buffer : ""}
              onChange={e => {
                const v = e.target.value === "" ? undefined : parseFloat(e.target.value)
                onChange({ ...condition, buffer: v } as Condition)
              }} />
          </Row>
        </div>
      )}

      {condition.type === "palm_facing" && (
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span style={cs.muted}>palm →</span>
          <select style={cs.sel} value={condition.direction}
            onChange={e => patch("direction", e.target.value)}>
            {PALM_DIRS.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      )}
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactElement | ReactElement[] }): ReactElement {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
      <span style={{ ...cs.muted, width: 80, flexShrink: 0 }}>{label}</span>
      {children}
    </div>
  )
}

const cs: Record<string, CSSProperties> = {
  card:       { border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, marginBottom: 8, background: "#fafafa" },
  cardHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  sel:        { padding: "3px 6px", border: "1px solid #e2e8f0", borderRadius: 5, fontSize: 12, background: "#fff" },
  num:        { padding: "3px 6px", border: "1px solid #e2e8f0", borderRadius: 5, fontSize: 12, width: 72 },
  muted:      { color: "#94a3b8", fontSize: 12 },
  x:          { background: "none", border: "none", cursor: "pointer", color: "#94a3b8", fontSize: 16, padding: "0 2px", borderRadius: 4, lineHeight: "1" },
  grid:       { display: "flex", flexDirection: "column" },
}

// ─── GestureEditor ────────────────────────────────────────────────────────────

function GestureEditor({ gesture, onChange }: {
  gesture:  GestureDefinition
  onChange: (g: GestureDefinition) => void
}): ReactElement {
  const set = (field: keyof GestureDefinition, value: unknown) =>
    onChange({ ...gesture, [field]: value } as GestureDefinition)

  const setTemporal = (field: keyof TemporalConfig, raw: string) => {
    const val = raw === "" ? undefined : parseInt(raw, 10)
    const next: TemporalConfig = { ...gesture.temporal }
    if (val !== undefined) next[field] = val
    else delete next[field]
    set("temporal", Object.keys(next).length > 0 ? next : undefined)
  }

  const addCond    = () => set("conditions", [...gesture.conditions, makeCondition("finger_shape")])
  const removeCond = (i: number) => set("conditions", gesture.conditions.filter((_, idx) => idx !== i))
  const updateCond = (i: number, c: Condition) => {
    const conds = [...gesture.conditions]
    conds[i] = c
    set("conditions", conds)
  }

  return (
    <div>
      <div style={es.section}>
        <div style={es.title}>Gesture</div>
        <div style={es.row}>
          <label style={es.label}>Tag</label>
          <input style={es.input} value={gesture.tag}
            onChange={e => set("tag", e.target.value)} />
        </div>
        <div style={es.row}>
          <label style={es.label}>Hand</label>
          <select style={es.select} value={gesture.hand}
            onChange={e => set("hand", e.target.value)}>
            {HAND_OPTS.map(h => <option key={h} value={h}>{h}</option>)}
          </select>
        </div>
      </div>

      <div style={es.section}>
        <div style={es.title}>Temporal</div>
        <div style={es.row}>
          <label style={es.label}>Sustain</label>
          <input style={es.input} type="number" min="0" placeholder="80"
            value={gesture.temporal?.sustain_ms ?? ""}
            onChange={e => setTemporal("sustain_ms", e.target.value)} />
          <span style={cs.muted}>ms</span>
        </div>
        <div style={es.row}>
          <label style={es.label}>Cooldown</label>
          <input style={es.input} type="number" min="0" placeholder="300"
            value={gesture.temporal?.cooldown_ms ?? ""}
            onChange={e => setTemporal("cooldown_ms", e.target.value)} />
          <span style={cs.muted}>ms</span>
        </div>
      </div>

      <div style={es.section}>
        <div style={es.title}>Conditions</div>
        {gesture.conditions.length === 0 && (
          <p style={{ color: "#94a3b8", fontSize: 13, margin: "0 0 12px" }}>No conditions yet.</p>
        )}
        {gesture.conditions.map((cond, i) => (
          <ConditionRow key={i} condition={cond}
            onChange={c => updateCond(i, c)}
            onRemove={() => removeCond(i)} />
        ))}
        <button style={es.addBtn} onClick={addCond}>+ Add Condition</button>
      </div>
    </div>
  )
}

const es: Record<string, CSSProperties> = {
  section: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 20, marginBottom: 14 },
  title:   { fontSize: 11, fontWeight: 600, color: "#64748b", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 14 },
  row:     { display: "flex", alignItems: "center", gap: 10, marginBottom: 10 },
  label:   { width: 80, flexShrink: 0, color: "#64748b", fontSize: 13 },
  input:   { flex: 1, padding: "5px 8px", border: "1px solid #e2e8f0", borderRadius: 5, fontSize: 13 },
  select:  { flex: 1, padding: "5px 8px", border: "1px solid #e2e8f0", borderRadius: 5, fontSize: 13, background: "#fff" },
  addBtn:  { width: "100%", padding: 8, background: "none", border: "1px dashed #cbd5e1", borderRadius: 6, color: "#64748b", cursor: "pointer", fontSize: 13 },
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default function App(): ReactElement {
  const [policy, setPolicy] = useState<Policy>({ version: "1.0", gestures: [] })
  const [selIdx, setSelIdx] = useState<number | null>(null)

  const addGesture = () => {
    const next = { ...policy, gestures: [...policy.gestures, makeGesture()] }
    setPolicy(next)
    setSelIdx(next.gestures.length - 1)
  }

  const removeGesture = (i: number) => {
    const gestures = policy.gestures.filter((_, idx) => idx !== i)
    setPolicy({ ...policy, gestures })
    setSelIdx(prev =>
      prev === null ? null
      : prev === i  ? (gestures.length > 0 ? Math.min(i, gestures.length - 1) : null)
      : prev > i    ? prev - 1
      :               prev
    )
  }

  const updateGesture = (i: number, g: GestureDefinition) => {
    const gestures = [...policy.gestures]
    gestures[i] = g
    setPolicy({ ...policy, gestures })
  }

  const sel = selIdx !== null ? (policy.gestures[selIdx] ?? null) : null

  return (
    <div style={as.app}>
      <header style={as.header}>
        <span style={as.logo}>HandTool4VP — Policy Builder</span>
        <button style={as.exportBtn} onClick={() => downloadPolicy(policy)}>
          Export JSON
        </button>
      </header>

      <div style={as.body}>
        {/* ── Gesture list sidebar ─────────────────────────────────────────── */}
        <aside style={as.sidebar}>
          <div style={as.sideLabel}>Gestures</div>
          <div style={as.list}>
            {policy.gestures.map((g, i) => (
              <div key={i} style={itemStyle(selIdx === i)} onClick={() => setSelIdx(i)}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                  {g.tag || "unnamed"}
                </span>
                <button style={as.rmBtn}
                  onClick={e => { e.stopPropagation(); removeGesture(i) }}>
                  ×
                </button>
              </div>
            ))}
          </div>
          <button style={as.addBtn} onClick={addGesture}>+ Add Gesture</button>
        </aside>

        {/* ── Gesture editor ───────────────────────────────────────────────── */}
        <main style={as.main}>
          {sel !== null && selIdx !== null ? (
            <GestureEditor
              gesture={sel}
              onChange={g => updateGesture(selIdx, g)}
            />
          ) : (
            <div style={as.empty}>
              {policy.gestures.length === 0
                ? "Add a gesture to get started."
                : "Select a gesture to edit."}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

function itemStyle(selected: boolean): CSSProperties {
  return {
    display: "flex", alignItems: "center", gap: 4,
    padding: "7px 10px", borderRadius: 6, cursor: "pointer", marginBottom: 2,
    background: selected ? "#eff6ff" : "transparent",
    color: selected ? "#2563eb" : "#111",
    fontWeight: selected ? 500 : 400,
  }
}

const as: Record<string, CSSProperties> = {
  app:       { display: "flex", flexDirection: "column", height: "100vh", fontFamily: "system-ui, -apple-system, sans-serif", fontSize: 14, color: "#111", background: "#f5f7fa" },
  header:    { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 24px", height: 52, background: "#fff", borderBottom: "1px solid #e2e8f0", flexShrink: 0 },
  logo:      { fontWeight: 600, fontSize: 15, letterSpacing: "-0.01em" },
  exportBtn: { padding: "6px 16px", background: "#2563eb", color: "#fff", border: "none", borderRadius: 6, fontSize: 13, fontWeight: 500, cursor: "pointer" },
  body:      { display: "flex", flex: 1, overflow: "hidden" },
  sidebar:   { width: 210, flexShrink: 0, background: "#fff", borderRight: "1px solid #e2e8f0", display: "flex", flexDirection: "column", overflow: "hidden" },
  sideLabel: { padding: "16px 16px 8px", fontSize: 11, fontWeight: 600, color: "#64748b", letterSpacing: "0.06em", textTransform: "uppercase" },
  list:      { flex: 1, overflowY: "auto", padding: "0 8px" },
  rmBtn:     { background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 16, padding: "0 2px", borderRadius: 4, lineHeight: "1", flexShrink: 0 },
  addBtn:    { margin: 8, padding: 8, background: "none", border: "1px dashed #cbd5e1", borderRadius: 6, color: "#64748b", cursor: "pointer", fontSize: 13 },
  main:      { flex: 1, overflowY: "auto", padding: 24 },
  empty:     { display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "#94a3b8", fontSize: 14 },
}
