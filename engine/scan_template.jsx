// Comprehensive template scanner. Reads engine/scan_params.json:
//   { "aep": "/path.aep", "comp": "comp name", "out": "/path/scan.txt" }
// Dumps for EVERY layer of the comp: type, timing, transform (+ keyframes with
// ease influence), blend mode, motion blur, effects (+values), and for text
// layers: per-character size/color runs, animator tree, leading, justification.

var PARAMS = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/scan_params.json");
    f.open("r"); var d = eval("(" + f.read() + ")"); f.close(); return d;
})();
var L = [];
function log(m) { L.push(m); }
function fmt(v) {
    if (v instanceof Array) { var r = []; for (var i = 0; i < v.length; i++) r.push(Math.round(v[i] * 1000) / 1000); return "[" + r.join(",") + "]"; }
    if (typeof v === "number") return "" + Math.round(v * 1000) / 1000;
    return "" + v;
}
function dumpKeys(prop, label) {
    if (!prop) return;
    if (prop.numKeys === 0) {
        var v = prop.value;
        log("    " + label + " = " + fmt(v));
        return;
    }
    for (var k = 1; k <= Math.min(prop.numKeys, 10); k++) {
        var line = "    " + label + " key" + k + " @" + prop.keyTime(k).toFixed(3) + " = " + fmt(prop.keyValue(k));
        try {
            var ie = prop.keyInTemporalEase(k), oe = prop.keyOutTemporalEase(k);
            line += " ease(in spd=" + Math.round(ie[0].speed) + " inf=" + Math.round(ie[0].influence) +
                    " / out spd=" + Math.round(oe[0].speed) + " inf=" + Math.round(oe[0].influence) + ")";
        } catch (e) {}
        log(line);
    }
    if (prop.numKeys > 10) log("    " + label + " ... " + prop.numKeys + " keys total");
}
function dumpGroup(prop, indent, depth) {
    if (depth > 6) return;
    var pad = ""; for (var s = 0; s < indent; s++) pad += " ";
    try {
        if (prop.propertyType === PropertyType.PROPERTY) {
            if (prop.numKeys > 0) { dumpKeys(prop, pad + prop.name + " <" + prop.matchName + ">"); return; }
            var v = prop.value;
            if (v instanceof TextDocument) return; // handled separately
            log(pad + prop.name + " <" + prop.matchName + "> = " + fmt(v));
        } else {
            var show = true;
            try { show = prop.isModified; } catch (eM) {}
            if (!show) return;
            log(pad + "+ " + prop.name + " <" + prop.matchName + ">");
            for (var i = 1; i <= prop.numProperties; i++) dumpGroup(prop.property(i), indent + 2, depth + 1);
        }
    } catch (e) { log(pad + "(err " + e + ")"); }
}
try {
    // save the current project if it's unsaved, so nothing is lost
    var savedPath = "";
    try {
        if (app.project.file && app.project.dirty) {
            app.project.save();
            savedPath = " (saved in-place)";
        } else if (!app.project.file && app.project.numItems > 0) {
            // untitled with content — rescue it
            var rescue = new File(Folder.desktop.fsName + "/Caption Engine Rescue.aep");
            app.project.save(rescue);
            savedPath = " -> " + rescue.fsName;
        }
    } catch (eS) { savedPath = " (save failed: " + eS.toString() + ")"; }
    if (savedPath) log("RESCUE " + savedPath);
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
    var comp = findComp(app.project.items, PARAMS.comp);
    if (!comp) throw new Error("comp not found: " + PARAMS.comp);
    log("COMP \"" + comp.name + "\" " + comp.width + "x" + comp.height + " @" + comp.frameRate.toFixed(2) +
        " dur=" + comp.duration.toFixed(2) + " motionBlur=" + comp.motionBlur + " bg=" + fmt(comp.bgColor));
    log("LAYER COUNT: " + comp.numLayers + "  (layer 1 = TOP of stack)");

    for (var j = 1; j <= comp.numLayers; j++) {
        var ly = comp.layer(j);
        var isText = false;
        try { isText = !!(ly.property("ADBE Text Properties") && ly.property("ADBE Text Properties").property("ADBE Text Document")); } catch (eIT) {}
        var kind = isText ? "TEXT" :
                   (ly.source && ly.source instanceof CompItem) ? "PRECOMP" :
                   (ly.source) ? "FOOTAGE" : "OTHER";
        log("");
        log("LAYER " + j + " [" + kind + "] \"" + ly.name + "\" in=" + ly.inPoint.toFixed(3) +
            " out=" + ly.outPoint.toFixed(3) + " start=" + ly.startTime.toFixed(3) +
            " blend=" + ly.blendingMode + " motionBlur=" + (ly.motionBlur ? 1 : 0) +
            (ly.enabled ? "" : " DISABLED") + (ly.parent ? " parent=\"" + ly.parent.name + "\"" : ""));

        // transform with keys+ease
        var tf = ly.property("ADBE Transform Group");
        var names = ["ADBE Anchor Point", "ADBE Position", "ADBE Scale", "ADBE Rotate Z", "ADBE Opacity"];
        for (var n = 0; n < names.length; n++) { try { dumpKeys(tf.property(names[n]), tf.property(names[n]).name); } catch (eT) {} }

        if (isText) {
            try {
            var st = ly.property("ADBE Text Properties").property("ADBE Text Document");
            var td = st.value;
            log("  text=\"" + td.text.replace(/[\r\n]/g, "\\n") + "\"");
            var just = "?"; try { just = td.justification; } catch (eJ) {}
            var lead = "?"; try { lead = Math.round(td.leading); } catch (eL) {}
            var trk = "?"; try { trk = td.tracking; } catch (eK) {}
            var hasFillProp = false; try { hasFillProp = td.applyFill; } catch (eAF) {}
            var fill = hasFillProp ? "(has fill)" : "(no fill)";
            if (hasFillProp) { try { fill += " " + fmt(td.fillColor); } catch (eF2) { fill += " (color err)"; } }
            log("  base: font=" + td.font + " size=" + Math.round(td.fontSize) + " fill=" + fill +
                " just=" + just + " leading=" + lead + " tracking=" + trk);
            // per-character runs (inline emphasis detection) — moved to function so
            // ExtendScript's fatal text-property errors (no-fill crashes) stay contained
            function safeCharRuns(td2, txt2) {
                try {
                    var r2 = [], ck = "", rs = 0;
                    for (var c2 = 0; c2 < txt2.length; c2++) {
                        var k2 = "";
                        try {
                            var cr = td2.characterRange(c2, c2 + 1);
                            var ld2 = "?";
                            try { ld2 = cr.autoLeading ? "auto" : Math.round(cr.leading); } catch (e1) {}
                            var fs2 = "?";
                            try { fs2 = fmt(cr.fillColor); } catch (e2) { fs2 = "(no-fill)"; }
                            k2 = Math.round(cr.fontSize) + "|" + fs2 + "|" + cr.font + "|ld=" + ld2;
                        } catch (e3) { break; }
                        if (k2 !== ck) {
                            if (ck) r2.push(ck + " :: \"" + txt2.substring(rs, c2).replace(/[\r\n]/g, "\\n") + "\"");
                            ck = k2; rs = c2;
                        }
                    }
                    if (ck) r2.push(ck + " :: \"" + txt2.substring(rs).replace(/[\r\n]/g, "\\n") + "\"");
                    return r2;
                } catch (eF) { return null; }
            }
            var safeRuns = safeCharRuns(td, txt);
            if (safeRuns) {
                for (var r = 0; r < safeRuns.length; r++) log("  RUN " + safeRuns[r]);
            } else {
                log("  (per-char runs skipped — no fill or unreadable)");
            }
            // animators
            try {
                var an = ly.property("ADBE Text Properties").property("ADBE Text Animators");
                if (an.numProperties > 0) dumpGroup(an, 2, 0);
            } catch (eA) {}
            // measured block geometry
            try {
                var mt = Math.min(ly.inPoint + 1.0, ly.outPoint - 0.05);
                var rect = ly.sourceRectAtTime(mt, false);
                var pos = tf.property("ADBE Position");
                var pv = pos.numKeys > 0 ? pos.keyValue(pos.numKeys) : pos.value;
                var av = tf.property("ADBE Anchor Point").value;
                log("  GEO: blockW=" + Math.round(rect.width) + " blockH=" + Math.round(rect.height) +
                    " rectLeft=" + Math.round(rect.left) +
                    " effectivePos=[" + Math.round(pv[0] - av[0]) + "," + Math.round(pv[1] - av[1]) + "]" +
                    " blockCenterX=" + Math.round(pv[0] + rect.left + rect.width / 2));
            } catch (eG) {}
            } catch (eTextSection) { log("  (text parse skipped: " + eTextSection.toString() + ")"); }
        }
        // effects
        try {
            var fx = ly.property("ADBE Effect Parade");
            if (fx && fx.numProperties > 0) {
                log("  EFFECTS (" + fx.numProperties + "):");
                for (var f2 = 1; f2 <= fx.numProperties; f2++) dumpGroup(fx.property(f2), 4, 0);
            }
        } catch (eF) {}
    }
    log("SCAN OK");
} catch (err) { log("SCAN ERROR: " + err.toString()); }
var OUT = new File(PARAMS.out);
OUT.open("w"); OUT.write(L.join("\n")); OUT.close();
