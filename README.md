# HandTool4VP

Hand gesture recognition SDK for Apple Vision Pro. Define gestures as a JSON policy, then detect them in real time — on both visionOS (Swift) and WebXR (TypeScript).

---

## Overview

HandTool4VP is a two-platform SDK:

| Platform | Language | Input | Entry point |
|---|---|---|---|
| visionOS native app | Swift | ARKit `HandTrackingProvider` | `HandTrigger(policy:)` |
| Vision Pro browser | TypeScript | WebXR `XRHand` | `HandTrigger(session, refSpace, policy)` |

Both platforms share the same policy JSON format, so a gesture you define once works on both.

---

## Project Structure

```
core/
  swift/          Swift package (visionOS)
  ts/             TypeScript package (WebXR)
gui/              Policy Builder — web UI to create and export policy JSON
example/
  WebXRExample/   Minimal WebXR demo
schema/
  policy.schema.json
```

---

## Quick Start — Swift (visionOS)

### 1. Add the package

In Xcode: **File → Add Package Dependencies** and point to this repository. Target: visionOS 2.0+.

### 2. Request hand tracking permission

In your `Info.plist`, add `NSHandsTrackingUsageDescription`.

### 3. Define a policy

Create a `policy.json` file in your app bundle (or export one from the GUI Policy Builder):

```json
{
  "version": "1.0",
  "gestures": [
    {
      "tag": "pinch",
      "hand": "right",
      "conditions": [
        {
          "type": "finger_shape",
          "finger": "index",
          "metric": "pinch",
          "target": 0.8,
          "upperTolerance": 0.15,
          "lowerTolerance": 0.3
        }
      ],
      "temporal": { "sustain_ms": 80, "cooldown_ms": 300 }
    }
  ]
}
```

Load it in Swift:

```swift
import HandTool4VP

let url    = Bundle.main.url(forResource: "policy", withExtension: "json")!
let data   = try Data(contentsOf: url)
let policy = try JSONDecoder().decode(Policy.self, from: data)
```

### 4. Start tracking

```swift
let trigger = HandTrigger(policy: policy)

// Listen for events
Task {
    for await event in trigger.events {
        switch event.state {
        case .began:
            print("Gesture started: \(event.tag) — \(event.hand)")
        case .ended:
            print("Gesture ended: \(event.tag)")
        default:
            break
        }
    }
}

// Start ARKit session
try await trigger.start()
```

### 5. Stop when done

```swift
trigger.stop()
```

---

## Quick Start — TypeScript (WebXR)

### 1. Install

```bash
npm install @handtool4vp/core
```

### 2. Define a policy

```ts
import { HandTrigger } from "@handtool4vp/core"
import type { Policy } from "@handtool4vp/core"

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
  ],
}
```

### 3. Start a WebXR session and connect

```ts
const session = await navigator.xr.requestSession("immersive-vr", {
  requiredFeatures: ["hand-tracking"],
})

const refSpace = await session.requestReferenceSpace("local-floor")
  .catch(() => session.requestReferenceSpace("local"))

const trigger = new HandTrigger(session, refSpace, policy)

trigger.on("began",   e => console.log(`↑ ${e.tag} (${e.hand})`))
trigger.on("ended",   e => console.log(`↓ ${e.tag}`))
trigger.on("changed", e => { /* fires every frame while held */ })

trigger.start()
```

### 4. Stop when the session ends

```ts
session.addEventListener("end", () => trigger.stop())
```

> WebXR hand tracking requires HTTPS and a device that supports it (e.g. Vision Pro browser, Meta Quest browser).

---

## Policy Format

Policies are plain JSON. Use the **GUI Policy Builder** (`gui/`) to create and export them visually.

```json
{
  "version": "1.0",
  "gestures": [
    {
      "tag": "point",
      "hand": "any",
      "conditions": [
        {
          "type": "finger_shape",
          "finger": "index",
          "metric": "fullCurl",
          "target": 0.0,
          "upperTolerance": 0.2,
          "lowerTolerance": 0.0
        },
        {
          "type": "finger_shape",
          "finger": "middle",
          "metric": "fullCurl",
          "target": 1.0,
          "upperTolerance": 0.0,
          "lowerTolerance": 0.4
        }
      ],
      "temporal": { "sustain_ms": 80, "cooldown_ms": 300 }
    }
  ]
}
```

### Condition types

| type | fields | description |
|---|---|---|
| `finger_shape` | `finger`, `metric`, `target`, `upperTolerance`, `lowerTolerance`, `buffer?` | Matches a finger metric value |
| `distance` | `joint_a`, `joint_b`, `target`, `upperTolerance`, `lowerTolerance`, `buffer?` | Distance between two joints in metres |
| `palm_facing` | `direction` (`up` / `down` / `camera` / `away`) | Palm orientation |

### Finger metrics

| metric | description |
|---|---|
| `fullCurl` | PIP joint angle — 1 = straight, 0 = fully curled |
| `baseCurl` | MCP joint angle |
| `tipCurl` | DIP joint angle |
| `pinch` | Distance from thumb tip to finger tip — 0 = open, 1 = touching |
| `spread` | Finger splay |

### Temporal config

| field | description |
|---|---|
| `sustain_ms` | Gesture must be held for this many milliseconds before firing `began` |
| `cooldown_ms` | Minimum gap between consecutive `began` events for the same gesture |

---

## GUI Policy Builder

```bash
npm install
npm run dev:gui
```

Opens a local web UI where you can add gestures, configure conditions, and export `policy.json`.

---

## Running the WebXR Example

```bash
npm install
npm run dev:example
```

Then open the URL on a Vision Pro browser (requires HTTPS — use ngrok or similar for local dev).

---

## Requirements

| Platform | Requirement |
|---|---|
| Swift | visionOS 2.0+, Xcode 16+ |
| TypeScript | Node 18+, a WebXR-capable browser |
