// Self-test prep: build the ground-truth comp. Reads engine/prep_params.json:
//   { aep, comp, gtComp, saveAs }
// Opens the AEP, duplicates the caption comp, strips all NON-TEXT layers (icons,
// footage, precomps) so ground truth = captions only, adds a black bg, saves.
var PARAMS = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/prep_params.json");
    f.open("r"); var d = eval("(" + f.read() + ")"); f.close(); return d;
})();
var L = [];
try {
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
    app.beginSuppressDialogs();
    try { app.open(new File(PARAMS.aep)); } catch (eO) {}
    app.endSuppressDialogs(false);
    function findComp(items, name) {
        for (var i = 1; i <= items.length; i++) {
            var it = items[i];
            if (it instanceof CompItem && it.name === name) return it;
            if (it instanceof FolderItem) {
                var found = findComp(it.items, name);
                if (found) return found;
            }
        }
        return null;
    }
    var src = findComp(app.project.items, PARAMS.comp);
    if (!src) throw new Error("comp not found: " + PARAMS.comp);
    // remove stale GT from earlier runs
    for (var d2 = app.project.numItems; d2 >= 1; d2--) {
        var od = app.project.item(d2);
        if (od instanceof CompItem && od.name === PARAMS.gtComp) od.remove();
    }
    var gt = src.duplicate();
    gt.name = PARAMS.gtComp;
    for (var j = gt.numLayers; j >= 1; j--) {
        if (!(gt.layer(j) instanceof TextLayer)) gt.layer(j).remove();
    }
    var bg = gt.layers.addSolid([0, 0, 0], "CE_BG", gt.width, gt.height, 1, gt.duration);
    bg.moveToEnd();
    app.project.save(new File(PARAMS.saveAs));
    L.push("layers=" + (gt.numLayers - 1));
    L.push("OK");
} catch (e) { L.push("ERROR: " + e.toString()); }
var OUT = new File(PARAMS.saveAs.replace(/\.aep$/, "_prep.log"));
OUT.open("w"); OUT.write(L.join("\n")); OUT.close();
