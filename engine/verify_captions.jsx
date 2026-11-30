// verify_captions.jsx — count text layers in a comp (recursing one level into
// precomps, where caption assemblers usually nest pages) and save the project.
// Reads engine/verify_captions_params.json {comp}; writes engine/verify_captions.log
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var lines = [];
  try {
    var pf = new File(ENG + "/verify_captions_params.json"); pf.open("r");
    var P = eval("(" + pf.read() + ")"); pf.close();
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === P.comp) { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found: " + P.comp);
    function countText(c, depth) {
      var n = 0;
      for (var L = 1; L <= c.numLayers; L++) {
        var ly = c.layer(L);
        if (ly instanceof TextLayer) n++;
        else if (depth > 0 && ly.source instanceof CompItem) n += countText(ly.source, depth - 1);
      }
      return n;
    }
    var n = countText(comp, 2);
    app.project.save();
    lines.push("OK text_layers=" + n);
  } catch (e) { lines.push("ERROR: " + e.toString()); }
  var f = new File(ENG + "/verify_captions.log");
  f.open("w"); f.write(lines.join("\n")); f.close();
})();
