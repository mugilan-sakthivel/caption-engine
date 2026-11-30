// simple_captions.jsx — clean 3-word captions, SF Pro Bold, white on subtle stroke.
// Reads engine/simple_captions_params.json:
//   { project, comp, transcript, maxWords, font, fontSize, yFrac }
// Opens the project, STRIPS existing text layers from the comp (style change),
// builds one text layer per <=maxWords page from the word-timed transcript,
// saves, logs "OK pages=N".
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var LOG = ENG + "/simple_captions.log";
  var lines = [];
  function log(s) { lines.push(s); }
  function flush() { try { var f = new File(LOG); f.open("w"); f.write(lines.join("\n")); f.close(); } catch (e) {} }
  try {
    var pf = new File(ENG + "/simple_captions_params.json"); pf.open("r");
    var P = eval("(" + pf.read() + ")"); pf.close();

    app.open(new File(P.project));
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var it = app.project.item(i);
      if (it instanceof CompItem && it.name === P.comp) { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found: " + P.comp);

    // strip previous caption text layers (style replacement, cut untouched)
    var stripped = 0;
    for (var L = comp.numLayers; L >= 1; L--) {
      if (comp.layer(L) instanceof TextLayer) { comp.layer(L).remove(); stripped++; }
    }

    var tf = new File(P.transcript); tf.open("r");
    var T = eval("(" + tf.read() + ")"); tf.close();
    var words = T.words;

    // pages: up to maxWords words, break early on a speech gap > 0.8s
    var pages = [], cur = [];
    for (var w = 0; w < words.length; w++) {
      var word = words[w];
      if (cur.length && (cur.length >= P.maxWords ||
          word.start - cur[cur.length - 1].end > 0.8)) { pages.push(cur); cur = []; }
      cur.push(word);
    }
    if (cur.length) pages.push(cur);

    var made = 0;
    for (var p = 0; p < pages.length; p++) {
      var pg = pages[p];
      var txt = "";
      for (var k = 0; k < pg.length; k++) txt += (k ? " " : "") + pg[k].text;
      var inT = Math.max(0, pg[0].start - 0.04);
      var outT = Math.max(inT + 0.35, pg[pg.length - 1].end + 0.12);
      if (p + 1 < pages.length) {
        var nextIn = Math.max(0, pages[p + 1][0].start - 0.04);
        if (outT > nextIn) outT = nextIn;               // never overlap the next page
      }
      var ly = comp.layers.addText(txt);
      ly.name = "CAP " + (p + 1);
      var doc = ly.property("Source Text").value;
      doc.font = P.font;
      doc.fontSize = P.fontSize;
      doc.fillColor = [1, 1, 1];
      doc.applyStroke = true;
      doc.strokeColor = [0, 0, 0];
      doc.strokeWidth = Math.round(P.fontSize * 0.045);
      doc.strokeOverFill = false;
      doc.justification = ParagraphJustification.CENTER_JUSTIFY;
      ly.property("Source Text").setValue(doc);
      ly.property("Transform").property("Position").setValue([comp.width / 2, comp.height * P.yFrac]);
      ly.inPoint = inT;
      ly.outPoint = outT;
      made++;
    }
    app.project.save();
    log("OK pages=" + made + " stripped=" + stripped);
  } catch (err) { log("ERROR: " + err.toString()); }
  flush();
})();
