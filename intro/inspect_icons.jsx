// Dump transforms (+keys) of ALL layers in "subtitles - akarshana".
var OUT = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/intro/out/icons_report.txt");
var L = [];
function fmt(v) {
    if (v instanceof Array) { var r = []; for (var i = 0; i < v.length; i++) r.push(Math.round(v[i] * 100) / 100); return "[" + r.join(",") + "]"; }
    return "" + Math.round(v * 100) / 100;
}
try {
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && it.name === "subtitles - akarshana") { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found");
    for (var j = 1; j <= comp.numLayers; j++) {
        var ly = comp.layer(j);
        var isText = (ly instanceof TextLayer);
        L.push("L" + j + (isText ? " TEXT " : " COMP ") + '"' + ly.name + '" in=' + ly.inPoint.toFixed(2) + " out=" + ly.outPoint.toFixed(2));
        var tf = ly.property("ADBE Transform Group");
        var names = ["ADBE Anchor Point", "ADBE Position", "ADBE Scale", "ADBE Opacity", "ADBE Rotate Z"];
        for (var n = 0; n < names.length; n++) {
            var p = tf.property(names[n]);
            if (!p) continue;
            var line = "   " + p.name;
            if (p.numKeys > 0) {
                line += " KEYS:";
                for (var k = 1; k <= Math.min(p.numKeys, 8); k++) line += " @" + Math.round(p.keyTime(k) * 100) / 100 + "=" + fmt(p.keyValue(k));
            } else line += " = " + fmt(p.value);
            L.push(line);
        }
        try {
            var fx = ly.property("ADBE Effect Parade");
            if (fx && fx.numProperties > 0) {
                var fxn = [];
                for (var f = 1; f <= fx.numProperties; f++) fxn.push(fx.property(f).name);
                L.push("   FX: " + fxn.join(", "));
            }
        } catch (eF) {}
    }
    L.push("OK");
} catch (e) { L.push("ERROR: " + e.toString()); }
OUT.open("w"); OUT.write(L.join("\n")); OUT.close();
