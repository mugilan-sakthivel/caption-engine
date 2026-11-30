// rawtest_setup.jsx — fresh project + one comp with the given clips laid end-to-end
// in filename order (the way a raw recording session lands in a comp). Reads
// engine/rawtest_setup_params.json {files:[], comp:"", project:""}; saves the project.
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var LOG = ENG + "/rawtest_setup.log";
  var lines = [];
  function log(s) { lines.push(s); }
  function flush() { try { var f = new File(LOG); f.open("w"); f.write(lines.join("\n")); f.close(); } catch (e) {} }
  try {
    var pf = new File(ENG + "/rawtest_setup_params.json"); pf.open("r");
    var P = eval("(" + pf.read() + ")"); pf.close();

    app.newProject();

    var items = [];
    for (var i = 0; i < P.files.length; i++) {
      var f = new File(P.files[i]);
      if (!f.exists) { log("MISSING " + P.files[i]); continue; }
      try { items.push(app.project.importFile(new ImportOptions(f))); }
      catch (e1) { log("IMPORT FAIL " + P.files[i] + ": " + e1.toString()); }
    }
    if (!items.length) throw new Error("no clips imported");

    var w = items[0].width, h = items[0].height;
    var fps = items[0].frameRate || 29.97;
    var total = 0;
    for (var d = 0; d < items.length; d++) total += items[d].duration;

    var comp = app.project.items.addComp(P.comp, w, h, 1, total, fps);
    var t = 0;
    for (var k = 0; k < items.length; k++) {
      var ly = comp.layers.add(items[k]);
      ly.startTime = t;
      t += items[k].duration;
    }
    app.project.save(new File(P.project));
    try { comp.openInViewer(); } catch (ev) {}
    log("OK " + items.length + " clips, " + w + "x" + h + " @" + fps + "fps, total " + total.toFixed(1) + "s");
    flush();
  } catch (err) { log("ERROR: " + err.toString()); flush(); }
})();
