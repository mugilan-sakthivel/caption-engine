// Ephaphra style v2 — follows THIS template's own grammar (from anim forensics):
// left-anchored lockup at x=265, top line y=1080, staggered line indents, uniform
// 107px, orange accents at NORMAL blend, rise 112px/0.76s with influence-100 arrive
// ease, motion blur ON. Master layer copied for shadows/font/blend.
// Assumes ephaphra project is ALREADY OPEN in AE.

var BASE = "/Users/mugilansakthivel/Developer/learning/caption-engine/ephaphra";
var LOG = new File(BASE + "/out/assemble.log");
var L = [];
function log(m) { L.push(m); }
function flush() { try { LOG.open("w"); LOG.write(L.join("\n")); LOG.close(); } catch (e) {} }

try {
    var jf = new File(BASE + "/pages.json");
    jf.open("r");
    var data = eval("(" + jf.read() + ")");
    jf.close();
    var V = data.video, S = data.style;

    var srcComp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && it.name === data.srcComp) { srcComp = it; break; }
    }
    if (!srcComp) throw new Error("source comp not found");
    var master = null;
    for (var j = 1; j <= srcComp.numLayers; j++) {
        if (srcComp.layer(j).name === data.masterLayer) { master = srcComp.layer(j); break; }
    }
    if (!master) throw new Error("master word layer not found");

    // reuse footage if already imported, else import
    var footage = null;
    for (var f = 1; f <= app.project.numItems; f++) {
        var fi = app.project.item(f);
        if (fi instanceof FootageItem && fi.mainSource && fi.mainSource.file && fi.mainSource.file.fsName === V.path) { footage = fi; break; }
    }
    if (!footage) footage = app.project.importFile(new ImportOptions(new File(V.path)));

    // remove previous attempt comp if present
    for (var d = app.project.numItems; d >= 1; d--) {
        var di = app.project.item(d);
        if (di instanceof CompItem && di.name === "MAIN_INTRO") di.remove();
    }

    var main = app.project.items.addComp("MAIN_INTRO", V.width, V.height, 1, V.duration, V.fps);
    main.motionBlur = true;
    var vid = main.layers.add(footage);
    var sc = 100 * V.width / V.srcWidth;
    vid.property("ADBE Transform Group").property("ADBE Scale").setValue([sc, sc]);
    vid.property("ADBE Transform Group").property("ADBE Position").setValue([V.width / 2, V.height / 2]);

    function findCopy(comp, srcName) {
        for (var q = 1; q <= comp.numLayers; q++) if (comp.layer(q).name === srcName) return comp.layer(q);
        return null;
    }
    function clearKeys(prop) { while (prop.numKeys > 0) prop.removeKey(1); }

    function makeWord(wd, tOut) {
        master.copyToComp(main);
        var nl = findCopy(main, data.masterLayer);
        if (!nl) throw new Error("word copy failed: " + wd.x);
        nl.name = "w_" + wd.x;
        nl.motionBlur = true;
        nl.startTime = nl.startTime + (wd.a - nl.inPoint);
        nl.inPoint = wd.a;
        nl.outPoint = tOut;
        var st = nl.property("ADBE Text Properties").property("ADBE Text Document");
        var td = st.value;
        td.text = wd.x;
        td.fontSize = S.size;
        td.fillColor = wd.o ? S.orange : S.white;
        st.setValue(td);
        if (wd.o) {
            nl.blendingMode = BlendingMode.NORMAL; // orange accents render normal (his pattern)
            try {
                nl.property("ADBE Effect Parade").property(2)
                    .property("ADBE Drop Shadow-0001").setValue([S.orange[0], S.orange[1], S.orange[2], 1]);
            } catch (eG) { log("  WARN glow color: " + eG.toString()); }
        }
        return nl;
    }

    for (var p = 0; p < data.pages.length; p++) {
        var page = data.pages[p];
        var t1 = page.t[1];

        var rows = [];
        for (var w = 0; w < page.words.length; w++) {
            var wd = page.words[w];
            if (!rows[wd.r]) rows[wd.r] = [];
            rows[wd.r].push(wd);
        }

        for (var r2 = 0; r2 < rows.length; r2++) {
            var row = rows[r2];
            var rowY = S.topY + r2 * S.rowH;
            var indent = S.indents[r2 % S.indents.length];

            var layers = [], widths = [], total = 0;
            for (var i2 = 0; i2 < row.length; i2++) layers.push(makeWord(row[i2], t1));

            // measure; shrink whole row if it runs past maxRight
            var size = S.size;
            for (var pass = 0; pass < 3; pass++) {
                widths = []; total = 0;
                for (var i3 = 0; i3 < layers.length; i3++) {
                    var rect = layers[i3].sourceRectAtTime(row[i3].a + 0.05, false);
                    widths.push(rect.width);
                    total += rect.width;
                }
                total += S.gap * (layers.length - 1);
                if (S.leftX + indent + total <= S.maxRight) break;
                size = Math.floor(size * (S.maxRight - S.leftX - indent) / total);
                for (var i4 = 0; i4 < layers.length; i4++) {
                    var stf = layers[i4].property("ADBE Text Properties").property("ADBE Text Document");
                    var tdf = stf.value;
                    tdf.fontSize = size;
                    stf.setValue(tdf);
                }
                log("page " + (p + 1) + " row " + r2 + " shrink to " + size);
            }

            // place words: left-flow from leftX+indent; rise-up entrance with his exact ease
            var x = S.leftX + indent;
            for (var i5 = 0; i5 < layers.length; i5++) {
                var ly = layers[i5];
                var wd2 = row[i5];
                var rct = ly.sourceRectAtTime(wd2.a + 0.05, false);
                var fx2 = x - rct.left;
                var pos = ly.property("ADBE Transform Group").property("ADBE Position");
                clearKeys(pos);
                pos.setValueAtTime(wd2.a, [fx2, rowY + S.risePx, 0]);
                pos.setValueAtTime(wd2.a + S.riseDur, [fx2, rowY, 0]);
                try {
                    // spatial props take ONE KeyframeEase regardless of dimensions
                    pos.setTemporalEaseAtKey(1, [new KeyframeEase(0, 33)], [new KeyframeEase(0, 33)]);
                    pos.setTemporalEaseAtKey(2, [new KeyframeEase(0, 100)], [new KeyframeEase(0, 33)]);
                } catch (eE) { log("  WARN ease: " + eE.toString()); }
                var op = ly.property("ADBE Transform Group").property("ADBE Opacity");
                clearKeys(op);
                op.setValueAtTime(wd2.a, 0);
                op.setValueAtTime(wd2.a + S.riseDur, 100);
                try {
                    op.setTemporalEaseAtKey(1, [new KeyframeEase(0, 33)], [new KeyframeEase(0, 33)]);
                    op.setTemporalEaseAtKey(2, [new KeyframeEase(0, 100)], [new KeyframeEase(0, 33)]);
                } catch (eO) {}
                x += widths[i5] + S.gap;
            }
        }
        log("page " + (p + 1) + " done (" + page.words.length + " words)");
    }

    var pf = new File(BASE + "/out/intro_ephaphra.aep");
    app.project.save(pf);
    log("saved: " + pf.fsName);
    log("OK");
} catch (err) {
    log("ERROR: " + err.toString() + " (line " + (err.line || "?") + ")");
}
flush();
