// Report what's in the currently-open AE project.
var OUT = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/spike2/out/project_report.txt");
var lines = [];
try {
    lines.push("project file: " + (app.project.file ? app.project.file.fsName : "(unsaved)"));
    lines.push("items: " + app.project.numItems);
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        var desc = i + ". [" + (it instanceof CompItem ? "COMP" : it instanceof FootageItem ? "FOOTAGE" : "FOLDER") + "] " + it.name;
        if (it instanceof CompItem) {
            desc += "  " + it.width + "x" + it.height + " @" + it.frameRate.toFixed(2) + "fps, dur " + it.duration.toFixed(2) + "s, layers: ";
            var ln = [];
            for (var j = 1; j <= it.numLayers; j++) ln.push(it.layer(j).name);
            desc += ln.join(" | ");
        }
        if (it instanceof FootageItem && it.mainSource && it.mainSource.file) {
            desc += "  file: " + it.mainSource.file.fsName;
        }
        lines.push(desc);
    }
} catch (e) { lines.push("ERROR: " + e.toString()); }
OUT.open("w"); OUT.write(lines.join("\n")); OUT.close();
