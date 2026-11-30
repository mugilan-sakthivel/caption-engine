// neet_broll_build.jsx — build "BROLL - NEET": the talking-head cut as the base with
// every b-roll insert placed on its beat. Reads engine/neet_broll_params.json.
//   layout "full" : vertical clip scaled to COVER the 9:16 frame (immersive)
//   layout "card" : landscape clip fit to comp width on a black solid (centre-card)
// B-roll is always muted. A marker on each layer names the beat.
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var LOG = ENG + "/neet_broll_build.log";
  var lines = [];
  function log(s) { lines.push(s); }
  function flush() { try { var f = new File(LOG); f.open("w"); f.write(lines.join("\n")); f.close(); } catch (e) {} }
  try {
    var pf = new File(ENG + "/neet_broll_params.json"); pf.open("r");
    var P = eval("(" + pf.read() + ")"); pf.close();

    // remove a previous build
    for (var d = app.project.numItems; d >= 1; d--) {
      var di = app.project.item(d);
      if (di instanceof CompItem && di.name === P.comp) di.remove();
    }
    var comp = app.project.items.addComp(P.comp, P.w, P.h, 1, P.dur, P.fps);

    function imp(path) {
      var f = new File(path);
      if (!f.exists) { log("MISSING " + path); return null; }
      for (var q = 1; q <= app.project.numItems; q++) {           // reuse if already imported
        var qi = app.project.item(q);
        try {
          if (qi instanceof FootageItem && qi.mainSource instanceof FileSource &&
              qi.mainSource.file && qi.mainSource.file.fsName === f.fsName) return qi;
        } catch (eq) {}
      }
      try { return app.project.importFile(new ImportOptions(f)); }
      catch (e1) { try { return app.project.importFile(new ImportOptions(f)); } catch (e2) { log("IMPORT FAIL " + path); return null; } }
    }

    // 1) base talking-head cut (bottom layer, keeps audio)
    var baseIt = imp(P.base);
    if (!baseIt) throw new Error("base footage missing");
    var baseLy = comp.layers.add(baseIt);
    baseLy.name = "A-ROLL (cut)";
    baseLy.startTime = 0;

    // reusable black solid for centre-cards
    var tmp = comp.layers.addSolid([0, 0, 0], "BROLL BG BLACK", P.w, P.h, 1);
    tmp.remove();
    var solid = null;
    for (var s = 1; s <= app.project.numItems; s++)
      if (app.project.item(s).name === "BROLL BG BLACK") { solid = app.project.item(s); break; }

    var placed = 0, errs = [];
    for (var i = 0; i < P.items.length; i++) {
      var it = P.items[i];
      try {
        var f = imp(it.file);
        if (!f) { errs.push("missing " + it.label); continue; }
        var ly = comp.layers.add(f);
        ly.name = "BROLL: " + it.label;
        ly.startTime = it.at - it.srcStart;      // align source second srcStart to timeline second at
        ly.inPoint = it.at;
        ly.outPoint = it.at + it.dur;
        if (ly.hasAudio) ly.audioEnabled = false;
        var tr = ly.property("Transform");
        var sw = f.width, sh = f.height, sc;
        if (it.layout === "full") {
          sc = Math.max(P.w / sw, P.h / sh) * 100;               // COVER the frame
        } else {
          sc = (P.w / sw) * 100;                                  // fit width -> centre-card
        }
        tr.property("Scale").setValue([sc, sc]);
        tr.property("Position").setValue([P.w / 2, P.h / 2]);
        ly.marker.setValueAtTime(it.at, new MarkerValue(it.label));
        if (it.layout !== "full" && solid) {                      // black behind centre-cards
          var bg = comp.layers.add(solid);
          bg.name = "BG: " + it.label;
          bg.startTime = it.at; bg.inPoint = it.at; bg.outPoint = it.at + it.dur;
          bg.moveAfter(ly);
        }
        placed++;
        log("placed " + it.label + " @" + it.at + " (" + it.dur + "s, " + it.layout + ")");
      } catch (e3) { errs.push(it.label + ": " + e3.toString()); }
    }
    log("OK: " + placed + "/" + P.items.length + " inserts placed into \"" + P.comp + "\"");
    if (errs.length) log("ERRS:\n" + errs.join("\n"));
    try { comp.openInViewer(); } catch (ev) {}
    flush();
  } catch (err) { log("ERROR: " + err.toString()); flush(); }
})();
