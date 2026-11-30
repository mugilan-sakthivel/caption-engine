// add_source_broll.jsx — place source-b-roll assets (highlight clips / stills)
// into a comp as CENTRE-CARDS per the b-roll doctrine: full comp width, centered,
// 2.5-4s, above all layers, audio off. Layers named "SRC: <slug>" so he can
// approve/nudge each. Reads engine/add_source_broll_params.json:
//   { comp: "RAW CUT", items: [{ file, at, dur, slug }] }
#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
(function () {
    try {
        var P = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/add_source_broll_params.json");
        var comp = null;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === P.comp) { comp = it; break; }
        }
        if (!comp) { CE.log("ERROR: comp not found: " + P.comp); CE.flush("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/add_source_broll.log"); return; }
        if (P.dupAs) {
            // never touch his edited comp — work on a duplicate he can review
            var existing = null;
            for (var d = 1; d <= app.project.numItems; d++) {
                var di = app.project.item(d);
                if (di instanceof CompItem && di.name === P.dupAs) { existing = di; break; }
            }
            comp = existing || comp.duplicate();
            comp.name = P.dupAs;
        }
        // idempotent re-runs: clear previous SRC: layers before placing
        for (var r = comp.numLayers; r >= 1; r--) {
            if (comp.layer(r).name.indexOf("SRC: ") === 0) comp.layer(r).remove();
        }
        for (var j = 0; j < P.items.length; j++) {
            var e = P.items[j];
            var f = new File(e.file);
            if (!f.exists) { CE.log("MISSING " + e.file); continue; }
            var item = app.project.importFile(new ImportOptions(f));
            var lyr = comp.layers.add(item);
            lyr.name = "SRC: " + e.slug;
            lyr.startTime = e.at;
            lyr.inPoint = e.at;
            lyr.outPoint = e.at + e.dur;
            lyr.audioEnabled = false;
            lyr.label = 9; // green — reviewable inserts
            // centre-card: fit to full comp width, vertically centered
            // placement per HIS measured doctrine (BROLL-DATA.md, video 34):
            // video -> full-width card in the upper-middle band (y~570);
            // still -> small card (~650px wide) in the lower zone (y~1430)
            var isVideo = /\.(mp4|mov|m4v)$/i.test(e.file);
            var sc, px, py;
            if (isVideo) {
                sc = (comp.width / item.width) * 100;
                px = comp.width / 2; py = comp.height * 0.30;
            } else {
                sc = (650 / item.width) * 100;
                px = comp.width / 2 + ((j % 2) ? 22 : -18); py = comp.height * 0.745;
            }
            lyr.property("Transform").property("Scale").setValue([sc, sc]);
            lyr.property("Transform").property("Position").setValue([px, py]);
            var mv = new MarkerValue("source: " + e.slug);
            mv.duration = e.dur;
            comp.markerProperty.setValueAtTime(e.at, mv);
            CE.log("SRC " + e.slug + " @" + e.at + "s for " + e.dur + "s (scale " + sc.toFixed(1) + "%)");
        }
        if (P.framePngBase) {
            for (var k = 0; k < P.items.length; k++) {
                var tt = P.items[k].at + Math.min(1, P.items[k].dur / 2);
                comp.saveFrameToPng(tt, new File(P.framePngBase + "_" + k + ".png"));
            }
        }
        CE.log("OK " + P.items.length + " item(s) placed in " + (P.dupAs || P.comp));
    } catch (err) { CE.log("ERROR: " + err.toString()); }
    CE.flush("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/add_source_broll.log");
})();
