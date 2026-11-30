// snap_frames.jsx — save PNG frames of a comp at given times (reads snap_params.json)
(function () {
  var HERE = File($.fileName).parent.fsName;
  var OUT = HERE + "/snap_frames_log.txt";
  function log(s) { var f = new File(OUT); f.open("w"); f.write(s); f.close(); }
  try {
    var pf = new File(HERE + "/snap_params.json"); pf.open("r");
    var params = eval("(" + pf.read() + ")"); pf.close();
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === params.comp) { comp = it; break; }
    }
    if (!comp) { log("ERROR: comp not found"); return; }
    var ok = 0;
    for (var t = 0; t < params.times.length; t++) {
      var tt = params.times[t];
      try {
        comp.saveFrameToPng(tt, new File(params.dir + "/frame_" + tt.toFixed(1).replace(".", "_") + ".png"));
        ok++;
      } catch (e1) {}
    }
    log("OK: " + ok + "/" + params.times.length + " frames");
  } catch (e) { log("ERROR: " + e.toString()); }
})();
