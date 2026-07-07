// Forensic dump: exact keyframe easing, interpolation, motion blur, and effective
// word positions (pos - anchor) for the 4 original ephaphra word layers.
var OUT = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/ephaphra/out/anim_report.txt");
var L = [];
function log(m) { L.push(m); }
function fmt(v) {
    if (v instanceof Array) { var r = []; for (var i = 0; i < v.length; i++) r.push(Math.round(v[i] * 100) / 100); return "[" + r.join(",") + "]"; }
    return "" + Math.round(v * 100) / 100;
}
function dumpKeys(prop, name) {
    if (prop.numKeys === 0) { log("   " + name + ": no keys, v=" + fmt(prop.value)); return; }
    for (var k = 1; k <= prop.numKeys; k++) {
        var line = "   " + name + " key" + k + " @" + prop.keyTime(k).toFixed(2) + " = " + fmt(prop.keyValue(k));
        line += " interp:" + prop.keyInInterpolationType(k) + "/" + prop.keyOutInterpolationType(k);
        try {
            var ie = prop.keyInTemporalEase(k), oe = prop.keyOutTemporalEase(k);
            line += " inEase(spd=" + Math.round(ie[0].speed) + ",inf=" + Math.round(ie[0].influence) + ")";
            line += " outEase(spd=" + Math.round(oe[0].speed) + ",inf=" + Math.round(oe[0].influence) + ")";
        } catch (eE) {}
        log(line);
    }
}
try {
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && it.name === "TEXT GLOW + INVERT + ANIMATION") { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found");
    log("comp motionBlur=" + comp.motionBlur);
    for (var j = 1; j <= comp.numLayers; j++) {
        var ly = comp.layer(j);
        if (!(ly instanceof TextLayer)) continue;
        var tf = ly.property("ADBE Transform Group");
        var a = tf.property("ADBE Anchor Point").value;
        var pv = tf.property("ADBE Position");
        var pEnd = pv.numKeys > 0 ? pv.keyValue(pv.numKeys) : pv.value;
        log("LAYER \"" + ly.name + "\" blend=" + ly.blendingMode + " motionBlur=" + ly.motionBlur +
            " effectivePos=[" + Math.round(pEnd[0] - a[0]) + "," + Math.round(pEnd[1] - a[1]) + "]");
        dumpKeys(pv, "Position");
        dumpKeys(tf.property("ADBE Opacity"), "Opacity");
    }
    log("OK");
} catch (e) { log("ERROR: " + e.toString()); }
OUT.open("w"); OUT.write(L.join("\n")); OUT.close();
