#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
// In-place captioning, step B: nest the populated captions comp into the editor's
// target comp, above the selected video layer, scaled to fit, aligned to the
// video layer's start. Never saves. Reads engine/inplace_params.json.
(function () {
    var P = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/inplace_params.json");
    try {
        var target = CE.findComp(P.targetComp);
        var caps = CE.findComp(P.capsComp);
        if (!target || !caps) throw new Error("target or captions comp not found");
        // remove a previous captions layer from an earlier run
        for (var j = target.numLayers; j >= 1; j--) {
            if (target.layer(j).source === caps && target.layer(j).name === "CAPTIONS") continue;
            if (target.layer(j).name === "CAPTIONS") target.layer(j).remove();
        }
        var nl = target.layers.add(caps);
        nl.name = "CAPTIONS";
        var s = 100 * target.width / caps.width;
        nl.property("ADBE Transform Group").property("ADBE Scale").setValue([s, s]);
        nl.property("ADBE Transform Group").property("ADBE Position").setValue([target.width / 2, target.height / 2]);
        nl.startTime = P.layerStart || 0;
        if (P.targetLayerIndex && P.targetLayerIndex >= 1 && P.targetLayerIndex <= target.numLayers) {
            try { nl.moveBefore(target.layer(P.targetLayerIndex + 1)); } catch (eM) {}
        }
        nl.motionBlur = true;
        CE.log("nested at scale " + s.toFixed(1) + "% start=" + (P.layerStart || 0));
        CE.log("OK");
    } catch (e) { CE.log("ERROR: " + e.toString()); }
    CE.flush(P.nestLog);
})();
