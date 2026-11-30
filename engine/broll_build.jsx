// broll_build.jsx — build "BROLL AUTO - <comp>" : duplicate of the editor's comp
// with HIS b-roll/solids removed and machine-picked b-rolls placed per doctrine.
// Reads engine/broll_build_params.json:
// { srcComp, outComp, keepPrefixes:[...A-roll sources...], items:[
//   { file, srcStart, at, dur, layout: "center-card"|"full"|"top-split", label } ] }
(function () {
  var HERE = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var OUT = HERE + "/broll_build_log.txt";
  function log(s) { try { var f = new File(OUT); f.open("w"); f.write(s); f.close(); } catch (eL) {} }
  try {
    var pf = new File(HERE + "/broll_build_params.json"); pf.open("r");
    var P = eval("(" + pf.read() + ")"); pf.close();

    var src = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === P.srcComp) { src = it; break; }
    }
    if (!src) { log("ERROR: src comp not found"); return; }
    // remove previous output comp
    for (var j = app.project.numItems; j >= 1; j--) {
      var pj = app.project.item(j);
      if (pj instanceof CompItem && pj.name === P.outComp) pj.remove();
    }
    var comp = src.duplicate();
    comp.name = P.outComp;

    // auto-detect the A-roll (face-cam): the footage source covering the MOST total layer-time.
    // (raw-cut splits A-roll into many short pieces, so we sum per-source, not per-layer.)
    var srcTime = {}, srcRef = {};
    for (var da = 1; da <= comp.numLayers; da++) {
      var dl = comp.layer(da);
      try {
        if (dl instanceof TextLayer || !dl.source || dl.source instanceof CompItem) continue;
        if (dl.source.mainSource instanceof SolidSource) continue;
        if (!dl.source.hasVideo || !(dl.source.duration > 0.4)) continue;  // video footage only
        var nm = String(dl.source.name);
        srcTime[nm] = (srcTime[nm] || 0) + (dl.outPoint - dl.inPoint);
        srcRef[nm] = dl.source;
      } catch (eda) {}
    }
    var aRollNames = {};                                          // may be >1 (front + screen cam)
    if (P.keepPrefixes && P.keepPrefixes.length) {                // explicit override wins
      for (var kp = 0; kp < P.keepPrefixes.length; kp++) aRollNames[P.keepPrefixes[kp]] = "prefix";
    } else {
      var best = null, bestT = 0;
      for (var sn in srcTime) if (srcTime[sn] > bestT) { bestT = srcTime[sn]; best = sn; }
      if (best) aRollNames[best] = "auto";                        // dominant source = A-roll
      // also keep any source covering >40% of the dominant's time (a 2nd A-roll angle)
      for (var sn2 in srcTime) if (best && sn2 !== best && srcTime[sn2] > 0.4 * bestT) aRollNames[sn2] = "auto2";
    }
    function isAroll(n) {
      for (var k in aRollNames) { if (aRollNames[k] === "prefix") { if (n.indexOf(k) === 0) return true; } else if (n === k) return true; }
      return false;
    }
    function keep(ly) {
      try {
        if (ly instanceof TextLayer) return true;
        if (!ly.source) return false;
        if (ly.source instanceof CompItem) return true;          // captions precomp etc.
        return isAroll(String(ly.source.name));
      } catch (e) { return false; }
    }
    for (var L = comp.numLayers; L >= 1; L--) {
      if (!keep(comp.layer(L))) comp.layer(L).remove();
    }

    // shared black solid source
    var blackItem = comp.layers.addSolid([0, 0, 0], "AUTO BG BLACK", comp.width, comp.height, 1);
    blackItem.remove(); // just created the solid footage item; we re-add per slot
    var solidFootage = null;
    for (var s = 1; s <= app.project.numItems; s++) {
      var si = app.project.item(s);
      if (si.name === "AUTO BG BLACK") { solidFootage = si; break; }
    }

    // find his front-face A-roll layer (for split-screen bottom half)
    var faceLayer = null;
    for (var ff = 1; ff <= comp.numLayers; ff++) {
      try {
        var fs = comp.layer(ff).source;
        if (fs && String(fs.name).indexOf("IMG_4492") === 0) { faceLayer = comp.layer(ff); break; }
      } catch (eff) {}
    }
    function cover(tr, sw, sh, w, h, cx, cy) {        // scale to COVER wxh box centred at cx,cy; returns scale fraction
      var sc = Math.max(w / sw, h / sh);
      tr.property("Scale").setValue([sc * 100, sc * 100]);
      tr.property("Position").setValue([cx, cy]);
      return sc;
    }
    // crop a layer to a comp-space rectangle via a mask (layer has uniform scale s, position px,py, no rotation)
    function rectMask(ly, x0, y0, x1, y1, px, py, s, sw, sh) {
      function toLayer(X, Y) { return [ (X - px) / s + sw / 2, (Y - py) / s + sh / 2 ]; }
      var mg = ly.property("ADBE Mask Parade");
      var mk = mg.addProperty("ADBE Mask Atom");
      var shape = new Shape();
      shape.vertices = [ toLayer(x0, y0), toLayer(x1, y0), toLayer(x1, y1), toLayer(x0, y1) ];
      shape.closed = true;
      mk.property("ADBE Mask Shape").setValue(shape);
    }
    function fitWidth(tr, sw, sh, w, cx, cy) {         // scale so width==w (leaves bands), centred
      var sc = (w / sw) * 100;
      tr.property("Scale").setValue([sc, sc]);
      tr.property("Position").setValue([cx, cy]);
    }
    var placed = 0, errs = [];
    var W = comp.width, H = comp.height;
    for (var m = 0; m < P.items.length; m++) {
      var itd = P.items[m];
      try {
        var f = new File(itd.file);
        if (!f.exists) { errs.push("missing " + itd.file); continue; }
        var imp = null;                                         // reuse if already imported (no duplicate pile-up)
        for (var qi = 1; qi <= app.project.numItems; qi++) {
          var qit = app.project.item(qi);
          try { if (qit instanceof FootageItem && qit.mainSource instanceof FileSource &&
                    qit.mainSource.file && qit.mainSource.file.fsName === f.fsName) { imp = qit; break; } } catch (eq) {}
        }
        if (!imp) {                                            // import with one retry (first imports after open can fail)
          try { imp = app.project.importFile(new ImportOptions(f)); }
          catch (eImp) { imp = app.project.importFile(new ImportOptions(f)); }
        }
        var ly = comp.layers.add(imp);
        ly.name = "AUTO BROLL: " + itd.label;
        ly.startTime = itd.at - itd.srcStart;
        ly.inPoint = itd.at;
        ly.outPoint = itd.at + itd.dur;
        if (ly.hasAudio) ly.audioEnabled = false;              // b-roll always muted
        var sw = imp.width, sh = imp.height;
        var tr = ly.property("Transform");
        var isSplit = (itd.layout === "hook-split" || itd.layout === "top-split" || itd.layout === "evidence-split");
        if (itd.layout === "full") {                            // cover whole frame
          cover(tr, sw, sh, W, H, W / 2, H / 2);
        } else if (isSplit) {                                   // b-roll fills TOP half, masked to it
          var sb = cover(tr, sw, sh, W, H / 2, W / 2, H / 4);
          rectMask(ly, 0, 0, W, H / 2, W / 2, H / 4, sb, sw, sh);
        } else {                                                // center-card: fit width on black
          fitWidth(tr, sw, sh, W, W / 2, H / 2);
        }
        ly.marker.setValueAtTime(itd.at, new MarkerValue(itd.label));
        if (isSplit && faceLayer) {
          // his face fills the BOTTOM half (duplicate, trimmed + masked to the bottom rectangle)
          var fdup = faceLayer.duplicate();
          fdup.name = "AUTO FACE: " + itd.label.substr(0, 16);
          fdup.startTime = faceLayer.startTime;                 // keep source timing
          fdup.inPoint = itd.at; fdup.outPoint = itd.at + itd.dur;
          if (fdup.hasAudio) fdup.audioEnabled = false;
          var fs2 = fdup.source;
          var ftr = fdup.property("Transform");
          var sfc = cover(ftr, fs2.width, fs2.height, W, H / 2, W / 2, H * 0.75);
          rectMask(fdup, 0, H / 2, W, H, W / 2, H * 0.75, sfc, fs2.width, fs2.height);
          fdup.moveAfter(ly);                                   // below the b-roll (2nd layer), they tile & cover frame
        } else if (itd.layout !== "full" && solidFootage) {
          // center-card: black solid behind
          var bg = comp.layers.add(solidFootage);
          bg.name = "AUTO BG: " + itd.label.substr(0, 20);
          bg.startTime = itd.at; bg.inPoint = itd.at; bg.outPoint = itd.at + itd.dur;
          bg.moveAfter(ly);
        }
        placed++;
      } catch (e2) { errs.push(itd.label + ": " + e2.toString()); }
    }
    // keep captions/text on top: move CompItem-source + text layers above the b-roll/solids
    for (var t = comp.numLayers; t >= 1; t--) {
      var tl = comp.layer(t);
      var isCap = (tl instanceof TextLayer) ||
                  (tl.source && (tl.source instanceof CompItem)) ||
                  (String(tl.name).indexOf("CE_CAPTIONS") >= 0);
      if (isCap) tl.moveToBeginning();
    }
    // log the placement result FIRST so we always capture it even if later steps stall
    log("OK: " + placed + "/" + P.items.length + " placed" + (errs.length ? "\nERRS:\n" + errs.join("\n") : ""));
    try { app.purge(PurgeTarget.ALL_CACHES); } catch (ep) {}   // free cache (skip openInViewer/removeUnusedFootage — they can stall a flaky GUI)
    try { if (app.project.file) app.project.save(); } catch (es) {}   // persist built comp to disk for aerender
    log("DONE: " + placed + "/" + P.items.length + " placed, saved" + (errs.length ? "\nERRS:\n" + errs.join("\n") : ""));
  } catch (e) { log("ERROR: " + e.toString()); }
})();
