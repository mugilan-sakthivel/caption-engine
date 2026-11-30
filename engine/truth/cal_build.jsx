// R3 — build the calibration project: comps with KNOWN inputs whose rendered
// pixels answer the questions the corpus cannot (design §3.3's calibration
// matrix). Reads engine/truth/cal_params.json, builds every comp it describes
// in a NEW project, saves to `saveAs`, reports to `out`.
//
// This script decides NOTHING about what to measure: the rows — selector
// shapes, ease values, windows, seeds, glow radii — are authored on the Node
// side (tools/ae-truth/src/cal.ts) where the table is reviewable, and this
// script only materializes them. Text rows are one text layer each, stacked at
// known y in one comp, so a whole question renders as ONE frame; the reader
// derives each character's selection weight from how far its ink moved.
var P = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth/cal_params.json");
    f.open("r"); var d = eval("(" + f.read() + ")"); f.close(); return d;
})();

function jstr(s) {
    var out = '"';
    for (var i = 0; i < s.length; i++) {
        var c = s.charAt(i), code = s.charCodeAt(i);
        if (c === '"') out += '\\"';
        else if (c === "\\") out += "\\\\";
        else if (c === "\n") out += "\\n";
        else if (c === "\r") out += "\\r";
        else if (c === "\t") out += "\\t";
        else if (code < 0x20 || code > 0x7e) { var h = code.toString(16); while (h.length < 4) h = "0" + h; out += "\\u" + h; }
        else out += c;
    }
    return out + '"';
}

var R = { status: "", comps: [], notes: [] };
function note(m) { R.notes.push("" + m); }

try {
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e1) {}
    app.newProject();

    for (var ci = 0; ci < P.comps.length; ci++) {
        var C = P.comps[ci];
        var comp = app.project.items.addComp(C.name, C.w, C.h, 1, C.durFrames / C.fps, C.fps);
        var made = { name: C.name, rows: [] };

        for (var ri = 0; ri < (C.rows ? C.rows.length : 0); ri++) {
            var row = C.rows[ri];
            var layer = comp.layers.addText(row.text);
            var tprop = layer.property("ADBE Text Properties").property("ADBE Text Document");
            var doc = tprop.value;
            doc.resetCharStyle();
            doc.font = row.font;
            doc.fontSize = row.size;
            doc.tracking = row.tracking;
            doc.applyFill = true;
            doc.fillColor = [1, 1, 1];
            doc.applyStroke = false;
            doc.justification = ParagraphJustification.LEFT_JUSTIFY;
            tprop.setValue(doc);
            layer.property("ADBE Transform Group").property("ADBE Position").setValue([row.x, row.y]);

            if (row.animator) {
                var anim = layer.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator");
                var posProp = anim.property("ADBE Text Animator Properties").addProperty("ADBE Text Position 3D");
                try { posProp.setValue(row.animator.position); }
                catch (ePos) { posProp.setValue([row.animator.position[0], row.animator.position[1], 0]); }
                var sel = anim.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
                var S = row.selector;
                var adv = sel.property("ADBE Text Range Advanced");
                // units FIRST: it decides whether Percent or Index Start/End apply
                adv.property("ADBE Text Range Units").setValue(S.units);
                adv.property("ADBE Text Range Type2").setValue(S.basedOn);
                adv.property("ADBE Text Range Shape").setValue(S.shape);
                adv.property("ADBE Text Levels Max Ease").setValue(S.easeHigh);
                adv.property("ADBE Text Levels Min Ease").setValue(S.easeLow);
                adv.property("ADBE Text Selector Mode").setValue(S.mode);
                adv.property("ADBE Text Selector Max Amount").setValue(S.amount);
                if (S.randomize) adv.property("ADBE Text Randomize Order").setValue(true);
                if (S.seedKeys) {
                    var seedProp = adv.property("ADBE Text Random Seed");
                    for (var sk = 0; sk < S.seedKeys.length; sk++) seedProp.setValueAtTime(S.seedKeys[sk].t, S.seedKeys[sk].v);
                } else if (S.seed !== undefined && S.seed !== 0) {
                    adv.property("ADBE Text Random Seed").setValue(S.seed);
                }
                var pfx = S.units === 2 ? "ADBE Text Index " : "ADBE Text Percent ";
                sel.property(pfx + "Start").setValue(S.start);
                sel.property(pfx + "End").setValue(S.end);
                var offProp = sel.property(pfx + "Offset");
                if (S.offsetKeys) {
                    for (var ok = 0; ok < S.offsetKeys.length; ok++) {
                        offProp.setValueAtTime(S.offsetKeys[ok].t, S.offsetKeys[ok].v);
                    }
                    if (S.offsetHold) {
                        for (var kk = 1; kk <= offProp.numKeys; kk++) {
                            offProp.setInterpolationTypeAtKey(kk, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
                        }
                    }
                } else {
                    offProp.setValue(S.offset);
                }
            }
            // what AE actually holds, not what was asked: the reader trusts this
            var rect = layer.sourceRectAtTime(0, false);
            made.rows.push({ index: layer.index, y: row.y, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } });
        }

        for (var si = 0; si < (C.solids ? C.solids.length : 0); si++) {
            var sol = C.solids[si];
            var slayer = comp.layers.addSolid([1, 1, 1], "dot_r" + sol.radius, sol.size, sol.size, 1);
            slayer.property("ADBE Transform Group").property("ADBE Position").setValue([sol.x, sol.y]);
            var fx = slayer.property("ADBE Effect Parade").addProperty("ADBE Glo2");
            fx.property("ADBE Glo2-0001").setValue(sol.glowBasedOn);
            fx.property("ADBE Glo2-0002").setValue(sol.threshold);
            fx.property("ADBE Glo2-0003").setValue(sol.radius);
            fx.property("ADBE Glo2-0004").setValue(sol.intensity);
            made.rows.push({ index: slayer.index, y: sol.y, radius: sol.radius });
        }

        R.comps.push(made);
    }

    app.project.save(new File(P.saveAs));
    R.status = "CAL BUILD OK";
} catch (e) {
    R.status = "CAL BUILD FAILED: " + e.toString() + (e.line ? " (line " + e.line + ")" : "");
}

var OUT = new File(P.out);
OUT.open("w");
(function () {
    var parts = ["{\"status\":" + jstr(R.status) + ",\"notes\":["];
    for (var i = 0; i < R.notes.length; i++) parts.push((i ? "," : "") + jstr(R.notes[i]));
    parts.push("],\"comps\":[");
    for (var c = 0; c < R.comps.length; c++) {
        var m = R.comps[c];
        if (c) parts.push(",");
        parts.push("{\"name\":" + jstr(m.name) + ",\"rows\":[");
        for (var r = 0; r < m.rows.length; r++) {
            var row = m.rows[r];
            if (r) parts.push(",");
            var body = "{\"index\":" + row.index + ",\"y\":" + row.y;
            if (row.rect) body += ",\"rect\":{\"left\":" + row.rect.left + ",\"top\":" + row.rect.top + ",\"width\":" + row.rect.width + ",\"height\":" + row.rect.height + "}";
            if (row.radius !== undefined) body += ",\"radius\":" + row.radius;
            parts.push(body + "}");
        }
        parts.push("]}");
    }
    parts.push("]}");
    OUT.write(parts.join(""));
})();
OUT.close();
