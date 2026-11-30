(function () {
  var OUT = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_probe.json";
  var o = {};
  try {
    var c = app.project.activeItem;
    o.projectFile = app.project.file ? app.project.file.fsName : null;
    if (c && c instanceof CompItem) {
      o.comp = c.name; o.w = c.width; o.h = c.height;
      o.duration = c.duration; o.fps = c.frameRate; o.numLayers = c.numLayers;
      o.layers = [];
      for (var i = 1; i <= c.numLayers; i++) {
        var L = c.layer(i);
        o.layers.push({ i: i, name: L.name, type: (L instanceof TextLayer ? "text" : (L.hasAudio ? "av" : "other")), hasAudio: L.hasAudio, inP: L.inPoint, outP: L.outPoint });
      }
    } else { o.comp = null; }
  } catch (e) { o.error = e.toString(); }
  var f = new File(OUT); f.open("w"); f.write(o.toSource()); f.close();
})();
