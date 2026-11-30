#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
// Recover: assemble captions from cached pages, skipping the GPT step.
// Reads engine/inplace_params.json — same contract as original, but does NOT
// import the AEP a second time (it was already imported by the failed run).
(function () {
    var P = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/inplace_params.json");
    // Remove stale failed clone, then re-clone the template comp.
    var src = CE.findComp("CE_TEMPLATE_" + P.srcComp)
           || CE.findComp(P.srcComp); // fallback — the failed run left the original name
    if (!src) {
        // import hadn't happened (unlikely) — do it now
        app.beginSuppressDialogs();
        try { app.project.importFile(new ImportOptions(new File(P.templateAep))); } catch (e) {}
        app.endSuppressDialogs(false);
        src = CE.findComp(P.srcComp);
        if (!src) throw new Error("source comp not found after fresh import: " + P.srcComp);
    }
    src.name = "CE_TEMPLATE_" + P.srcComp; // rename to avoid collision

    // delete previous failed CE_CAPTIONS
    var old = CE.findComp(P.capsComp);
    if (old) old.remove();

    CE.newComp(P.capsComp, P.w, P.h, P.fps, P.dur).motionBlur = true;
    CE.log("OK");
    CE.flush(P.prepLog);
})();
