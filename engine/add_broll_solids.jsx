// add_broll_solids.jsx — duplicate the editor's example solid under every
// single-center b-roll, matched exactly to each b-roll's in/out.
(function () {
  var OUT = File($.fileName).parent.fsName + "/add_broll_solids_log.txt";
  function log(s) { var f = new File(OUT); f.open("w"); f.write(s); f.close(); }
  try {
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === "RAW CUT - Comp 1") { comp = it; break; }
    }
    if (!comp) { log("ERROR: comp not found"); return; }

    // the editor's example solid
    var example = null;
    for (var L = 1; L <= comp.numLayers; L++) {
      if (comp.layer(L).name.indexOf("Dark Blue Solid") === 0) { example = comp.layer(L); break; }
    }
    if (!example) { log("ERROR: example 'Dark Blue Solid' layer not found"); return; }

    // remove previous auto solids on rerun
    for (var R = comp.numLayers; R >= 1; R--) {
      if (comp.layer(R).name.indexOf("BG SOLID:") === 0) comp.layer(R).remove();
    }

    // single-center b-roll layers: movie screen recordings, census figure, Mysore clip
    function isTarget(ly) {
      try {
        if (!ly.source || !(ly.source.file)) {
          // census PNG / images have source.file too; solids caught above
        }
        var n = (ly.source && ly.source.name) ? String(ly.source.name) : String(ly.name);
        if (n.indexOf("Screen Recording") === 0) return true;
        if (n.indexOf("figure_") === 0) return true;
        if (n.indexOf("Job Fai") === 0) return true; // Mysore job fair clip
      } catch (e) {}
      return false;
    }

    var made = [];
    // collect first (indices shift as we insert)
    var targets = [];
    for (var T = 1; T <= comp.numLayers; T++) {
      var ly = comp.layer(T);
      if (ly.name.indexOf("BG SOLID:") === 0) continue;
      if (isTarget(ly)) targets.push(ly);
    }
    for (var k = 0; k < targets.length; k++) {
      var b = targets[k];
      var dup = example.duplicate();
      dup.name = "BG SOLID: " + b.name.substr(0, 24);
      dup.startTime = example.startTime + (b.inPoint - example.inPoint);
      dup.inPoint = b.inPoint;
      dup.outPoint = b.outPoint;
      dup.moveAfter(b); // directly below its b-roll
      made.push(dup.name + " " + b.inPoint.toFixed(2) + "-" + b.outPoint.toFixed(2));
    }
    log("OK: " + made.length + " solids\n" + made.join("\n"));
  } catch (e) { log("ERROR: " + e.toString()); }
})();
