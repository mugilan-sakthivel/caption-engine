// add_clean_audio.jsx — import a cleaned speech WAV and add it to a comp as an
// audio layer at t=0, named "CLEAN SPEECH". Original layers untouched.
// Reads engine/add_clean_audio_params.json {comp, file}.
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var lines = [];
  try {
    var pf = new File(ENG + "/add_clean_audio_params.json"); pf.open("r");
    var P = eval("(" + pf.read() + ")"); pf.close();
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === P.comp) { comp = it; break; }
    }
    if (!comp && app.project.activeItem instanceof CompItem) comp = app.project.activeItem;
    if (!comp) throw new Error("comp not found: " + P.comp);
    // replace a previous CLEAN SPEECH layer (re-run friendly)
    for (var L = comp.numLayers; L >= 1; L--) {
      if (comp.layer(L).name === "CLEAN SPEECH") comp.layer(L).remove();
    }
    var f = new File(P.file);
    if (!f.exists) throw new Error("file missing: " + P.file);
    var item = app.project.importFile(new ImportOptions(f));
    var ly = comp.layers.add(item);
    ly.name = "CLEAN SPEECH";
    ly.startTime = 0;
    ly.moveToBeginning();
    lines.push("OK added CLEAN SPEECH to " + comp.name);
  } catch (e) { lines.push("ERROR: " + e.toString()); }
  var lf = new File(ENG + "/add_clean_audio.log");
  lf.open("w"); lf.write(lines.join("\n")); lf.close();
})();
