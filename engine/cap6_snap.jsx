(function () {
  var LOG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_snap.log";
  function log(s) { var f = new File(LOG); f.open("w"); f.write(s); f.close(); }
  try {
    var comp = app.project.activeItem;
    var ts = [30.5, 33.9, 194.9, 250.0];
    var out = [];
    for (var i = 0; i < ts.length; i++) {
      var f = new File("/tmp/cap6/frame_" + ts[i] + ".png");
      comp.saveFrameToPng(ts[i], f);
      out.push(f.fsName + (f.exists ? " ok" : " MISSING"));
    }
    log("OK\n" + out.join("\n"));
  } catch (e) { log("ERROR: " + e.toString()); }
})();
