#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"

var params = null;

function arr3(v) {
    if (!v) return [0, 0, 0];
    if (v.length === 2) return [v[0], v[1], 0];
    return [v[0], v[1], v[2]];
}

function maxOutFromPages(doc) {
    var m = 0;
    var i, j, pg, els;
    if (!doc || !doc.pages) return 1;
    for (i = 0; i < doc.pages.length; i++) {
        pg = doc.pages[i];
        if (pg["out"] > m) m = pg["out"];
        els = pg.elements || [];
        for (j = 0; j < els.length; j++) {
            if (els[j]["out"] > m) m = els[j]["out"];
        }
    }
    return Math.max(1, m);
}

function visualScaleX(layer) {
    try {
        var s = layer.property("ADBE Transform Group").property("ADBE Scale").value;
        return s[0] / 100.0;
    } catch (e) {
        return 1;
    }
}

function setArrayValue(prop, val) {
    var cur = prop.value;
    if (cur instanceof Array && cur.length === 2) prop.setValue([val[0], val[1]]);
    else prop.setValue(arr3(val));
}

function sourceForRole(role) {
    if (role === "number") return "1";
    if (role === "main_center") return "Video Editing 2";
    if (role === "sub_center") return "is a game of";
    if (role === "lower_number") return "2";
    if (role === "lower_main") return "Break down Editing";
    if (role === "lower_sub") return "Into the phases that it is";
    if (role === "left_regular") return "Always be willing";
    if (role === "left_semibold") return "To learn from other";
    if (role === "orange_word") return "Editors";
    return null;
}

function shrinkLayerToWidth(layer, t, maxVisualW) {
    var st, r, vw, td, f, pass;
    try {
        st = layer.property("ADBE Text Properties").property("ADBE Text Document");
        for (pass = 0; pass < 4; pass++) {
            r = CE.measure(layer, t + 0.05);
            vw = r.width * visualScaleX(layer);
            if (vw <= maxVisualW) return;
            td = st.value;
            f = maxVisualW / Math.max(1, vw);
            td.fontSize = Math.max(8, Math.floor(td.fontSize * f));
            st.setValue(td);
        }
    } catch (err) {
        CE.log("WARN fit failed: " + err.toString());
    }
}

function applyText(layer, rawText, rangesSpec) {
    var parsed, ranges, i, rr;
    rawText = rawText == null ? "" : String(rawText);
    parsed = CE.parseMarkers(rawText);
    ranges = [];
    if (parsed.ranges && parsed.ranges.length) {
        for (i = 0; i < parsed.ranges.length; i++) {
            rr = parsed.ranges[i];
            ranges.push({ start: rr.start, end: rr.end });
        }
    }
    if (rangesSpec && rangesSpec.length) {
        for (i = 0; i < rangesSpec.length; i++) ranges.push(rangesSpec[i]);
    }
    CE.setText(layer, parsed.clean, ranges.length ? { ranges: ranges } : {});
}

function setLayerBlend(layer, blendNum) {
    if (!blendNum) return;
    try {
        layer.blendingMode = blendNum;
    } catch (e) {
        try { CE.setBlend(layer, blendNum); } catch (e2) {}
    }
}

function placeLayer(layer, e) {
    var tg, p, sc, cur, op;
    tg = layer.property("ADBE Transform Group");

    if (e.position) {
        p = tg.property("ADBE Position");
        if (p.numKeys) CE.clearKeys(p);
        setArrayValue(p, e.position);
    }

    if (e.scale) {
        sc = tg.property("ADBE Scale");
        if (sc.numKeys) CE.clearKeys(sc);
        cur = sc.value;
        if (cur instanceof Array && cur.length === 2) sc.setValue([e.scale[0], e.scale[1]]);
        else sc.setValue(arr3(e.scale));
    }

    if (e.opacity !== undefined) {
        op = tg.property("ADBE Opacity");
        if (op.numKeys) CE.clearKeys(op);
        op.setValue(e.opacity);
    }

    setLayerBlend(layer, e.blend);

    if (e.motionBlur !== undefined) layer.motionBlur = !!e.motionBlur;
    else layer.motionBlur = true;
}

function makeGenericElements(page) {
    var text = page.text || "";
    if (!text && page.lines && page.lines.length) text = page.lines.join("\n");
    return [{
        role: "main_center",
        sourceName: "Video Editing 2",
        text: text,
        "in": page["in"],
        "out": page["out"],
        position: [540, 960, 0],
        fit: true
    }];
}

function buildPage(comp, srcComp, master, page, pageIndex, mode) {
    var els, wordCount, wc, tx, bits, bi, i, e, srcName, src, layer, tIn, tOut;
    els = page.elements;
    if (!els || !els.length) els = makeGenericElements(page);

    wordCount = 0;
    for (wc = 0; wc < els.length; wc++) {
        tx = els[wc].text || "";
        bits = tx.replace(/\n/g, " ").split(/\s+/);
        for (bi = 0; bi < bits.length; bi++) if (bits[bi] !== "") wordCount++;
    }
    if (mode === "video" && wordCount > 8) CE.log("WARN page " + pageIndex + " has " + wordCount + " words; original max was 8");

    for (i = 0; i < els.length; i++) {
        e = els[i];
        srcName = e.sourceName || sourceForRole(e.role);
        src = srcName ? CE.findLayer(srcComp, srcName) : null;
        if (!src) src = master;
        if (!src) throw new Error("No source/master layer for page " + pageIndex + " element " + i);

        layer = CE.copyLayerTo(src, comp, "cap_p" + pageIndex + "_e" + i + "_" + (e.role || "text"));

        tIn = (e["in"] !== undefined) ? e["in"] : (page["in"] + (e.offset || 0));
        tOut = (e["out"] !== undefined) ? e["out"] : page["out"];

        CE.retime(layer, tIn, tOut);
        applyText(layer, e.text, e.ranges);
        placeLayer(layer, e);

        if (mode === "video" && e.fit !== false) {
            shrinkLayerToWidth(layer, tIn, e.maxWidth || 980);
        }

        CE.log("page " + pageIndex + " element " + i + " text=\"" + (e.text || "") + "\" in=" + tIn + " out=" + tOut);
    }
}

try {
    var pagesDoc, srcComp, master, comp, totalDur, vd, footage, pages, p;

    params = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/viral_bj/params.json");

    app.beginUndoGroup("Build caption template");

    pagesDoc = CE.readJSON(params.pagesPath);
    srcComp = CE.findComp(params.srcComp);

    if (!srcComp && params.mode !== "inplace" && params.sourceAep) {
        app.open(new File(params.sourceAep));
        srcComp = CE.findComp(params.srcComp);
    }
    if (!srcComp) throw new Error("Source comp not found: " + params.srcComp);

    master = params.masterLayer ? CE.findLayer(srcComp, params.masterLayer) : null;
    if (!master) {
        master = CE.findLayer(srcComp, "Video Editing 2");
        if (!master) master = CE.findLayer(srcComp, "is a game of");
    }
    if (!master) throw new Error("Master layer not found: " + params.masterLayer);

    totalDur = maxOutFromPages(pagesDoc);

    if (params.mode === "inplace") {
        comp = CE.findComp(params.outComp);
        if (!comp) throw new Error("Inplace out comp not found: " + params.outComp);
    } else if (params.mode === "video") {
        vd = params.video || {};
        comp = CE.newComp(params.outComp, 1080, 1920, vd.fps || 30, vd.duration || totalDur);
        comp.motionBlur = true;
        footage = CE.importFootage(vd.path);
        CE.addVideo(comp, footage, vd.srcWidth || vd.width || 1080);
    } else {
        comp = CE.newComp(params.outComp, srcComp.width, srcComp.height, srcComp.frameRate, srcComp.duration);
        comp.motionBlur = true;
        CE.addSolid(comp, [0, 0, 0], "BG");
    }

    comp.motionBlur = true;

    pages = pagesDoc.pages || [];
    for (p = 0; p < pages.length; p++) buildPage(comp, srcComp, master, pages[p], p + 1, params.mode);

    app.endUndoGroup();

    if (params.mode !== "inplace" && params.saveAs) CE.saveAs(params.saveAs);
    CE.log("OK");
} catch (err) {
    try { app.endUndoGroup(); } catch (ignoreEnd) {}
    CE.log("ERROR: " + err.toString());
}

try {
    if (params && params.logPath) CE.flush(params.logPath);
} catch (flushErr) {}