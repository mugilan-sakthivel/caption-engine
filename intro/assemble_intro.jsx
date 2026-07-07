// Caption engine — assemble word-pop captions for Intro 2026.mp4 from pages.json.
// Harness duties: import video, per-word layers with pop keyframes at exact times,
// row layout with measured widths (auto-shrink on overflow), save render-ready project.

var BASE = "/Users/mugilansakthivel/Developer/learning/caption-engine/intro";
var LOG = new File(BASE + "/out/assemble.log");
var logLines = [];
function log(m) { logLines.push(m); }
function flushLog() { try { LOG.open("w"); LOG.write(logLines.join("\n")); LOG.close(); } catch (e) {} }

try {
    try { app.preferences.savePrefAsLong("Main Pref Section", "Pref_SCRIPTING_FILE_NETWORK_SECURITY", 1); } catch (e1) {}
    try { app.preferences.savePrefAsLong("Main Pref Section v2", "Pref_SCRIPTING_FILE_NETWORK_SECURITY", 1, PREFType.PREF_Type_MACHINE_INDEPENDENT); } catch (e2) {}

    app.newProject();
    var jf = new File(BASE + "/pages.json");
    jf.open("r");
    var data = eval("(" + jf.read() + ")");
    jf.close();
    var V = data.video, S = data.style;
    log("pages: " + data.pages.length);

    // import the video
    var io = new ImportOptions(new File(V.path));
    var footage = app.project.importFile(io);
    log("imported: " + footage.name);

    var main = app.project.items.addComp("MAIN", V.width, V.height, 1, V.duration, V.fps);
    var vidLayer = main.layers.add(footage);
    vidLayer.property("Transform").property("Scale").setValue([100 * V.width / V.srcWidth, 100 * V.width / V.srcWidth]);
    vidLayer.property("Transform").property("Position").setValue([V.width / 2, V.height / 2]);

    function makeWord(text, size, color, at, pageEnd) {
        var tl = main.layers.addText(text);
        tl.name = "w_" + text;
        var st = tl.property("Source Text");
        var td = st.value;
        td.resetCharStyle();
        try { td.font = S.font; } catch (eF) {}
        td.fontSize = size;
        td.applyFill = true;
        td.fillColor = color;
        td.applyStroke = true;
        td.strokeColor = [0, 0, 0];
        td.strokeWidth = Math.max(6, size / 13);
        td.strokeOverFill = false;
        td.justification = ParagraphJustification.CENTER_JUSTIFY;
        st.setValue(td);
        tl.startTime = at;
        tl.outPoint = pageEnd;
        // pop-in keyframes (relative to layer start = word time)
        var sc = tl.property("Transform").property("Scale");
        sc.setValueAtTime(at + 0.00, [0, 0]);
        sc.setValueAtTime(at + 0.12, [128, 128]);
        sc.setValueAtTime(at + 0.19, [100, 100]);
        var nDim = 2;
        try { nDim = sc.value.length; } catch (eD) {}
        var ei = [], eo = [];
        for (var d = 0; d < nDim; d++) { ei.push(new KeyframeEase(0, 66)); eo.push(new KeyframeEase(0, 66)); }
        for (var k = 1; k <= sc.numKeys; k++) { try { sc.setTemporalEaseAtKey(k, ei, eo); } catch (eK) {} }
        var op = tl.property("Transform").property("Opacity");
        op.setValueAtTime(at + 0.00, 0);
        op.setValueAtTime(at + 0.07, 100);
        return tl;
    }

    function setFontSize(tl, size) {
        var st = tl.property("Source Text");
        var td = st.value;
        td.fontSize = size;
        td.strokeWidth = Math.max(6, size / 13);
        st.setValue(td);
    }

    for (var p = 0; p < data.pages.length; p++) {
        var page = data.pages[p];
        var t0 = page.t[0], t1 = page.t[1];

        // split words into rows
        var rows = [];
        for (var w = 0; w < page.words.length; w++) {
            var wd = page.words[w];
            if (!rows[wd.r]) rows[wd.r] = [];
            rows[wd.r].push(wd);
        }

        // row heights -> vertical block layout
        var heights = [], totalH = 0;
        for (var r = 0; r < rows.length; r++) {
            var big = false;
            for (var i = 0; i < rows[r].length; i++) if (rows[r][i].b) big = true;
            heights[r] = big ? S.rowHBig : S.rowHNormal;
            totalH += heights[r];
        }
        var yCursor = S.blockCenterY - totalH / 2;

        for (var r2 = 0; r2 < rows.length; r2++) {
            var row = rows[r2];
            var rowCenterY = yCursor + heights[r2] / 2;
            yCursor += heights[r2];

            // create layers
            var layers = [], sizes = [];
            for (var i2 = 0; i2 < row.length; i2++) {
                var wd2 = row[i2];
                var size = wd2.b ? S.sizeBig : S.sizeNormal;
                var color = wd2.y ? S.yellow : S.white;
                layers.push(makeWord(wd2.x, size, color, wd2.a, t1));
                sizes.push(size);
            }
            // measure & fit (auto-shrink on overflow) — up to 3 passes
            var widths = [], total = 0;
            for (var pass = 0; pass < 3; pass++) {
                widths = []; total = 0;
                for (var i3 = 0; i3 < layers.length; i3++) {
                    var rect = layers[i3].sourceRectAtTime(row[i3].a + 0.5, false);
                    widths.push(rect.width);
                    total += rect.width;
                }
                total += S.gap * (layers.length - 1);
                if (total <= S.maxRowWidth) break;
                var f = S.maxRowWidth / total;
                for (var i4 = 0; i4 < layers.length; i4++) {
                    sizes[i4] = Math.floor(sizes[i4] * f);
                    setFontSize(layers[i4], sizes[i4]);
                }
                log("page " + (p + 1) + " row " + r2 + " overflow " + Math.round(total) + "px -> shrink x" + f.toFixed(2));
            }
            // position words: centered row
            var x = V.width / 2 - total / 2;
            for (var i5 = 0; i5 < layers.length; i5++) {
                var maxSize = 0;
                for (var m = 0; m < sizes.length; m++) if (sizes[m] > maxSize) maxSize = sizes[m];
                var yBase = rowCenterY + maxSize * 0.35;
                layers[i5].property("Transform").property("Position").setValue([x + widths[i5] / 2, yBase]);
                x += widths[i5] + S.gap;
            }
        }
        log("page " + (p + 1) + " done (" + page.words.length + " words @ " + t0 + "-" + t1 + "s)");
    }

    var pf = new File(BASE + "/out/intro_captions.aep");
    app.project.save(pf);
    log("saved: " + pf.fsName);
    log("OK");
} catch (err) {
    log("ERROR: " + err.toString() + " (line " + (err.line || "?") + ")");
}
flushLog();
