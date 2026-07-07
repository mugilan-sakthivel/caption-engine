#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
// In-place captioning, step A: in the editor's OPEN project (never close/save),
// make the template's source comp available (import its AEP once) and create the
// empty captions comp at template-native size. Reads engine/inplace_params.json.
(function () {
    var P = CE.readJSON($.fileName.replace(/inplace_prep\.jsx$/, "inplace_params.json"));
    try {
        // the editor's project with the target comp must be the OPEN project
        if (!CE.findComp(P.targetComp)) throw new Error("comp '" + P.targetComp + "' is not in the currently open project — open your project (and select the layer) before captioning");
        if (!CE.findComp(P.srcComp)) {
            app.beginSuppressDialogs();
            try { app.project.importFile(new ImportOptions(new File(P.templateAep))); } catch (eI) {}
            app.endSuppressDialogs(false);
        }
        if (!CE.findComp(P.srcComp)) throw new Error("source comp unavailable after import");
        CE.newComp(P.capsComp, P.w, P.h, P.fps, P.dur).motionBlur = true;
        CE.log("OK");
    } catch (e) { CE.log("ERROR: " + e.toString()); }
    CE.flush(P.prepLog);
})();
