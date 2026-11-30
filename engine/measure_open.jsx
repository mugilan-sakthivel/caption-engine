// measure_open.jsx — dump the CURRENTLY OPEN project's comps/layers in the same
// schema as measure_multi.jsx → engine/measure_OPEN.json (renamed by caller).
(function () {
  var HERE = File($.fileName).parent.fsName;
  function kind(ly) {
    try {
      if (ly instanceof TextLayer) return "text";
      if (!ly.source) return "other";
      if (ly.source instanceof CompItem) return "comp";
      var s = ly.source;
      if (s.mainSource && (s.mainSource instanceof SolidSource)) return "solid";
      if (s.mainSource instanceof FileSource) {
        if (s.duration && s.duration > 0.4 && s.hasVideo) return "video";
        return "still";
      }
      return "other";
    } catch (e) { return "other"; }
  }
  var proj = app.project;
  var comps = [];
  for (var i = 1; i <= proj.numItems; i++) {
    var it = proj.item(i);
    if (!(it instanceof CompItem) || it.numLayers === 0) continue;
    var layers = [];
    for (var L = 1; L <= it.numLayers; L++) {
      var ly = it.layer(L);
      var o = { idx: L, name: ly.name, kind: kind(ly), inP: ly.inPoint, outP: ly.outPoint,
                dur: ly.outPoint - ly.inPoint, enabled: ly.enabled, hasAudio: ly.hasAudio };
      try { o.src = ly.source ? (ly.source.name || "") : ""; } catch (e) { o.src = ""; }
      try {
        o.pos = ly.property("Transform").property("Position").value;
        o.scl = ly.property("Transform").property("Scale").value;
        if (ly.source && ly.source.width) { o.w = ly.source.width; o.h = ly.source.height; }
      } catch (e2) {}
      layers.push(o);
    }
    comps.push({ comp: it.name, dur: it.duration, w: it.width, h: it.height, fps: it.frameRate, layers: layers });
  }
  var f = new File(HERE + "/measure_OPEN.json");
  f.open("w");
  f.write(JSON.stringify({ project: proj.file ? proj.file.name : "unsaved", comps: comps }));
  f.close();
})();
