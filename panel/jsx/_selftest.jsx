/** Proves every effect matchName in bad-news.jsx actually resolves in THIS
 *  version of AE, without touching the user's project.
 *
 *  Builds a throwaway comp + solid, tries to add each effect and read each
 *  property the real script writes to, then deletes the comp. An effect that
 *  fails here would fail silently at run time — the property write is wrapped
 *  in try/catch, so the button would report success and change nothing.
 */
function selftest() {
  var out = [];
  var comp = null;
  try {
    comp = app.project.items.addComp("__selftest__", 256, 256, 1, 2, 30);
    var solid = comp.layers.addSolid([0.5, 0.5, 0.5], "s", 256, 256, 1);

    // [matchName, displayName, [properties the real script writes]]
    var CHECKS = [
      ["ADBE HUE SATURATION", "Hue/Saturation", ["Master Saturation"]],
      ["ADBE Brightness & Contrast 2", "Brightness & Contrast", ["Contrast", "Brightness"]],
      ["CC Vignette", "CC Vignette", ["Amount"]],
      ["ADBE Aud Reverb", "Reverb", ["Reverb Time (ms)", "Wet Out (%)"]],
      ["ADBE Aud Delay", "Delay", ["Delay Time (milliseconds)", "Feedback", "Wet Out"]]
    ];

    for (var i = 0; i < CHECKS.length; i++) {
      var mn = CHECKS[i][0], dn = CHECKS[i][1], props = CHECKS[i][2];
      var fx = null, how = "";
      try { fx = solid.property("ADBE Effect Parade").addProperty(mn); how = "matchName"; } catch (e) {}
      if (!fx) {
        try { fx = solid.property("ADBE Effect Parade").addProperty(dn); how = "displayName"; } catch (e2) {}
      }
      if (!fx) { out.push("MISSING  " + dn); continue; }

      var good = [], bad = [];
      for (var p = 0; p < props.length; p++) {
        var found = null;
        try { found = fx.property(props[p]); } catch (e3) {}
        (found ? good : bad).push(props[p]);
      }
      out.push((bad.length ? "PARTIAL  " : "OK       ") + dn + " [" + how + "]" +
               (bad.length ? "  missing props: " + bad.join(", ") : "") +
               "  props ok: " + good.join(", "));
    }
  } catch (err) {
    out.push("FATAL " + err.toString());
  }
  try { if (comp) comp.remove(); } catch (e4) {}
  var text = out.join("\n");
  // DoScript's return value does not survive the osascript bridge, so write it
  // where the caller can read it.
  try {
    var f = new File("/tmp/ae-selftest.txt");
    f.open("w"); f.write(text); f.close();
  } catch (e5) {}
  return text;
}
selftest();
