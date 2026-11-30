// R3 — the three-scale advance experiment (R4 §6.5).
//
// attention's residual after the three layout laws is an advance term seen at
// exactly one glyph scale (0.85), so any f(scale) landing on 0.794 fits it —
// which is why R4 refused to implement one. The experiment that separates a
// per-gap CONSTANT from an advance SCALE: the same strings measured by
// sourceRectAtTime at several horizontal scales, in the same project whose
// font environment produced the reference.
//
// Fresh text layers in the template's own comp — no template layer is touched,
// and the project is closed without saving. The strings alternate two glyphs
// so the difference between the long and short string is exactly eight
// inter-glyph gaps (5 AV + 5 VA minus 1 AV + 1 VA), with both ends on 'A':
// the ink edges cancel and ΔW/8 is the mean advance per gap, per scale.
var P = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth/cal_advance_params.json");
    f.open("r"); var d = eval("(" + f.read() + ")"); f.close(); return d;
})();

function jstr(s) {
    var out = '"';
    for (var i = 0; i < s.length; i++) {
        var c = s.charAt(i), code = s.charCodeAt(i);
        if (c === '"') out += '\\"';
        else if (c === "\\") out += "\\\\";
        else if (c === "\n") out += "\\n";
        else if (code < 0x20 || code > 0x7e) { var h = code.toString(16); while (h.length < 4) h = "0" + h; out += "\\u" + h; }
        else out += c;
    }
    return out + '"';
}

var R = { status: "", rows: [], notes: [] };

try {
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e1) {}
    app.beginSuppressDialogs();
    app.open(new File(P.aep));
    app.endSuppressDialogs(false);

    var comp = null;
    for (var i = 1; i <= app.project.items.length; i++) {
        var it = app.project.items[i];
        if (it instanceof CompItem && it.name === P.comp) { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found: " + P.comp);

    for (var fi = 0; fi < P.faces.length; fi++) {
        var face = P.faces[fi];
        var layer = comp.layers.addText("X");
        var tprop = layer.property("ADBE Text Properties").property("ADBE Text Document");
        for (var si = 0; si < P.strings.length; si++) {
            for (var ci = 0; ci < P.scales.length; ci++) {
                var doc = tprop.value;
                doc.resetCharStyle();
                doc.font = face.font;
                doc.fontSize = face.size;
                doc.tracking = 0;
                doc.text = P.strings[si];
                var scaleApplied = null, scaleError = null;
                try { doc.horizontalScale = P.scales[ci]; scaleApplied = P.scales[ci]; }
                catch (eS) { scaleError = "" + eS; }
                tprop.setValue(doc);
                var back = tprop.value;
                var rect = layer.sourceRectAtTime(comp.time, false);
                R.rows.push({
                    font: face.font, size: face.size, text: P.strings[si],
                    scaleAsked: P.scales[ci], scaleApplied: scaleApplied === null ? -1 : back.horizontalScale,
                    scaleError: scaleError, fontResolved: back.font,
                    w: rect.width, h: rect.height, left: rect.left, top: rect.top
                });
            }
        }
        layer.remove();
    }
    R.status = "CAL ADVANCE OK";
} catch (e) {
    R.status = "CAL ADVANCE FAILED: " + e.toString() + (e.line ? " (line " + e.line + ")" : "");
}
try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e2) {}

var OUT = new File(P.out);
OUT.open("w");
(function () {
    var parts = ["{\"status\":" + jstr(R.status) + ",\"rows\":["];
    for (var r = 0; r < R.rows.length; r++) {
        var row = R.rows[r];
        if (r) parts.push(",");
        parts.push("{\"font\":" + jstr(row.font) + ",\"size\":" + row.size + ",\"text\":" + jstr(row.text) +
            ",\"scaleAsked\":" + row.scaleAsked + ",\"scaleApplied\":" + row.scaleApplied +
            ",\"scaleError\":" + (row.scaleError ? jstr(row.scaleError) : "null") +
            ",\"fontResolved\":" + jstr("" + row.fontResolved) +
            ",\"w\":" + row.w + ",\"h\":" + row.h + ",\"left\":" + row.left + ",\"top\":" + row.top + "}");
    }
    parts.push("]}");
    OUT.write(parts.join(""));
})();
OUT.close();
