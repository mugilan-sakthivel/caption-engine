// R1 — caption-only reference preparation (design §10.0).
//
// Reads engine/truth/capref_params.json:
//   { "aep", "comp", "enable":[layer indices], "disable":[layer indices],
//     "saveAs": "/path/prep.aep", "out": "/path/capref.json" }
//
// This script makes NO decision about which layers are caption layers. The
// keep/disable lists are computed on the Node side from the extended scan and
// passed in verbatim, so the environment manifest can state exactly what was
// enabled and why — and so the rule is reviewable in TypeScript rather than
// buried in ExtendScript. It reports back the resulting state of every layer,
// which is what the manifest records; a render is never described by the list
// we intended to apply, only by the state AE actually ended up in.
//
// R1b adds an OPTIONAL `setText` list — [{index, text, font?}] — which replaces
// the source text of named layers before the copy is saved. That is how a
// HELD-OUT reference is made: the template's own layers, animators, effects,
// placement and timing, carrying words the laws were never fitted to. Absent
// the field, this script behaves exactly as it did for R1.
//
// It also reports each text layer's `sourceRectAtTime`, because that rect is
// what AE computed from the font's real metrics for whatever text it ended up
// with — the one number in a held-out render that is an AE OUTPUT rather than
// an input, and therefore the one a later row can be gated on.
//
// The original project is NEVER written to: everything is saved to `saveAs`.

var P = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth/capref_params.json");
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

var R = { status: "", layers: [], notes: [] };
function note(m) { R.notes.push("" + m); }

try {
    try { if (app.project.file && app.project.dirty) app.project.save(); } catch (e0) {}
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e1) {}
    app.beginSuppressDialogs();
    app.open(new File(P.aep));
    app.endSuppressDialogs(false);

    function findComp(items, name) {
        for (var i = 1; i <= items.length; i++) {
            var it = items[i];
            if (it instanceof CompItem && it.name === name) return it;
            if (it instanceof FolderItem) { var f = findComp(it.items, name); if (f) return f; }
        }
        return null;
    }
    var comp = findComp(app.project.items, P.comp);
    if (!comp) throw new Error("comp not found: " + P.comp);

    // A missing linked asset must be a hard error, never a placeholder render
    // (design §10.0): AE draws colour bars for missing footage and reports a
    // successful render. But the test is whether a missing asset can reach THIS
    // pass's pixels — a caption-only render disables the user's video, so a
    // missing video is irrelevant to it. The project-wide list is kept for the
    // manifest; only assets used by a layer still ENABLED in the comp block.
    R.missingInProject = [];
    function scanMissing(items) {
        for (var i = 1; i <= items.length; i++) {
            var it = items[i];
            if (it instanceof FolderItem) { scanMissing(it.items); continue; }
            if (it instanceof FootageItem) {
                try { if (it.footageMissing) R.missingInProject.push(it.name); } catch (eM) {}
            }
        }
    }
    scanMissing(app.project.items);

    var enableSet = {}, disableSet = {};
    for (var a = 0; a < (P.enable || []).length; a++) enableSet[P.enable[a]] = 1;
    for (var b = 0; b < (P.disable || []).length; b++) disableSet[P.disable[b]] = 1;

    for (var j = 1; j <= comp.numLayers; j++) {
        var ly = comp.layer(j);
        var was = null;
        try { was = ly.enabled; } catch (eE) {}
        var want = was;
        if (enableSet[j]) want = true;
        if (disableSet[j]) want = false;
        var applied = was;
        if (want !== was) {
            try { ly.enabled = want; applied = ly.enabled; }
            catch (eS) { note("layer " + j + " (" + ly.name + "): enabled could not be set — " + eS.toString()); }
        }
        R.layers.push({ index: j, name: ly.name, was: was, want: want, now: applied });
    }
    // Held-out text. Applied AFTER the enable/disable plan so a layer this pass
    // disabled is never retyped, and BEFORE the save so the copy is what gets
    // rendered. Setting `.text` on the TextDocument keeps the layer's font,
    // size, tracking, justification and box — everything except the words.
    R.textApplied = [];
    R.textSkipped = [];
    // declared once, not per iteration: ExtendScript is ES3 and hoists a
    // function declaration out of the loop body regardless
    function retype(doc, spec) {
        // `text` is optional: a font-only entry re-faces a layer without
        // touching its words, which is how viral_bj's SF UI layers are moved
        // onto a CHOSEN substitute. AE substituted an unknown face for them on
        // the original machine too, so the reference records an accident; a
        // named, shipped, measured substitute is strictly more honest than an
        // accident, and it is labelled in the manifest either way.
        if (spec.text !== undefined && spec.text !== null) doc.text = spec.text;
        if (spec.font) doc.font = spec.font;
        return doc;
    }
    for (var ti = 0; ti < (P.setText || []).length; ti++) {
        var spec = P.setText[ti];
        var tl = comp.layer(spec.index);
        if (!(tl instanceof TextLayer)) { note("setText: L" + spec.index + " (" + tl.name + ") is not a text layer — skipped"); continue; }
        if ((spec.text === undefined || spec.text === null) && !spec.font) { note("setText: L" + spec.index + " asks for neither text nor font — skipped"); continue; }
        var sp = tl.property("ADBE Text Properties").property("ADBE Text Document");
        // A source text driven by an EXPRESSION cannot be retyped, and must not
        // be. attention L39 is named "30" and reads "0": a Slider Control drives
        // its number through an expression, so setValue stores a string AE never
        // renders and the layer keeps counting. It is a data readout, not a word
        // caption, and a held-out set has nothing to say about it. Skipped and
        // named, so the fixture states which layers were NOT held out.
        var spExpr = "";
        try { if (sp.expressionEnabled && sp.expression) spExpr = sp.expression; } catch (eX) {}
        if (spExpr !== "") {
            R.textSkipped.push({ index: spec.index, name: tl.name, why: "source text is expression-driven", expression: spExpr });
            continue;
        }
        try {
            if (sp.numKeys > 0) {
                // an ANIMATED source text: every key has to carry the new words,
                // or the layer reverts to the fitted transcript mid-render
                for (var kk = 1; kk <= sp.numKeys; kk++) sp.setValueAtKey(kk, retype(sp.keyValue(kk), spec));
            } else {
                sp.setValue(retype(sp.value, spec));
            }
            R.textApplied.push({ index: spec.index, name: tl.name, text: (spec.text === undefined || spec.text === null) ? "" : spec.text, font: spec.font || "", keys: sp.numKeys });
        } catch (eT) {
            throw new Error("setText failed on L" + spec.index + " (" + tl.name + "): " + eT.toString());
        }
    }

    // What AE measured for the text each layer ended up with. Sampled just
    // inside the layer's life: sourceRectAtTime outside it is not meaningful.
    //
    // The rect and the TextDocument are read at the SAME TIME, with
    // valueAtTime(rt) rather than .value. `.value` is the document at the
    // COMP's current time, which on a layer with source-text keyframes is a
    // different string from the one the rect was measured for. R4 measured the
    // damage on the old dump: 23 of attention's 24 layers describe a rect for
    // one string and print another (L22 prints text="the" beside a run reading
    // "Trying to understand"), and swiggy L12 carries the same defect
    // invisibly — its rect says 674px for a 14-character string because the
    // rect belongs to different text. Nothing on such a layer can be compared,
    // and the disagreement is only visible when the two happen to differ.
    //
    // fontSize is dumped UNROUNDED and horizontalScale/verticalScale/tracking
    // with it: R4 found viral_new's 32 layers uniformly 1.3% narrow with a
    // spread of 0.4%, which is a scale rather than noise, and the old dump
    // rounded the size and never printed the scales at all — so the dump
    // could not distinguish the two candidates.
    //
    // AND THE ANIMATORS ARE OFF WHILE IT IS READ. `inPoint + one frame` is
    // inside the layer's life and is also the worst instant a layer with an
    // entrance animator has: one frame in, the animator is at full
    // displacement and sourceRectAtTime encloses the scattered glyphs.
    // akarshana L27 was frozen at 644 px tall for one line of 100 px type on
    // all four of its held-out sets, and swiggy's L16/L39/L42 the same way --
    // 13 of 404 rects describing something the static block they are compared
    // against was never going to match. The comparison is about typography, so
    // the animators must contribute nothing to it. Disabled here and RESTORED
    // in the finally, because this project is about to be saved and rendered.
    R.textRects = [];
    var disabledAnims = [];
    try {
    for (var di = 1; di <= comp.numLayers; di++) {
        var dl = comp.layer(di);
        if (!(dl instanceof TextLayer)) continue;
        var das = dl.property("ADBE Text Properties").property("ADBE Text Animators");
        for (var dai = 1; dai <= das.numProperties; dai++) {
            var dap = das.property(dai);
            if (dap.enabled) { dap.enabled = false; disabledAnims.push(dap); }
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
            R.textRects.push({ index: ri, name: rl.name, t: rt, left: rr.left, top: rr.top, width: rr.width, height: rr.height,
                               text: rdoc.text, font: rdoc.font, fontSize: rdoc.fontSize,
                               horizontalScale: rdoc.horizontalScale, verticalScale: rdoc.verticalScale,
                               tracking: rdoc.tracking, sourceTextKeys: rsp.numKeys });
        } catch (eR) { note("sourceRectAtTime failed on L" + ri + " (" + rl.name + "): " + eR.toString()); }
    }
    } finally {
        for (var ui = 0; ui < disabledAnims.length; ui++) {
            try { disabledAnims[ui].enabled = true; }
            catch (eU) { throw new Error("capref: a text animator could not be re-enabled after the rect pass; this project must NOT be rendered — " + eU.toString()); }
        }
    }

    // missing assets that a layer LEFT ENABLED in this pass actually uses
    R.missingFootage = [];
    for (var mi = 1; mi <= comp.numLayers; mi++) {
        var ml = comp.layer(mi);
        var on = false; try { on = ml.enabled; } catch (eO2) {}
        if (!on) continue;
        try {
            if (ml.source && (ml.source instanceof FootageItem) && ml.source.footageMissing) {
                R.missingFootage.push("L" + mi + " \"" + ml.name + "\" -> " + ml.source.name);
            }
        } catch (eMM) {}
    }

    // the comp is rendered under its own name from the saved copy
    R.comp = { name: comp.name, w: comp.width, h: comp.height, fps: comp.frameRate, durationSec: comp.duration,
               numFrames: Math.round(comp.duration * comp.frameRate) };
    app.project.save(new File(P.saveAs));
    R.savedAs = P.saveAs;
    R.status = "CAPREF OK";
} catch (err) {
    R.status = "CAPREF ERROR: " + err.toString();
}

var OUT = new File(P.out);
OUT.encoding = "UTF-8"; OUT.open("w");
OUT.write('{"status":' + jstr(R.status) + ',"savedAs":' + jstr(R.savedAs || "") + ',');
OUT.write('"missingFootage":[');
for (var m = 0; m < (R.missingFootage || []).length; m++) { if (m) OUT.write(","); OUT.write(jstr(R.missingFootage[m])); }
OUT.write('],"missingInProject":[');
for (var m2 = 0; m2 < (R.missingInProject || []).length; m2++) { if (m2) OUT.write(","); OUT.write(jstr(R.missingInProject[m2])); }
OUT.write('],"comp":');
if (R.comp) OUT.write('{"name":' + jstr(R.comp.name) + ',"w":' + R.comp.w + ',"h":' + R.comp.h + ',"fps":' + R.comp.fps + ',"durationSec":' + R.comp.durationSec + ',"numFrames":' + R.comp.numFrames + '}');
else OUT.write("null");
OUT.write(',"layers":[');
for (var q = 0; q < R.layers.length; q++) {
    var l2 = R.layers[q];
    if (q) OUT.write(",");
    OUT.write('{"index":' + l2.index + ',"name":' + jstr(l2.name) + ',"was":' + (l2.was ? "true" : "false") +
              ',"want":' + (l2.want ? "true" : "false") + ',"now":' + (l2.now ? "true" : "false") + "}");
}
OUT.write('],"textApplied":[');
for (var ta = 0; ta < (R.textApplied || []).length; ta++) {
    var t1 = R.textApplied[ta];
    if (ta) OUT.write(",");
    OUT.write('{"index":' + t1.index + ',"name":' + jstr(t1.name) + ',"text":' + jstr(t1.text) + ',"font":' + jstr(t1.font) + ',"keys":' + t1.keys + "}");
}
OUT.write('],"textSkipped":[');
for (var ts = 0; ts < (R.textSkipped || []).length; ts++) {
    var t3 = R.textSkipped[ts];
    if (ts) OUT.write(",");
    OUT.write('{"index":' + t3.index + ',"name":' + jstr(t3.name) + ',"why":' + jstr(t3.why) + ',"expression":' + jstr(t3.expression) + "}");
}
OUT.write('],"textRects":[');
for (var tr = 0; tr < (R.textRects || []).length; tr++) {
    var t2 = R.textRects[tr];
    if (tr) OUT.write(",");
    OUT.write('{"index":' + t2.index + ',"name":' + jstr(t2.name) + ',"t":' + t2.t + ',"left":' + t2.left + ',"top":' + t2.top +
              ',"width":' + t2.width + ',"height":' + t2.height + ',"text":' + jstr(t2.text) + ',"font":' + jstr(t2.font) +
              ',"fontSize":' + t2.fontSize + ',"horizontalScale":' + t2.horizontalScale + ',"verticalScale":' + t2.verticalScale +
              ',"tracking":' + t2.tracking + ',"sourceTextKeys":' + t2.sourceTextKeys + "}");
}
OUT.write('],"notes":[');
for (var n2 = 0; n2 < R.notes.length; n2++) { if (n2) OUT.write(","); OUT.write(jstr(R.notes[n2])); }
OUT.write("]}");
OUT.close();
