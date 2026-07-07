// Template profile extractor v1 — learns the Akarshana grammar from ALL pages of
// "subtitles - akarshana": per-character size/color runs (inline emphasis), line
// counts, leadings, positions/alignment, page durations, animator sweep durations.
// Dumps raw per-page facts; aggregation happens outside.

var TARGET = "/Users/mugilansakthivel/Downloads/Akarshana testimonial 02.aep";
var OUT = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/intro/out/profile_raw.txt");
var L = [];
function log(m) { L.push(m); }
function fmt(v) {
    if (v instanceof Array) { var r = []; for (var i = 0; i < v.length; i++) r.push(Math.round(v[i] * 1000) / 1000); return "[" + r.join(",") + "]"; }
    return "" + Math.round(v * 1000) / 1000;
}
try {
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
    app.open(new File(TARGET));
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && it.name === "subtitles - akarshana") { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found");
    log("COMP " + comp.width + "x" + comp.height + " @" + comp.frameRate);

    for (var j = 1; j <= comp.numLayers; j++) {
        var ly = comp.layer(j);
        if (!(ly instanceof TextLayer)) {
            log("PAGE " + j + " ICON \"" + ly.name + "\" in=" + ly.inPoint.toFixed(2) + " out=" + ly.outPoint.toFixed(2) +
                " pos=" + fmt(ly.property("ADBE Transform Group").property("ADBE Position").value) +
                " scale=" + fmt(ly.property("ADBE Transform Group").property("ADBE Scale").value));
            continue;
        }
        var st = ly.property("ADBE Text Properties").property("ADBE Text Document");
        var td = st.value;
        var txt = td.text;
        var dur = ly.outPoint - ly.inPoint;

        // per-character size + color scan -> runs
        var runs = [];
        var curSize = -1, curFill = "", runStart = 0;
        for (var c = 0; c < txt.length; c++) {
            var sz = -1, fl = "";
            try {
                var cr = td.characterRange(c, c + 1);
                sz = cr.fontSize;
                try { fl = fmt(cr.fillColor); } catch (eF2) {}
            } catch (eCR) { break; }
            if (sz !== curSize || fl !== curFill) {
                if (curSize > 0) runs.push(Math.round(curSize) + "|" + curFill + "|" + txt.substring(runStart, c).replace(/[\r\n]+/g, "\\n"));
                curSize = sz; curFill = fl; runStart = c;
            }
        }
        if (curSize > 0) runs.push(Math.round(curSize) + "|" + curFill + "|" + txt.substring(runStart).replace(/[\r\n]+/g, "\\n"));

        // animator sweep duration
        var sweep = -1;
        try {
            var off = ly.property("ADBE Text Properties").property("ADBE Text Animators")
                .property(1).property("ADBE Text Selectors").property(1).property("ADBE Text Percent Offset");
            if (off.numKeys >= 2) sweep = off.keyTime(off.numKeys) - off.keyTime(1);
        } catch (eA) {}

        var rect = ly.sourceRectAtTime(ly.inPoint + Math.min(dur - 0.05, 1.2), false);
        var pos = ly.property("ADBE Transform Group").property("ADBE Position").value;
        log("PAGE " + j + " dur=" + dur.toFixed(2) + " sweep=" + (sweep > 0 ? sweep.toFixed(2) : "?") +
            " lines=" + txt.split("\n").length +
            " pos=" + fmt(pos) + " blockW=" + Math.round(rect.width) + " blockL=" + Math.round(rect.left) +
            " leading=" + Math.round(td.leading) +
            " blockCenterX=" + Math.round(pos[0] + rect.left + rect.width / 2));
        for (var r = 0; r < runs.length; r++) log("  RUN " + runs[r]);
    }
    log("OK");
} catch (e) { log("ERROR: " + e.toString()); }
OUT.open("w"); OUT.write(L.join("\n")); OUT.close();
