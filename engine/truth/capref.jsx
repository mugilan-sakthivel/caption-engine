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
OUT.write('],"notes":[');
for (var n2 = 0; n2 < R.notes.length; n2++) { if (n2) OUT.write(","); OUT.write(jstr(R.notes[n2])); }
OUT.write("]}");
OUT.close();
