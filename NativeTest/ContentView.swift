import SwiftUI

struct ContentView: View {
    @Environment(GestureModel.self) private var model
    @Environment(\.openImmersiveSpace)    private var openImmersiveSpace
    @Environment(\.dismissImmersiveSpace) private var dismissImmersiveSpace

    @State private var policyText = defaultPolicy

    var body: some View {
        VStack(spacing: 20) {

            // ── Header ────────────────────────────────────────────────────────
            Text("HandTool4VP")
                .font(.title2.weight(.semibold))
            Text("Native Test Panel")
                .font(.subheadline)
                .foregroundStyle(.secondary)

            // ── Policy input ──────────────────────────────────────────────────
            TextEditor(text: $policyText)
                .frame(height: 180)
                .font(.system(.caption, design: .monospaced))
                .scrollContentBackground(.hidden)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))

            HStack {
                Text(model.status)
                    .font(.caption)
                    .foregroundStyle(model.policyLoaded ? .green : .secondary)
                Spacer()
                Button("Load Policy") {
                    model.loadPolicy(policyText)
                }
                .buttonStyle(.bordered)
            }

            // ── Enter / Exit button ───────────────────────────────────────────
            Button {
                Task {
                    if model.isRunning {
                        await dismissImmersiveSpace()
                        model.stop()
                    } else {
                        await openImmersiveSpace(id: "HandTracking")
                    }
                }
            } label: {
                Label(
                    model.isRunning ? "Exit Hand Tracking" : "Start Hand Tracking",
                    systemImage: model.isRunning ? "stop.fill" : "hand.raised.fill"
                )
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .disabled(!model.policyLoaded)

            // ── Gesture output ────────────────────────────────────────────────
            if model.isRunning {
                Divider()

                if model.activeGestures.isEmpty {
                    Text("Waiting for gestures…")
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                } else {
                    VStack(spacing: 8) {
                        ForEach(model.activeGestures, id: \.tag) { event in
                            GestureCard(event: event)
                        }
                    }
                }
            }

            // ── Error ─────────────────────────────────────────────────────────
            if let err = model.errorMessage {
                Text(err)
                    .font(.caption)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
            }
        }
        .padding(24)
        .frame(width: 380)
    }
}

// ─── Gesture card ──────────────────────────────────────────────────────────────

struct GestureCard: View {
    let event: GestureEvent

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(event.tag)
                    .font(.headline)
                Spacer()
                Text("\(event.hand.rawValue)  ·  \(event.state.rawValue)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 3)
                        .fill(.quaternary)
                        .frame(height: 6)
                    RoundedRectangle(cornerRadius: 3)
                        .fill(.blue)
                        .frame(width: geo.size.width * CGFloat(event.confidence), height: 6)
                }
            }
            .frame(height: 6)

            Text("\(Int(event.confidence * 100))%")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .padding(12)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))
    }
}

// ─── Default policy ────────────────────────────────────────────────────────────

private let defaultPolicy = """
{
  "version": "1.0",
  "gestures": [
    {
      "tag": "PinchTest",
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
      "temporal": {
        "sustain_ms": 80,
        "cooldown_ms": 300
      }
    }
  ]
}
"""
