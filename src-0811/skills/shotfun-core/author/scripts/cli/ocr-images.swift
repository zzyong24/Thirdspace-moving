import Foundation
import Vision
import AppKit

struct OcrLine: Codable {
  let text: String
  let confidence: Double
  let minY: Double
}

struct OcrResult: Codable {
  let path: String
  let lines: [OcrLine]
}

func loadImage(_ path: String) -> CGImage? {
  let url = URL(fileURLWithPath: path)
  guard let image = NSImage(contentsOf: url) else { return nil }
  var rect = CGRect.zero
  return image.cgImage(forProposedRect: &rect, context: nil, hints: nil)
}

func recognizeText(path: String, languages: [String]) throws -> OcrResult {
  guard let cgImage = loadImage(path) else {
    throw NSError(domain: "ocr-images", code: 1, userInfo: [NSLocalizedDescriptionKey: "Cannot open image: \(path)"])
  }

  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  request.recognitionLanguages = languages

  let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
  try handler.perform([request])

  let observations = request.results ?? []
  let lines = observations
    .compactMap { observation -> OcrLine? in
      guard let top = observation.topCandidates(1).first else { return nil }
      return OcrLine(
        text: top.string,
        confidence: Double(top.confidence),
        minY: Double(observation.boundingBox.minY)
      )
    }
    .sorted { $0.minY > $1.minY }

  return OcrResult(path: path, lines: lines)
}

let args = Array(CommandLine.arguments.dropFirst())
if args.isEmpty {
  fputs("Usage: swift ocr-images.swift <image...>\n", stderr)
  exit(1)
}

let encoder = JSONEncoder()
for path in args {
  do {
    let result = try recognizeText(path: path, languages: ["en-US"])
    let data = try encoder.encode(result)
    if let json = String(data: data, encoding: .utf8) {
      print(json)
    }
  } catch {
    let fallback = ["path": path, "error": error.localizedDescription]
    let data = try JSONSerialization.data(withJSONObject: fallback, options: [])
    if let json = String(data: data, encoding: .utf8) {
      print(json)
    }
  }
}
