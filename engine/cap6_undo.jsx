(function () {
  var LOG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_undo.log";
  var o = [];
  try {
    app.executeCommand(app.findMenuCommandId("Undo"));
    var c = app.project.activeItem;
    o.push("after undo: comp=" + c.name + " layers=" + c.numLayers + " dur=" + c.duration.toFixed(2) + " markers=" + c.markerProperty.numKeys);
    for (var i = 1; i <= c.numLayers && i <= 30; i++) {
      var L = c.layer(i);
      o.push(i + " | " + L.name + " | in=" + L.inPoint.toFixed(2) + " out=" + L.outPoint.toFixed(2) + " st=" + L.startTime.toFixed(2));
    }
  } catch (e) { o.push("ERROR " + e.toString()); }
  var f = new File(LOG); f.open("w"); f.write(o.join("\n")); f.close();
})();
