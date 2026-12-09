// Specter の画面上の通常の窓を「CGWindowID<TAB>題」で並べる（pane.ts shot が使う）
import CoreGraphics
let l = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as! [[String: Any]]
for w in l where (w[kCGWindowOwnerName as String] as? String) == "Specter" && (w[kCGWindowLayer as String] as? Int) == 0 {
  let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
  if ((b["Height"] as? Double) ?? 0) > 100 {
    print("\(w[kCGWindowNumber as String]!)\t\(w[kCGWindowName as String] ?? "")")
  }
}
