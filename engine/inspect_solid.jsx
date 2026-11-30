// inspect_solid.jsx — dump the example solid's properties from RAW CUT - Comp 1
(function () {
  var OUT = File($.fileName).parent.fsName + "/inspect_solid_log.txt";
  function log(s) { var f = new File(OUT); f.open("w"); f.write(s); f.close(); }
  try {
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === "RAW CUT - Comp 1") { comp = it; break; }
    }
    if (!comp) { log("ERROR: comp not found"); return; }
    var lines = ["comp " + comp.width + "x" + comp.height];
    for (var L = 1; L <= comp.numLayers; L++) {
      try {
        var ly = comp.layer(L);
        if (!(ly.source && ly.source.mainSource && ly.source.mainSource instanceof SolidSource)) continue;
        var sw = ly.source.width, sh = ly.source.height;
        var c = ly.source.mainSource.color;
        var col = c[0].toFixed(2) + "," + c[1].toFixed(2) + "," + c[2].toFixed(2);
        var pos = "?", sc = "?";
        try { pos = ly.property("Transform").property("Position").value.toString(); } catch (e1) {}
        try { sc = ly.property("Transform").property("Scale").value.toString(); } catch (e2) {}
        lines.push("idx " + L + " SOLID '" + ly.name + "' " + sw + "x" + sh + " color(" + col + ") in " +
          ly.inPoint.toFixed(2) + "-" + ly.outPoint.toFixed(2) + " pos [" + pos + "] scale [" + sc + "]" +
          " above='" + (L > 1 ? comp.layer(L - 1).name : "-") + "' below='" + (L < comp.numLayers ? comp.layer(L + 1).name : "-") + "'");
      } catch (e3) { lines.push("idx " + L + " (skip: " + e3.toString() + ")"); }
    }
    log(lines.join("\n"));
  } catch (e) { log("ERROR: " + e.toString()); }
})();
