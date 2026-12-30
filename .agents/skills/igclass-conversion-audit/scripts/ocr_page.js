// macOS Vision OCR (JXA, no compilation needed).
// Usage: osascript -l JavaScript ocr_page.js /abs/path/page.png
// Prints a JSON array of { t: text, x, y, w, h } with normalized coordinates
// (origin bottom-left, like Vision's VNRecognizedTextObservation.boundingBox).
ObjC.import('Foundation'); ObjC.import('Vision');
function run(argv) {
  const url = $.NSURL.fileURLWithPath(argv[0]);
  const req = $.VNRecognizeTextRequest.alloc.init;
  // 1 = accurate. The fast level (0) silently skips whole printed lines of the
  // obfuscated QP fonts, e.g. "19 Solve." on 0580_w25_21 p11, which used to
  // produce false `ocr-text-missing q19 0%` flags.
  req.recognitionLevel = 1;
  req.usesLanguageCorrection = true;
  const handler = $.VNImageRequestHandler.alloc.initWithURLOptions(url, $());
  const ok = handler.performRequestsError($([req]), $());
  if (!ok) return '{"error":"perform failed"}';
  const res = req.results;
  const lines = [];
  for (let i = 0; i < res.count; i++) {
    const o = res.objectAtIndex(i);
    const bb = o.boundingBox;
    lines.push({
      t: ObjC.unwrap(o.topCandidates(1).objectAtIndex(0).string),
      x: bb.origin.x, y: bb.origin.y, w: bb.size.width, h: bb.size.height
    });
  }
  return JSON.stringify(lines);
}
