// Spike #2 — build a caption page template + assemble pages from words.json.
// Runs inside After Effects (ExtendScript / ES3). Writes a log for headless debugging.

var BASE = "/Users/mugilansakthivel/Developer/learning/caption-engine/spike2";
var LOG = new File(BASE + "/out/jsx.log");
var logLines = [];
function log(m) { logLines.push(m); }
function flushLog() {
    try { LOG.open("w"); LOG.write(logLines.join("\n")); LOG.close(); } catch (e) {}
}

try {
    // Allow scripts to write files (harness needs the log + project save).
    try { app.preferences.savePrefAsLong("Main Pref Section", "Pref_SCRIPTING_FILE_NETWORK_SECURITY", 1); } catch (e1) {}
    try { app.preferences.savePrefAsLong("Main Pref Section v2", "Pref_SCRIPTING_FILE_NETWORK_SECURITY", 1, PREFType.PREF_Type_MACHINE_INDEPENDENT); } catch (e2) {}

    app.beginSuppressDialogs && app.beginSuppressDialogs();
    app.newProject();
    log("project created");

    // ---- read words.json ----
    var jf = new File(BASE + "/words.json");
    jf.open("r");
    var data = eval("(" + jf.read() + ")");
    jf.close();
    var V = data.video;
    log("words.json loaded: " + data.pages.length + " pages");

    // ---- DESIGNER ROLE: build the template comp "page_2w_big" ----
    // 2 small words in a top row + 1 big yellow word below. Each word pops in
    // (scale 0 -> 130 -> 100 with ease) + quick fade.
    var TPL_DUR = 6; // generous; layers get trimmed per page
    var tpl = app.project.items.addComp("page_2w_big", V.width, V.height, 1, TPL_DUR, V.fps);

    function addWordLayer(comp, name, size, fill, pos) {
        var tl = comp.layers.addText(name);
        tl.name = name;
        var st = tl.property("Source Text");
        var td = st.value;
        td.resetCharStyle();
        td.font = "Arial-BoldMT";
        td.fontSize = size;
        td.applyFill = true;
        td.fillColor = fill;
        td.applyStroke = true;
        td.strokeColor = [0, 0, 0];
        td.strokeWidth = Math.max(6, size / 14);
        td.strokeOverFill = false;
        td.justification = ParagraphJustification.CENTER_JUSTIFY;
        st.setValue(td);
        tl.property("Transform").property("Position").setValue(pos);
        // pop-in: scale 0 -> 130 -> 100
        var sc = tl.property("Transform").property("Scale");
        sc.setValueAtTime(0.00, [0, 0]);
        sc.setValueAtTime(0.12, [130, 130]);
        sc.setValueAtTime(0.20, [100, 100]);
        var nDim = 3;
        try { nDim = sc.value.length; } catch (eDim) {}
        var easeIn = [], easeOut = [];
        for (var d = 0; d < nDim; d++) { easeIn.push(new KeyframeEase(0, 66)); easeOut.push(new KeyframeEase(0, 66)); }
        for (var k = 1; k <= sc.numKeys; k++) {
            try { sc.setTemporalEaseAtKey(k, easeIn, easeOut); }
            catch (eK) { sc.setTemporalEaseAtKey(k, [new KeyframeEase(0, 66), new KeyframeEase(0, 66), new KeyframeEase(0, 66)], [new KeyframeEase(0, 66), new KeyframeEase(0, 66), new KeyframeEase(0, 66)]); }
        }
        var op = tl.property("Transform").property("Opacity");
        op.setValueAtTime(0.00, 0);
        op.setValueAtTime(0.08, 100);
        return tl;
    }

    addWordLayer(tpl, "WORD_1", 95, [1, 1, 1], [400, 1250]);
    addWordLayer(tpl, "WORD_2", 95, [1, 1, 1], [680, 1250]);
    addWordLayer(tpl, "WORD_BIG", 210, [1, 0.83, 0], [540, 1460]);
    log("template comp built");

    // ---- HARNESS ROLE: assemble MAIN from pages ----
    var main = app.project.items.addComp("MAIN", V.width, V.height, 1, V.duration, V.fps);
    var bg = main.layers.addSolid([0.09, 0.09, 0.12], "BG", V.width, V.height, 1, V.duration);
    // a moving bar so motion/timing is visible in the render
    var bar = main.layers.addSolid([0.2, 0.45, 0.9], "MOTION_REF", 200, 60, 1, V.duration);
    var barPos = bar.property("Transform").property("Position");
    barPos.setValueAtTime(0, [100, 200]);
    barPos.setValueAtTime(V.duration, [980, 200]);

    for (var p = 0; p < data.pages.length; p++) {
        var page = data.pages[p];
        var t0 = page.t[0], t1 = page.t[1];
        var inst = tpl.duplicate();
        inst.name = "page_" + (p + 1);
        for (var slotName in page.slots) {
            var slot = page.slots[slotName];
            var lyr = inst.layer(slotName);
            var stp = lyr.property("Source Text");
            var tdoc = stp.value;
            tdoc.text = slot.text;
            stp.setValue(tdoc);
            // word reveal time, relative to page start; keyframes ride along
            lyr.startTime = slot.at - t0;
            lyr.outPoint = t1 - t0;
        }
        var pageLayer = main.layers.add(inst);
        pageLayer.startTime = t0;
        pageLayer.outPoint = t1;
        log("page " + (p + 1) + " placed at " + t0 + "s");
    }
    main.openInViewer && main.openInViewer();

    // ---- save render-ready project ----
    var pf = new File(BASE + "/out/assembled.aep");
    app.project.save(pf);
    log("saved: " + pf.fsName);
    log("OK");
} catch (err) {
    log("ERROR: " + err.toString() + " (line " + (err.line || "?") + ")");
}
flushLog();
