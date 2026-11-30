(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var LOG = ENG + "/cap6_mark.log";
  function log(s) { var f = new File(LOG); f.open("w"); f.write(s); f.close(); }
  try {
    var comp = app.project.activeItem;
    if (!(comp && comp instanceof CompItem)) { log("ERROR: no active comp"); return; }
    var pf = new File(ENG + "/cap6_markers.json"); pf.open("r");
    var M = JSON.parse(pf.read()).markers; pf.close();
    app.beginUndoGroup("Topic markers");
    var mp = comp.markerProperty;
    for (var k = mp.numKeys; k >= 1; k--) mp.removeKey(k);   // clear old comp markers
    var out = [];
    for (var i = 0; i < M.length; i++) {
      var mk = new MarkerValue(M[i].name);
      mk.comment = M[i].name;
      mp.setValueAtTime(M[i].t, mk);
      out.push(M[i].t.toFixed(2) + "s  " + M[i].name);
    }
    app.endUndoGroup();
    log("OK markers=" + mp.numKeys + "\n" + out.join("\n"));
  } catch (e) { log("ERROR: " + e.toString() + " line " + e.line); }
})();
