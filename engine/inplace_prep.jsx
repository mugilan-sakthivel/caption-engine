#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
(function () {
    var P = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/inplace_params.json");
    var L = [];
    function log(m) { L.push(m); }
    function findAllNamedComps(allItems, name) {
        var out = [];
        function scan(items) {
            for (var i = 1; i <= items.length; i++) {
                var it = items[i];
                if (it instanceof CompItem && it.name === name) out.push(it);
                if (it instanceof FolderItem) scan(it.items);
            }
        }
        scan(allItems);
        return out;
    }
    function hasTextLayers(comp) {
        for (var l = 1; l <= Math.min(comp.numLayers, 5); l++) {
            try { if (comp.layer(l).property("ADBE Text Properties") !== null) return true; } catch (e2) {}
        }
        return false;
    }
    try {
        if (!CE.findComp(P.targetComp)) throw new Error("comp '" + P.targetComp + "' is not open");
        log("target " + P.targetComp + " OK");
        log("importing template...");
        app.beginSuppressDialogs();
        try { app.project.importFile(new ImportOptions(new File(P.templateAep))); } catch (ei) { log("import: " + ei.toString()); }
        app.endSuppressDialogs(false);
        var candidates = findAllNamedComps(app.project.items, P.srcComp);
        log(candidates.length + " comp(s) named " + P.srcComp);
        var src = null;
        for (var c = 0; c < candidates.length; c++) {
            var cc = candidates[c];
            if (hasTextLayers(cc)) { src = cc; log("found text comp: " + cc.numLayers + " layers"); break; }
            log("  skip " + cc.numLayers + " layers (no text)");
        }
        if (!src) throw new Error("no text comp named " + P.srcComp);
        var newName = "CE_TEMPLATE_" + P.srcComp;
        var old = CE.findComp(newName);
        if (old && old !== src) old.remove();
        src.name = newName;
        log("renamed -> " + src.name);
        var stale = CE.findComp(P.capsComp);
        if (stale) stale.remove();
        CE.newComp(P.capsComp, P.w, P.h, P.fps, P.dur).motionBlur = true;
        log("created " + P.capsComp);
        log("OK");
    } catch (e) { log("ERROR: " + e.toString()); }
    var f = new File(P.prepLog); f.open("w"); f.write(L.join("\n")); f.close();
})();
