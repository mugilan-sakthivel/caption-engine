// Deep-inspect an AEP: dump comps, text layers, fonts, colors, keyframes, animators.
var TARGET = "/Users/mugilansakthivel/Downloads/EPHAPHRA STYLE/ephaphra.aep";
var OUT = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/intro/out/ephaphra_report.txt");
var L = [];
function log(m) { L.push(m); }

function fmt(v) {
    if (v instanceof Array) {
        var r = [];
        for (var i = 0; i < v.length; i++) r.push(typeof v[i] === "number" ? Math.round(v[i] * 1000) / 1000 : v[i]);
        return "[" + r.join(",") + "]";
    }
    if (typeof v === "number") return "" + Math.round(v * 1000) / 1000;
    return "" + v;
}

function dumpProp(prop, indent, depth) {
    if (depth > 7) return;
    var pad = "";
    for (var s = 0; s < indent; s++) pad += "  ";
    try {
        if (prop.propertyType === PropertyType.PROPERTY) {
            var line = pad + prop.name + " <" + prop.matchName + ">";
            if (prop.numKeys > 0) {
                line += " KEYS:";
                var maxK = Math.min(prop.numKeys, 12);
                for (var k = 1; k <= maxK; k++) {
                    var kv = prop.keyValue(k);
                    if (kv instanceof TextDocument) kv = '"' + kv.text.replace(/[\r\n]+/g, "\\n") + '"';
                    else kv = fmt(kv);
                    line += " @" + Math.round(prop.keyTime(k) * 100) / 100 + "=" + kv;
                }
                if (prop.numKeys > 12) line += " ...(" + prop.numKeys + " keys)";
            } else {
                var v = prop.value;
                if (v instanceof TextDocument) {
                    line += ' = "' + v.text.replace(/[\r\n]+/g, "\\n") + '" font=' + v.font + " size=" + v.fontSize;
                    try { line += " fill=" + fmt(v.fillColor); } catch (eA) {}
                    try { if (v.applyStroke) line += " stroke=" + fmt(v.strokeColor) + " sw=" + v.strokeWidth; } catch (eB) {}
                    try { line += " just=" + v.justification; } catch (eC) {}
                    try { line += " tracking=" + v.tracking; } catch (eD) {}
                    try { if (v.fauxBold) line += " fauxBold"; } catch (eE) {}
                    try { if (v.allCaps) line += " allCaps"; } catch (eF) {}
                    try { line += " leading=" + v.leading; } catch (eG) {}
                } else {
                    line += " = " + fmt(v);
                }
            }
            log(line);
        } else {
            // group
            var kids = prop.numProperties;
            var show = false;
            // only show groups that are modified or are text/transform related
            try { show = prop.isModified; } catch (eM) { show = true; }
            if (!show && prop.matchName !== "ADBE Transform Group" && prop.matchName !== "ADBE Text Properties") return;
            log(pad + "+ " + prop.name + " <" + prop.matchName + ">");
            for (var i = 1; i <= kids; i++) dumpProp(prop.property(i), indent + 1, depth + 1);
        }
    } catch (e) { log(pad + "(err " + e.toString() + ")"); }
}

try {
    // project already opened by caller; just report it
    log("PROJECT: " + (app.project.file ? app.project.file.fsName : "(untitled/migrated)"));
    log("items: " + app.project.numItems);
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem) {
            log("");
            log("=== COMP: " + it.name + " " + it.width + "x" + it.height + " @" + it.frameRate.toFixed(2) + " dur=" + it.duration.toFixed(2) + "s layers=" + it.numLayers);
            for (var j = 1; j <= it.numLayers; j++) {
                var ly = it.layer(j);
                var kind = (ly instanceof TextLayer) ? "TEXT" : (ly instanceof AVLayer && ly.source instanceof CompItem) ? "PRECOMP" : (ly instanceof AVLayer && ly.source instanceof FootageItem) ? "FOOTAGE" : "OTHER";
                log("  -- L" + j + " [" + kind + "] \"" + ly.name + "\" in=" + ly.inPoint.toFixed(2) + " out=" + ly.outPoint.toFixed(2) + " start=" + ly.startTime.toFixed(2) + (ly.parent ? " parent=" + ly.parent.name : "") + (ly.enabled ? "" : " DISABLED"));
                if (ly instanceof TextLayer) {
                    dumpProp(ly.property("ADBE Text Properties"), 2, 0);
                    dumpProp(ly.property("ADBE Transform Group"), 2, 0);
                    try { if (ly.property("ADBE Effect Parade").numProperties > 0) dumpProp(ly.property("ADBE Effect Parade"), 2, 0); } catch (eE2) {}
                    try { if (ly.layerStyle && ly.layerStyle.numProperties > 0) dumpProp(ly.layerStyle, 2, 0); } catch (eL2) {}
                }
            }
        } else if (it instanceof FootageItem) {
            log("FOOTAGE: " + it.name + (it.mainSource && it.mainSource.file ? " -> " + it.mainSource.file.fsName : ""));
        }
    }
    log("OK");
} catch (err) {
    log("ERROR: " + err.toString());
}
OUT.open("w"); OUT.write(L.join("\n")); OUT.close();
