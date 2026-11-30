// cap6_step1.jsx — STEP 1: reorder ONLY the speaker video and the speech audio.
// Re-checks the comp itself before writing. Builds the new pieces first, verifies
// every one, and only then removes the originals. Any check fails => nothing kept.
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var o = [];
  function done(s) { o.push(s); var f = new File(ENG + "/cap6_step1.log"); f.open("w"); f.write(o.join("\n")); f.close(); }
  var TOL = 0.017;                                   // half a frame at 29.97
  try {
    var comp = app.project.activeItem;
    if (!(comp && comp instanceof CompItem)) { done("REFUSED: no active comp"); return; }
    var pf = new File(ENG + "/cap6_step1.json"); pf.open("r");
    var P = JSON.parse(pf.read()); pf.close();
    var S = P.segments;

    // --- guard: find each target layer, exactly once, with the geometry we measured
    var targets = [];
    for (var n = 0; n < P.layers.length; n++) {
      var want = P.layers[n], hits = [];
      for (var i = 1; i <= comp.numLayers; i++) if (comp.layer(i).name === want) hits.push(comp.layer(i));
      if (hits.length !== 1) { done("REFUSED: '" + want + "' found " + hits.length + " times, expected 1"); return; }
      var L = hits[0];
      if (Math.abs(L.startTime) > 0.02) { done("REFUSED: '" + want + "' startTime=" + L.startTime); return; }
      if (Math.abs(L.inPoint) > 0.02)   { done("REFUSED: '" + want + "' inPoint=" + L.inPoint); return; }
      if (L.outPoint < P.srcOut - 0.05) { done("REFUSED: '" + want + "' outPoint=" + L.outPoint + " < " + P.srcOut); return; }
      if (!L.source || L.source.duration < P.srcOut - 0.05) { done("REFUSED: '" + want + "' source too short"); return; }
      targets.push(L);
    }
    o.push("comp=" + comp.name + " layers=" + comp.numLayers + " -- guards passed for " + P.layers.join(", "));

    app.beginUndoGroup("Step 1: reorder speech + video");
    var built = [], bad = [];
    for (var t = 0; t < targets.length; t++) {
      var base = targets[t];
      for (var s = 0; s < S.length; s++) {
        var seg = S[s], d = seg["new"] - seg.src;
        var dup = base.duplicate();
        dup.name = base.name + " [" + (s + 1) + "] " + seg.name.split(" ")[0];
        dup.startTime = base.startTime + d;
        dup.inPoint  = seg["new"];
        dup.outPoint = seg["new"] + seg.dur;
        built.push(dup);
        if (Math.abs(dup.inPoint - seg["new"]) > TOL || Math.abs(dup.outPoint - (seg["new"] + seg.dur)) > TOL) {
          bad.push(dup.name + " in=" + dup.inPoint.toFixed(3) + " want " + seg["new"].toFixed(3) +
                   " / out=" + dup.outPoint.toFixed(3) + " want " + (seg["new"] + seg.dur).toFixed(3));
        }
      }
    }
    if (bad.length) {                                  // roll back: originals never touched
      for (var b = built.length - 1; b >= 0; b--) built[b].remove();
      app.endUndoGroup();
      done("ABORTED, nothing changed. " + bad.length + " bad piece(s):\n  " + bad.join("\n  "));
      return;
    }
    for (var r = 0; r < targets.length; r++) targets[r].remove();
    app.endUndoGroup();

    for (var v = 0; v < built.length; v++) {
      var L2 = built[v];
      o.push(L2.name + " | in=" + L2.inPoint.toFixed(3) + " out=" + L2.outPoint.toFixed(3) + " st=" + L2.startTime.toFixed(3));
    }
    done("OK built=" + built.length + " removed=" + targets.length + " layers now=" + comp.numLayers);
  } catch (e) { try { app.endUndoGroup(); } catch (e2) {} done("ERROR: " + e.toString() + " line " + e.line); }
})();
