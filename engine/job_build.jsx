// job_build.jsx — product worker build: FRESH project, RAW CUT comp from a job's
// cuts.json (file paths already point into the job's Footage/ folder so the saved
// .aep relinks relatively wherever it's unzipped), saved to the job's project path.
// Reads engine/job_build_params.json: { cuts: "<abs cuts.json>", project: "<abs .aep>" }
#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
(function () {
    try {
        var PARAMS = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/job_build_params.json");
        var P = CE.readJSON(PARAMS.cuts);
        app.newProject();
        function getFootage(fsPath) {
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if (it instanceof FootageItem && it.mainSource && it.mainSource.file &&
                    it.mainSource.file.fsName === fsPath) return it;
            }
            return app.project.importFile(new ImportOptions(new File(fsPath)));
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
        if (PARAMS.cleanAudio) {
            var cf = new File(PARAMS.cleanAudio);
            if (cf.exists) {
                var citem = app.project.importFile(new ImportOptions(cf));
                var cly = comp.layers.add(citem);
                cly.name = "CLEAN SPEECH";
                cly.startTime = 0;
                cly.moveToBeginning();
                cly.audioEnabled = false;   // opt-in: unmute to use the clean track
                CE.log("clean speech layer added (muted — unmute to use)");
            }
        }
        app.project.save(new File(PARAMS.project));
        CE.log("OK saved " + PARAMS.project);
    } catch (err) { CE.log("ERROR: " + err.toString()); }
    CE.flush("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/job_build.log");
})();
