// comp_export.jsx — export the ACTIVE/NAMED comp's edited AUDIO (render queue,
// audio-only = fast, no frames drawn) plus a video-layer map so the harness can
// measure picture signals (luma, cuts) from the original source files without
// rendering video. Reads engine/comp_export_params.json:
//   { compName, previewBase, outJson, logPath }
// Writes outJson: { comp, w, h, fps, dur, workStart, workDur, preview, segments:[
//   { file, in, out, start } ] }   (times in comp seconds; sourceTime = t - start)
#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
(function () {
    var params = null;
    try {
        params = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/comp_export_params.json");
        var comp = null;
        if (params.compName) comp = CE.findComp(params.compName);
        if (!comp && app.project.activeItem && app.project.activeItem instanceof CompItem) comp = app.project.activeItem;
        if (!comp) throw new Error("comp not found: " + (params.compName || "(active)"));

        // Caption the FULL comp: the render queue renders the work area, and an
        // accidentally-narrowed work area once silently cut captions at 89s of a
        // 2-minute video. Widen for the export, restore the editor's setting after.
        var savedWAStart = comp.workAreaStart, savedWADur = comp.workAreaDuration;
        var narrowed = (savedWAStart > 0.001 || savedWADur < comp.duration - 0.001);
        if (narrowed) { comp.workAreaStart = 0; comp.workAreaDuration = comp.duration; }

        var rq = app.project.renderQueue;
        var parked = [];
        for (var i = 1; i <= rq.numItems; i++) {
            var it = rq.item(i);
            if (it.status === RQItemStatus.QUEUED) { it.render = false; parked.push(i); }
        }
        var item = rq.items.add(comp);
        var om = item.outputModule(1);
        var preview;
        try {
            om.applyTemplate("AIFF 48kHz"); // audio-only: fast, no frames rendered
            preview = params.previewBase + ".aif";
        } catch (eT) {
            om.applyTemplate("Lossless"); // fallback: full render, still correct
            preview = params.previewBase + ".mov";
        }
        om.file = new File(preview);
        rq.render();
        try { item.remove(); } catch (eR) {}
        for (var p = 0; p < parked.length; p++) {
            try { rq.item(parked[p]).render = true; } catch (eP) {}
        }
        if (narrowed) { comp.workAreaStart = savedWAStart; comp.workAreaDuration = savedWADur; }
        if (narrowed) CE.log("NOTE: work area was " + savedWADur.toFixed(1) + "s of " + comp.duration.toFixed(1) + "s — exported the FULL comp (work area restored)");
        if (!new File(preview).exists) throw new Error("render queue produced no file at " + preview);

        function jstr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
        var segs = [];
        for (var L = 1; L <= comp.numLayers; L++) {
            var ly = comp.layer(L);
            try {
                if (!ly.enabled || !(ly instanceof AVLayer) || !ly.hasVideo) continue;
                if (!ly.source || !ly.source.mainSource || !ly.source.mainSource.file) continue;
                if (!ly.source.hasVideo) continue; // audio-only footage
                segs.push('{"file":' + jstr(ly.source.mainSource.file.fsName) +
                    ',"in":' + ly.inPoint + ',"out":' + ly.outPoint + ',"start":' + ly.startTime + '}');
            } catch (eL) {}
        }
        var f = new File(params.outJson);
        f.encoding = "UTF-8"; f.open("w");
        f.write('{"comp":' + jstr(comp.name) + ',"w":' + comp.width + ',"h":' + comp.height +
            ',"fps":' + comp.frameRate + ',"dur":' + comp.duration +
            ',"workStart":' + comp.workAreaStart + ',"workDur":' + comp.workAreaDuration +
            ',"preview":' + jstr(preview) + ',"segments":[' + segs.join(",") + ']}');
        f.close();
        CE.log("OK");
    } catch (err) {
        CE.log("ERROR: " + err.toString());
    }
    try { CE.flush(params && params.logPath ? params.logPath : "/tmp/ce_comp_export.log"); } catch (e2) {}
})();
