#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
// Hand-built ephaphra logic recreating the original lockup (0-6.04s) for SSIM
// scoring against the same CE_GT used by the AI template. Faithful to my v2
// hand-built rules: uniform 107px (no big words), leftX 265, topY 1080, rowH 110,
// indents [0,235,175], rise 112px/0.76s ease-100, motion blur, orange = normal blend.
(function () {
    var DIR = "/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/_handtest";
    try {
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e0) {}
        app.beginSuppressDialogs();
        try { app.open(new File("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/ephaphra_ai/selftest.aep")); } catch (eO) {}
        app.endSuppressDialogs(false);

        var srcComp = CE.findComp("TEXT GLOW + INVERT + ANIMATION");
        var master = CE.findLayer(srcComp, "indha ");
        if (!master) throw new Error("master not found");

        var main = CE.newComp("HAND_REC", 1080, 1920, 25, 6.04);
        main.motionBlur = true;
        CE.addSolid(main, [0, 0, 0], "BG");

        var ORANGE = [1, 0.643, 0.192];
        var rows = [
            [{ x: "indha", a: 0.00 }],
            [{ x: "video", a: 0.68 }],
            [{ x: "namma", a: 1.04, o: true }, { x: "enna ?", a: 1.52, o: true }]
        ];
        var leftX = 265, topY = 1080, rowH = 110, indents = [0, 235, 175], gap = 30, OUT = 5.48;

        for (var r = 0; r < rows.length; r++) {
            var row = rows[r], layers = [], times = [];
            for (var i = 0; i < row.length; i++) {
                var wd = row[i];
                var nl = CE.copyLayerTo(master, main, "w_" + wd.x);
                nl.motionBlur = true;
                CE.retime(nl, wd.a, OUT);
                CE.setText(nl, wd.x, { fontSize: 107, fillColor: wd.o ? ORANGE : [1, 1, 1] });
                if (wd.o) {
                    CE.setBlend(nl, CE.blendModes.normal);
                    CE.setEffectColor(nl, 2, "ADBE Drop Shadow-0001", [ORANGE[0], ORANGE[1], ORANGE[2], 1]);
                }
                layers.push(nl); times.push(wd.a);
            }
            var x = leftX + indents[r % indents.length];
            var rowY = topY + r * rowH;
            for (var k = 0; k < layers.length; k++) {
                var rct = CE.measure(layers[k], times[k] + 0.05);
                var fx = x - rct.left;
                var pos = layers[k].property("ADBE Transform Group").property("ADBE Position");
                CE.clearKeys(pos);
                pos.setValueAtTime(times[k], [fx, rowY + 112, 0]);
                pos.setValueAtTime(times[k] + 0.76, [fx, rowY, 0]);
                CE.setEase(pos, 1, 33, 33);
                CE.setEase(pos, 2, 100, 33);
                var op = layers[k].property("ADBE Transform Group").property("ADBE Opacity");
                CE.clearKeys(op);
                op.setValueAtTime(times[k], 0);
                op.setValueAtTime(times[k] + 0.76, 100);
                CE.setEase(op, 1, 33, 33);
                CE.setEase(op, 2, 100, 33);
                x += rct.width + gap;
            }
            CE.log("row " + r + " ok");
        }
        CE.saveAs(DIR + "/hand_ep.aep");
        CE.log("OK");
    } catch (err) { CE.log("ERROR: " + err.toString()); }
    CE.flush(DIR + "/hand_ep.log");
})();
