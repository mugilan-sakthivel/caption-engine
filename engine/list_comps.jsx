var AEP = "/Users/mugilansakthivel/Downloads/Attention Edit Personal.aep";
var OUT_PATH = "/tmp/aep_comps.txt";
var L = [];
try {
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e) {}
    app.beginSuppressDialogs();
    try { app.open(new File(AEP)); } catch (eO) { L.push("OPEN ERROR: " + eO.toString()); }
    app.endSuppressDialogs(false);
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem) L.push("COMP: \"" + it.name + "\" " + it.width + "x" + it.height + " dur=" + it.duration + " layers=" + it.numLayers);
        else if (it instanceof FolderItem) L.push("FOLDER: \"" + it.name + "\" items=" + it.numItems);
    }
    L.push("OK " + app.project.numItems + " items");
} catch (err) { L.push("ERROR: " + err.toString()); }
var f = new File(OUT_PATH); f.open("w"); f.write(L.join("\n")); f.close();
