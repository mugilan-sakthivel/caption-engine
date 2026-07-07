#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
// Hand-built akarshana logic recreating the original's first 5 pages (0-8.04s)
// for SSIM scoring against the same CE_GT used by the AI template.
(function () {
    var DIR = "/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/_handtest";
    try {
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e0) {}
        app.beginSuppressDialogs();
        try { app.open(new File("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/akarshana_ai/selftest.aep")); } catch (eO) {}
        app.endSuppressDialogs(false);

        var srcComp = CE.findComp("subtitles - akarshana");
        var master = CE.findLayer(srcComp, "I am happy                     to join KALVIUM");
        if (!master) throw new Error("master not found");

        var main = CE.newComp("HAND_REC", 2160, 3840, 25, 8.04);
        var bg = CE.addSolid(main, [0, 0, 0], "BG");

        var pages = [
            { "in": 0.00, out: 1.40, text: "I am *happy*\n                    to join\n*KALVIUM*" },
            { "in": 1.40, out: 3.32, text: "the only thing is\n                            I have to \n*push myself*" },
            { "in": 3.32, out: 5.52, text: "I have to  *explore*\n         even more better in\n*tech field*" },
            { "in": 5.60, out: 6.88, text: "thats what I have to do " },
            { "in": 6.88, out: 8.04, text: "In *other* colleges " }
        ];
        var BIG = 200;
        for (var p = 0; p < pages.length; p++) {
            var page = pages[p];
            var parsed = CE.parseMarkers(page.text);
            var nl = CE.copyLayerTo(master, main, "cap_" + (p + 1));
            CE.retime(nl, page["in"], page.out);
            var ranges = [];
            for (var r = 0; r < parsed.ranges.length; r++)
                ranges.push({ start: parsed.ranges[r].start, end: parsed.ranges[r].end, fontSize: BIG });
            CE.setText(nl, parsed.clean, { leading: parsed.ranges.length ? 150 : null, ranges: ranges });
            var dur = page.out - page["in"];
            var sweep = Math.max(0.28, Math.min(1.64, dur * 0.75));
            var offset = nl.property("ADBE Text Properties").property("ADBE Text Animators")
                .property("Blur In By Word Animator").property("ADBE Text Selectors")
                .property("Range Selector 1").property("ADBE Text Percent Offset");
            CE.clearKeys(offset);
            offset.setValueAtTime(page["in"], -50);
            offset.setValueAtTime(page["in"] + sweep, 100);
            CE.centerBlock(nl, 2160, 2228, page["in"] + sweep + 0.05);
            CE.log("page " + (p + 1) + " ok");
        }
        CE.saveAs(DIR + "/hand_ak.aep");
        CE.log("OK");
    } catch (err) { CE.log("ERROR: " + err.toString()); }
    CE.flush(DIR + "/hand_ak.log");
})();
