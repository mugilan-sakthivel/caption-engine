// rawcut_scan.jsx — dump the active comp's AV layers AND all footage items in the
// project (file, duration, av flags) so the raw-cut harness can work from source
// files directly. Writes engine/rawcut_scan.json; log engine/rawcut_scan.log.
#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
(function () {
    function jstr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
    try {
        var wanted = "";
        try { wanted = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/rawcut_scan_params.json").compName || ""; } catch (ePr) {}
        var comp = null;
        if (wanted) comp = CE.findComp(wanted);
        if (!comp && app.project.activeItem && app.project.activeItem instanceof CompItem) comp = app.project.activeItem;
        if (!comp) {
            for (var i = 1; i <= app.project.numItems; i++)
                if (app.project.item(i) instanceof CompItem) { comp = app.project.item(i); break; }
        }
        if (!comp) throw new Error("no comp found");
        var layers = [];
        for (var L = 1; L <= comp.numLayers; L++) {
            var ly = comp.layer(L);
            var src = "";
            try { if (ly.source && ly.source.mainSource && ly.source.mainSource.file) src = ly.source.mainSource.file.fsName; } catch (e1) {}
            layers.push('{"i":' + L + ',"name":' + jstr(ly.name) + ',"file":' + jstr(src) +
                ',"in":' + ly.inPoint + ',"out":' + ly.outPoint + ',"start":' + ly.startTime +
                ',"enabled":' + (ly.enabled ? "true" : "false") + '}');
        }
        var foot = [];
        for (var F = 1; F <= app.project.numItems; F++) {
            var it = app.project.item(F);
            if (!(it instanceof FootageItem)) continue;
            if (!it.mainSource || !it.mainSource.file) continue;
            foot.push('{"name":' + jstr(it.name) + ',"file":' + jstr(it.mainSource.file.fsName) +
                ',"dur":' + it.duration + ',"video":' + (it.hasVideo ? "true" : "false") +
                ',"audio":' + (it.hasAudio ? "true" : "false") + '}');
        }
        var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/rawcut_scan.json");
        f.encoding = "UTF-8"; f.open("w");
        f.write('{"comp":' + jstr(comp.name) + ',"w":' + comp.width + ',"h":' + comp.height +
            ',"fps":' + comp.frameRate + ',"dur":' + comp.duration +
            ',"layers":[' + layers.join(",") + '],"footage":[' + foot.join(",") + ']}');
        f.close();
        CE.log("OK");
    } catch (err) { CE.log("ERROR: " + err.toString()); }
    CE.flush("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/rawcut_scan.log");
})();
