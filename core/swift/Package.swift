// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "HandTool4VP",
    platforms: [
        .visionOS(.v2)
    ],
    products: [
        .library(
            name: "HandTool4VP",
            targets: ["HandTool4VP"]
        )
    ],
    targets: [
        .target(
            name: "HandTool4VP",
            path: "Sources/HandTool4VP"
        )
    ]
)
