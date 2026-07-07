// Recreate the Akarshana caption style on Intro 2026.mp4 — 100% fidelity via layer reuse:
// his text layer (Blur-In-By-Word animator + Glow + Figtree) and icon layers are COPIED,
// then only text, timing, and centering are changed.

var BASE = "/Users/mugilansakthivel/Developer/learning/caption-engine/intro";
var LOG = new File(BASE + "/out/assemble_v2.log");
var L = [];
function log(m) { L.push(m); }
function flush() { try { LOG.open("w"); LOG.write(L.join("\n")); LOG.close(); } catch (e) {} }

try {
    try { app.preferences.savePrefAsLong("Main Pref Section", "Pref_SCRIPTING_FILE_NETWORK_SECURITY", 1); } catch (e1) {}
    try { app.preferences.savePrefAsLong("Main Pref Section v2", "Pref_SCRIPTING_FILE_NETWORK_SECURITY", 1, PREFType.PREF_Type_MACHINE_INDEPENDENT); } catch (e2) {}

    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
    app.newProject();
    var jf = new File(BASE + "/pages_akarshana_style.json");
    jf.open("r");
    var data = eval("(" + jf.read() + ")");
    jf.close();
    var V = data.video;

    // import his design project (brings comps incl. subtitles + icon comps)
    var aepImport = app.project.importFile(new ImportOptions(new File(data.aep)));
    log("imported design AEP");

    // find his subtitles comp
    var srcComp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && it.name === data.srcComp) { srcComp = it; break; }
    }
    if (!srcComp) throw new Error("source comp not found");

    // locate master text layer + icon layers by name
    var master = null, iconLayers = {};
    for (var j = 1; j <= srcComp.numLayers; j++) {
        var ly = srcComp.layer(j);
        if (ly.name === data.masterTextLayer) master = ly;
        if (!(ly instanceof TextLayer)) iconLayers[ly.name] = ly;
    }
    if (!master) throw new Error("master text layer not found");
    log("master + " + " icons located");

    // import the target video and build MAIN
    var footage = app.project.importFile(new ImportOptions(new File(V.path)));
    var main = app.project.items.addComp("MAIN", V.width, V.height, 1, V.duration, V.fps);
    var vid = main.layers.add(footage);
    var vScale = 100 * V.width / (V.srcWidth || V.width);
    vid.property("ADBE Transform Group").property("ADBE Scale").setValue([vScale, vScale]);
    vid.property("ADBE Transform Group").property("ADBE Position").setValue([V.width / 2, V.height / 2]);

    function retimeLayer(nl, tIn, tOut) {
        nl.startTime = nl.startTime + (tIn - nl.inPoint);
        nl.inPoint = tIn;
        nl.outPoint = tOut;
    }

    // copyToComp does not reliably insert at index 1 — find the copy by its source name
    function findCopy(comp, srcName) {
        for (var q = 1; q <= comp.numLayers; q++) {
            if (comp.layer(q).name === srcName) return comp.layer(q);
        }
        return null;
    }

    for (var p = 0; p < data.pages.length; p++) {
        var page = data.pages[p];

        // parse *emphasis* markers -> clean text + character ranges
        var raw = page.text, clean = "", ranges = [], open = -1;
        for (var c = 0; c < raw.length; c++) {
            var ch = raw.charAt(c);
            if (ch === "*") {
                if (open < 0) open = clean.length;
                else { ranges.push([open, clean.length]); open = -1; }
            } else clean += ch;
        }

        master.copyToComp(main);
        var nl = findCopy(main, master.name);
        if (!nl) throw new Error("text copy not found for page " + (p + 1));
        nl.name = "cap_" + (p + 1);
        retimeLayer(nl, page["in"], page.out);

        // swap text; big words styled inline via characterRange (size + bold)
        var st = nl.property("ADBE Text Properties").property("ADBE Text Document");
        var td = st.value;
        td.text = clean;
        var wholeBig = ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === clean.length;
        if (wholeBig) { td.fontSize = data.bigSize; td.leading = data.bigSize * 1.1; }
        else if (ranges.length > 0) td.leading = 150;
        st.setValue(td);
        if (!wholeBig && ranges.length > 0) {
            td = st.value;
            for (var r = 0; r < ranges.length; r++) {
                try {
                    var cr = td.characterRange(ranges[r][0], ranges[r][1]);
                    cr.fontSize = data.bigSize;
                    try { cr.font = data.bigFont; } catch (eBF) {}
                } catch (eCR) { log("  WARN charRange failed p" + (p + 1) + ": " + eCR.toString()); }
            }
            st.setValue(td);
        }
        if (wholeBig) {
            td = st.value;
            try { td.characterRange(0, clean.length).font = data.bigFont; } catch (eWB) {}
            st.setValue(td);
        }

        // retime the Blur-In-By-Word sweep (profile rule: clamp(dur*0.75, 0.28, 1.64))
        var sweep = Math.max(0.28, Math.min(1.64, (page.out - page["in"]) * 0.75));
        var offset = nl.property("ADBE Text Properties").property("ADBE Text Animators")
            .property("Blur In By Word Animator").property("ADBE Text Selectors")
            .property("Range Selector 1").property("ADBE Text Percent Offset");
        while (offset.numKeys > 0) offset.removeKey(1);
        offset.setValueAtTime(page["in"], -50);
        offset.setValueAtTime(page["in"] + sweep, 100);

        // center the block at the page's y (per-page override) or the template default
        var rect = nl.sourceRectAtTime(page["in"] + sweep + 0.05, false);
        nl.property("ADBE Transform Group").property("ADBE Position")
            .setValue([(V.width - rect.width) / 2 - rect.left, page.y || data.textY, 0]);

        // icon (copied with its full FX chain)
        if (page.icon && iconLayers[page.icon]) {
            iconLayers[page.icon].copyToComp(main);
            var il = findCopy(main, page.icon);
            if (il) {
                il.name = "icon_" + (p + 1);
                retimeLayer(il, page["in"], page.out);
            } else log("WARN: icon copy not found for page " + (p + 1));
        }
        log("page " + (p + 1) + " '" + clean.split("\n")[0] + "' " + page["in"] + "-" + page.out + " emph=" + ranges.length + " w=" + Math.round(rect.width));
    }

    var pf = new File(BASE + "/out/intro_akarshana_style.aep");
    app.project.save(pf);
    log("saved: " + pf.fsName);
    log("OK");
} catch (err) {
    log("ERROR: " + err.toString() + " (line " + (err.line || "?") + ")");
}
flush();
