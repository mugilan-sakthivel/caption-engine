// rawcut_build.jsx — build a ROUGH CUT comp in the OPEN project from a cut list.
// Reads engine/rawcut_cuts.json: { comp, w, h, fps, dur, items:[{file, src_in,
// src_out, at, why}] }. Each item becomes a trimmed layer at its comp position,
// with a comp marker at the seam explaining the decision. Nondestructive: the
// original comp and footage are untouched; every cut point stays draggable.
#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
(function () {
    try {
        var P = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/rawcut_cuts.json");
        // footage: reuse project items by file path, import if missing
        function getFootage(fsPath) {
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if (it instanceof FootageItem && it.mainSource && it.mainSource.file &&
                    it.mainSource.file.fsName === fsPath) return it;
            }
            var io = new ImportOptions(new File(fsPath));
            return app.project.importFile(io);
        }
        // fresh comp (replace an earlier ROUGH CUT from a previous run)
        for (var c = app.project.numItems; c >= 1; c--) {
            var pc = app.project.item(c);
            if (pc instanceof CompItem && pc.name === P.comp) pc.remove();
        }
        var comp = app.project.items.addComp(P.comp, P.w, P.h, 1, P.dur, P.fps);
        for (var j = 0; j < P.items.length; j++) {
            var e = P.items[j];
            var lyr = comp.layers.add(getFootage(e.file));
            lyr.startTime = e.at - e.src_in;
            lyr.inPoint = e.at;
            lyr.outPoint = e.at + (e.src_out - e.src_in);
            lyr.moveToEnd();
            var mv = new MarkerValue(e.why);
            mv.duration = (e.src_out - e.src_in);
            comp.markerProperty.setValueAtTime(e.at, mv);
            CE.log("seg " + (j + 1) + " @" + e.at.toFixed(2) + "s  " + e.why);
        }
        comp.openInViewer();
        CE.log("OK");
    } catch (err) { CE.log("ERROR: " + err.toString()); }
    CE.flush("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/rawcut_build.log");
})();
