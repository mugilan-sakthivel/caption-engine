// render_audio_only.jsx — render the comp's audio (full duration, uncompressed AIFF)
// to ~/Downloads via the render queue. No frames drawn, work area restored after.
(function () {
  var OUT = File($.fileName).parent.fsName + "/render_audio_only_log.txt";
  function log(s) { var f = new File(OUT); f.open("w"); f.write(s); f.close(); }
  try {
    var COMP = "RAW CUT - Comp 1";
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === COMP) { comp = it; break; }
    }
    if (!comp) { log("ERROR: comp not found: " + COMP); return; }

    var savedWAStart = comp.workAreaStart, savedWADur = comp.workAreaDuration;
    comp.workAreaStart = 0; comp.workAreaDuration = comp.duration;

    var rq = app.project.renderQueue;
    var parked = [];
    for (var q = 1; q <= rq.numItems; q++) {
      if (rq.item(q).status === RQItemStatus.QUEUED) { rq.item(q).render = false; parked.push(q); }
    }
    var item = rq.items.add(comp);
    var om = item.outputModule(1);
    om.applyTemplate("AIFF 48kHz"); // uncompressed PCM — highest-quality audio export AE offers
    var dest = new File("~/Downloads/RAW CUT - Comp 1 audio.aif");
    om.file = dest;
    rq.render();
    try { item.remove(); } catch (eR) {}
    for (var p = 0; p < parked.length; p++) { try { rq.item(parked[p]).render = true; } catch (eP) {} }
    comp.workAreaStart = savedWAStart; comp.workAreaDuration = savedWADur;

    if (dest.exists) log("OK: " + dest.fsName + " (" + (dest.length / 1048576).toFixed(1) + " MB, " + comp.duration.toFixed(1) + "s)");
    else log("ERROR: render produced no file");
  } catch (e) { log("ERROR: " + e.toString()); }
})();
