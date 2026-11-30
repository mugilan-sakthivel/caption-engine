// add_census_card.jsx — drop the census figure as a timed overlay card in RAW CUT - Comp 1
(function () {
  var OUT = File($.fileName).parent.fsName + "/add_census_card_log.txt";
  function log(s) { var f = new File(OUT); f.open("w"); f.write(s); f.close(); }
  try {
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === "RAW CUT - Comp 1") { comp = it; break; }
    }
    if (!comp) { log("ERROR: comp not found"); return; }
    // remove a previous attempt if rerun
    for (var L = comp.numLayers; L >= 1; L--) {
      if (comp.layer(L).name === "CENSUS Fig 2.3") comp.layer(L).remove();
    }
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/rawcut/broll/census/figure_2_3_unemployment_educated_youth.png");
    if (!f.exists) { log("ERROR: png missing"); return; }
    var io = new ImportOptions(f);
    var item = app.project.importFile(io);
    var lyr = comp.layers.add(item);
    lyr.name = "CENSUS Fig 2.3";
    var T0 = 23.8, DUR = 4.5;
    lyr.startTime = T0;
    lyr.inPoint = T0;
    lyr.outPoint = T0 + DUR;
    // center-overlay card like the METR graph: ~92% comp width, centered, over the face zone
    var sc = (comp.width * 0.92) / item.width * 100;
    lyr.property("Transform").property("Scale").setValue([sc, sc]);
    lyr.property("Transform").property("Position").setValue([comp.width / 2, comp.height * 0.44]);
    lyr.moveToBeginning();
    lyr.marker.setValueAtTime(T0, new MarkerValue("census proof: SWI 2023 Fig 2.3 (PLFS 2021-22)"));
    log("OK: layer at " + T0 + "s for " + DUR + "s, scale " + sc.toFixed(1) + "%");
  } catch (e) { log("ERROR: " + e.toString()); }
})();
