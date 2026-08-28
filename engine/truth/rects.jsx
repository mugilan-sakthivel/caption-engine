// R3 — AE's own sourceRectAtTime for held-out text, read with the text
// ANIMATORS DISABLED, and without rendering anything.
//
// WHY THIS EXISTS. The block-rect comparison holds our static layout block
// against the rect AE measured for the same string. `capref.jsx` sampled that
// rect at `inPoint + one frame`, which is inside the layer's life but is also
// the worst instant a layer with an entrance animator has: one frame in, the
// animator is at full displacement and `sourceRectAtTime` encloses the
// scattered glyphs. akarshana L27 came back 644 px tall for one line of 100 px
// text on every one of its four held-out sets, and swiggy's L16/L42 the same
// way — 13 of 404 frozen rects describing something our animator-free block
// was never going to match. Comparing them is a category error, not a budget.
//
// The fix is not a better sampling TIME. A layer whose animator never settles
// inside its life has no such time, and searching for one is a heuristic. With
// every text animator DISABLED the rect is the layer's typography and nothing
// else, which is exactly the thing the block-rect claim is about, and it no
// longer matters much when it is read.
//
// Reads engine/truth/rects_params.json, writes to `out`. The project is opened
// and CLOSED WITHOUT SAVING — this pass exists to read, and the .aep it reads
// is the owner's original template.
var P = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth/rects_params.json");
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
function num(v) { return (v === null || v === undefined || isNaN(v)) ? "null" : String(v); }

var R = { status: "", rects: [], notes: [], disabledAnimators: 0 };
function note(m) { R.notes.push("" + m); }

try {
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e1) {}
    app.open(new File(P.aep));

    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && it.name === P.comp) { comp = it; break; }
    }
    if (comp === null) throw new Error('comp "' + P.comp + '" not found in ' + P.aep);

    // the held-out words, applied exactly as the render applied them
    for (var ti = 0; ti < (P.setText || []).length; ti++) {
        var spec = P.setText[ti];
        var tl = comp.layer(spec.index);
        if (!(tl instanceof TextLayer)) { note("setText: L" + spec.index + " is not a text layer — skipped"); continue; }
        var sp = tl.property("ADBE Text Properties").property("ADBE Text Document");
        var spExpr = "";
        try { if (sp.expressionEnabled && sp.expression) spExpr = sp.expression; } catch (eX) {}
        if (spExpr !== "") { note("setText: L" + spec.index + " is expression-driven — skipped"); continue; }
        if (sp.numKeys > 0) {
            for (var kk = 1; kk <= sp.numKeys; kk++) {
                var kd = sp.keyValue(kk);
                if (spec.text !== undefined && spec.text !== null) kd.text = spec.text;
                if (spec.font) kd.font = spec.font;
                sp.setValueAtKey(kk, kd);
            }
        } else {
            var vd = sp.value;
            if (spec.text !== undefined && spec.text !== null) vd.text = spec.text;
            if (spec.font) vd.font = spec.font;
            sp.setValue(vd);
        }
    }

    // EVERY text animator off, on every text layer. Nothing is restored: this
    // project is closed without saving and never rendered from.
    for (var li = 1; li <= comp.numLayers; li++) {
        var L = comp.layer(li);
        if (!(L instanceof TextLayer)) continue;
        var anims = L.property("ADBE Text Properties").property("ADBE Text Animators");
        for (var ai = anims.numProperties; ai >= 1; ai--) {
            try { anims.property(ai).enabled = false; R.disabledAnimators++; }
            catch (eA) { note("L" + li + ": animator " + ai + " would not disable — " + eA.toString()); }
        }
    }

    for (var ri = 1; ri <= comp.numLayers; ri++) {
        var rl = comp.layer(ri);
        if (!(rl instanceof TextLayer)) continue;
        try {
            var rt = Math.min(Math.max(rl.inPoint + comp.frameDuration, 0), Math.max(0, comp.duration - comp.frameDuration));
            var rr = rl.sourceRectAtTime(rt, false);
            var rsp = rl.property("ADBE Text Properties").property("ADBE Text Document");
            var rdoc = rsp.valueAtTime(rt, false);
            R.rects.push({
                index: ri, name: rl.name, t: rt,
                left: rr.left, top: rr.top, width: rr.width, height: rr.height,
                text: rdoc.text, font: rdoc.font, fontSize: rdoc.fontSize,
                horizontalScale: rdoc.horizontalScale, verticalScale: rdoc.verticalScale,
                tracking: rdoc.tracking, sourceTextKeys: rsp.numKeys
            });
        } catch (eR) { note("sourceRectAtTime failed on L" + ri + " (" + rl.name + "): " + eR.toString()); }
    }

    R.status = "RECTS OK";
} catch (e) {
    R.status = "RECTS FAILED: " + e.toString() + (e.line ? " (line " + e.line + ")" : "");
}
try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e2) {}

var OUT = new File(P.out);
OUT.open("w");
(function () {
    var parts = ['{"status":' + jstr(R.status) + ',"disabledAnimators":' + R.disabledAnimators + ',"notes":['];
    for (var i = 0; i < R.notes.length; i++) parts.push((i ? "," : "") + jstr(R.notes[i]));
    parts.push('],"textRects":[');
    for (var r = 0; r < R.rects.length; r++) {
        var x = R.rects[r];
        parts.push((r ? "," : "") +
            '{"index":' + x.index + ',"name":' + jstr(x.name) + ',"t":' + num(x.t) +
            ',"left":' + num(x.left) + ',"top":' + num(x.top) +
            ',"width":' + num(x.width) + ',"height":' + num(x.height) +
            ',"text":' + jstr(x.text) + ',"font":' + jstr(x.font) +
            ',"fontSize":' + num(x.fontSize) +
            ',"horizontalScale":' + num(x.horizontalScale) + ',"verticalScale":' + num(x.verticalScale) +
            ',"tracking":' + num(x.tracking) + ',"sourceTextKeys":' + x.sourceTextKeys + '}');
    }
    parts.push("]}");
    OUT.write(parts.join(""));
})();
OUT.close();
