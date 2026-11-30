(function () {
  var OUT = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_audio.log";
  function log(s) { var f = new File(OUT); f.open("w"); f.write(s); f.close(); }
  try {
    var comp = app.project.activeItem;
    if (!(comp && comp instanceof CompItem)) { log("ERROR: no active comp"); return; }
    var sWA = comp.workAreaStart, sWD = comp.workAreaDuration;
    comp.workAreaStart = 0; comp.workAreaDuration = comp.duration;
    var rq = app.project.renderQueue, parked = [];
    for (var q = 1; q <= rq.numItems; q++) {
      if (rq.item(q).status === RQItemStatus.QUEUED) { rq.item(q).render = false; parked.push(q); }
    }
    var item = rq.items.add(comp);
    var om = item.outputModule(1);
    om.applyTemplate("AIFF 48kHz");
    var dest = new File("/tmp/cap6/comp_audio.aif");
    om.file = dest;
    rq.render();
    try { item.remove(); } catch (e1) {}
    for (var p = 0; p < parked.length; p++) { try { rq.item(parked[p]).render = true; } catch (e2) {} }
    comp.workAreaStart = sWA; comp.workAreaDuration = sWD;
    log(dest.exists ? ("OK " + dest.fsName + " " + (dest.length/1048576).toFixed(1) + "MB dur=" + comp.duration.toFixed(2))
                    : "ERROR: no file rendered");
  } catch (e) { log("ERROR: " + e.toString()); }
})();
