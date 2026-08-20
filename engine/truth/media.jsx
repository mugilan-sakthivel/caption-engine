// R1b — what linked media a project wants, and where it wants it.
//
// Reads engine/truth/media_params.json:  { "aep", "comp", "out" }
//
// R1 could name the missing assets (capref.jsx reports `footageMissing` by
// item NAME) but not where they are supposed to live. A name alone is not
// actionable: the owner needs the PATH After Effects still records for the
// file, because that says which folder went away — a relocated folder and a
// deleted file are different problems with different fixes.
//
// Report only. It never opens a save, never relinks, never writes the project.
// Relinking is `FootageItem.replace(new File(path))`, which is not written
// here because on this machine there was nothing found to relink to; a code
// path that has never once run is not a tool, it is a claim.
//
// The write is streamed per item, not built as one string, for the reason
// R1 documented: serialising a whole document in ExtendScript can throw AFTER
// File.open("w") has already truncated the target, leaving a 0-byte file that
// looks like a scan of a project with nothing in it.

var P = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth/media_params.json");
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

var R = { status: "", items: [], notes: [] };
function note(m) { R.notes.push("" + m); }

try {
    // Never discard the owner's unsaved work to run a report: AE may be sitting
    // on a dirty project of theirs. Same guard capref.jsx uses.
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

    // Which layers of the target comp reference each footage item. A missing
    // asset used by no layer of this comp cannot affect its render, and the
    // report says so rather than making the owner guess.
    var usedBy = {};
    for (var li = 1; li <= comp.numLayers; li++) {
        var ly = comp.layer(li);
        var src = null;
        try { src = ly.source; } catch (eS) {}
        if (!src) continue;
        var k = "" + src.id;
        if (!usedBy[k]) usedBy[k] = [];
        var on = false; try { on = ly.enabled; } catch (eO) {}
        usedBy[k].push({ index: li, name: ly.name, enabled: on });
    }

    function walk(items, folder) {
        for (var i = 1; i <= items.length; i++) {
            var it = items[i];
            if (it instanceof FolderItem) { walk(it.items, folder + it.name + "/"); continue; }
            if (!(it instanceof FootageItem)) continue;
            var missing = false;
            try { missing = it.footageMissing; } catch (eM) {}
            // `file` survives the file going away: AE keeps the path it last
            // resolved, which is the whole point of this report.
            var path = "";
            try { if (it.file) path = it.file.fsName; } catch (eF) {}
            R.items.push({
                name: it.name, folder: folder, missing: missing, path: path,
                width: it.width, height: it.height, duration: it.duration,
                usedBy: usedBy["" + it.id] || [],
            });
        }
    }
    walk(app.project.items, "/");

    R.project = { file: app.project.file ? app.project.file.fsName : "", comp: comp.name, numItems: R.items.length };
    R.status = "MEDIA OK";
} catch (err) {
    R.status = "MEDIA ERROR: " + err.toString();
}

var OUT = new File(P.out);
OUT.encoding = "UTF-8"; OUT.open("w");
OUT.write('{"status":' + jstr(R.status) + ',"project":');
if (R.project) OUT.write('{"file":' + jstr(R.project.file) + ',"comp":' + jstr(R.project.comp) + ',"numItems":' + R.project.numItems + "}");
else OUT.write("null");
OUT.write(',"items":[');
for (var q = 0; q < R.items.length; q++) {
    var m = R.items[q];
    if (q) OUT.write(",");
    OUT.write('{"name":' + jstr(m.name) + ',"folder":' + jstr(m.folder) + ',"missing":' + (m.missing ? "true" : "false") +
              ',"path":' + jstr(m.path) + ',"width":' + m.width + ',"height":' + m.height + ',"duration":' + m.duration + ',"usedBy":[');
    for (var u = 0; u < m.usedBy.length; u++) {
        var b = m.usedBy[u];
        if (u) OUT.write(",");
        OUT.write('{"index":' + b.index + ',"name":' + jstr(b.name) + ',"enabled":' + (b.enabled ? "true" : "false") + "}");
    }
    OUT.write("]}");
}
OUT.write('],"notes":[');
for (var n2 = 0; n2 < R.notes.length; n2++) { if (n2) OUT.write(","); OUT.write(jstr(R.notes[n2])); }
OUT.write("]}");
OUT.close();
