(function () {
  var OUT = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_verify.json";
  var o = {};
  try {
    var c = app.project.activeItem;
    o.active = c ? c.name : null; o.w = c.width; o.h = c.height;
    var caps = 0;
    for (var i = 1; i <= c.numLayers; i++) if (c.layer(i).name.indexOf("CAP ") === 0) caps++;
    o.capLayers = caps;
    var mp = c.markerProperty; o.markers = [];
    for (var k = 1; k <= mp.numKeys; k++) o.markers.push([mp.keyTime(k).toFixed(2), mp.keyValue(k).comment]);
  } catch (e) { o.error = e.toString(); }
  var f = new File(OUT); f.open("w"); f.write(o.toSource()); f.close();
})();
