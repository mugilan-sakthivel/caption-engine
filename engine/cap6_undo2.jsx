(function () {
  var LOG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_undo.log";
  var o = [];
  try {
    var id = app.findMenuCommandId("Undo");
    for (var n = 0; n < 12; n++) {
      var c = app.project.activeItem;
      o.push(n + ": layers=" + c.numLayers + " dur=" + c.duration.toFixed(2) + " markers=" + c.markerProperty.numKeys);
      if (c.numLayers <= 25 && c.duration > 380) break;
      app.executeCommand(id);
    }
    var c2 = app.project.activeItem;
    o.push("FINAL layers=" + c2.numLayers + " dur=" + c2.duration.toFixed(2) + " markers=" + c2.markerProperty.numKeys);
    for (var i = 1; i <= c2.numLayers; i++) {
      var L = c2.layer(i);
      o.push(i + " | " + L.name + " | in=" + L.inPoint.toFixed(2) + " out=" + L.outPoint.toFixed(2) + " st=" + L.startTime.toFixed(2));
    }
  } catch (e) { o.push("ERROR " + e.toString()); }
  var f = new File(LOG); f.open("w"); f.write(o.join("\n")); f.close();
})();
