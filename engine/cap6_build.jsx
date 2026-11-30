// cap6_build.jsx — simple 3-6 word caption pages into the ACTIVE comp. No animation.
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var LOG = ENG + "/cap6_build.log";
  function log(s) { var f = new File(LOG); f.open("w"); f.write(s); f.close(); }
  try {
    var comp = app.project.activeItem;
    if (!(comp && comp instanceof CompItem)) { log("ERROR: no active comp"); return; }
    var pf = new File(ENG + "/cap6_pages.json"); pf.open("r");
    var P = JSON.parse(pf.read()); pf.close();
    var pages = P.pages;

    app.beginUndoGroup("Simple captions");
    var stripped = 0;
    for (var L = comp.numLayers; L >= 1; L--) {
      if (comp.layer(L).name.indexOf("CAP ") === 0) { comp.layer(L).remove(); stripped++; }
    }

    var FS = 76, BOXW = comp.width * 0.84, BOXH = 420;
    var made = 0;
    for (var p = 0; p < pages.length; p++) {
      var pg = pages[p];
      var ly = comp.layers.addBoxText([BOXW, BOXH]);
      ly.name = "CAP " + (p + 1);
      var st = ly.property("Source Text");
      var doc = st.value;
      doc.text = pg.text;
      doc.font = "SFProDisplay-Bold";
      doc.fontSize = FS;
      doc.fillColor = [1, 1, 1];
      doc.applyFill = true;
      doc.applyStroke = true;
      doc.strokeColor = [0, 0, 0];
      doc.strokeWidth = Math.round(FS * 0.04);
      doc.strokeOverFill = false;
      doc.justification = ParagraphJustification.CENTER_JUSTIFY;
      doc.tracking = 25;
      doc.leading = Math.round(FS * 1.18);
      doc.boxTextSize = [BOXW, BOXH];
      st.setValue(doc);

      // centre the text box horizontally; sit it in the lower third
      ly.property("Transform").property("Position").setValue([comp.width / 2, comp.height * 0.66]);
      var anch = ly.property("Transform").property("Anchor Point");
      var r = ly.sourceRectAtTime(pg.start, false);
      anch.setValue([r.left + r.width / 2, r.top + r.height / 2]);

      var inT = Math.max(0, pg.start - 0.05);
      var outT = pg.end + 0.15;
      if (p + 1 < pages.length) {
        var nextIn = Math.max(0, pages[p + 1].start - 0.05);
        if (outT > nextIn) outT = nextIn;
      }
      if (outT > comp.duration) outT = comp.duration;
      if (outT <= inT) outT = Math.min(comp.duration, inT + 0.2);
      ly.inPoint = inT;
      ly.outPoint = outT;
      made++;
    }
    app.endUndoGroup();
    log("OK pages=" + made + " stripped=" + stripped + " comp=" + comp.name);
  } catch (e) { log("ERROR: " + e.toString() + " line " + e.line); }
})();
