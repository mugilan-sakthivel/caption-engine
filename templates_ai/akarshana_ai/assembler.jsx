#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"

(function () {
    var params = null;
    var undoOpen = false;

    function isArrayLike(a) {
        return a && a.length !== undefined;
    }

    function num(v, name) {
        if (v === undefined || v === null || isNaN(Number(v))) throw new Error("missing/invalid field: " + name);
        return Number(v);
    }

    function setDimensionalValue(prop, arr3) {
        var v = prop.value;
        if (v instanceof Array) {
            if (v.length === 2) prop.setValue([arr3[0], arr3[1]]);
            else prop.setValue([arr3[0], arr3[1], arr3.length > 2 ? arr3[2] : 0]);
        } else {
            prop.setValue(arr3);
        }
    }

    function hasText(layer) {
        try {
            var tp = layer.property("ADBE Text Properties");
            if (!tp) return false;
            var st = tp.property("ADBE Text Document");
            return st !== null;
        } catch (e) {
            return false;
        }
    }

    function hasTextAnimator(layer) {
        try {
            var tp = layer.property("ADBE Text Properties");
            if (!tp) return false;
            var anims = tp.property("ADBE Text Animators");
            return anims && anims.numProperties > 0;
        } catch (e) {
            return false;
        }
    }

    function findFallbackMaster(comp) {
        var firstText = null;
        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            if (hasText(l)) {
                if (!firstText) firstText = l;
                if (hasTextAnimator(l)) return l;
            }
        }
        return firstText;
    }

    function findOffsetProp(layer) {
        var textProps = layer.property("ADBE Text Properties");
        if (!textProps) throw new Error("copied layer has no Text Properties: " + layer.name);
        var anims = textProps.property("ADBE Text Animators");
        if (!anims) throw new Error("copied layer has no Text Animators: " + layer.name);
        for (var a = 1; a <= anims.numProperties; a++) {
            var anim = anims.property(a);
            var sels = anim.property("ADBE Text Selectors");
            if (!sels) continue;
            for (var s = 1; s <= sels.numProperties; s++) {
                var sel = sels.property(s);
                var off = sel.property("ADBE Text Percent Offset");
                if (off) return off;
            }
        }
        throw new Error("Offset property not found on copied layer: " + layer.name);
    }

    function textAndRanges(page, index) {
        var text = "";
        var ranges = [];
        if (page.runs !== undefined) {
            if (!isArrayLike(page.runs)) throw new Error("field pages[" + index + "].runs must be an array");
            if (page.runs.length < 1) throw new Error("pages[" + index + "].runs is empty");
            var p = 0;
            for (var r = 0; r < page.runs.length; r++) {
                var run = page.runs[r];
                if (run.text === undefined || run.text === null) throw new Error("missing field: pages[" + index + "].runs[" + r + "].text");
                var tx = String(run.text);
                text += tx;
                var rg = { start: p, end: p + tx.length };
                if (run.size !== undefined) rg.fontSize = Number(run.size);
                if (run.font !== undefined) rg.font = run.font;
                if (run.fill !== undefined) rg.fillColor = run.fill;
                if (run.leading !== undefined) rg.leading = Number(run.leading);
                ranges.push(rg);
                p += tx.length;
            }
        } else {
            if (page.text === undefined || page.text === null) throw new Error("missing field: pages[" + index + "].text");
            var parsed = CE.parseMarkers(String(page.text));
            text = parsed.clean;
            for (var m = 0; m < parsed.ranges.length; m++) {
                ranges.push({ start: parsed.ranges[m].start, end: parsed.ranges[m].end, fontSize: 200, leading: 176 });
            }
        }
        if (text.length < 1) throw new Error("empty text at pages[" + index + "]");
        return { text: text, ranges: ranges };
    }

    function setTextForPage(layer, page, index) {
        var tr = textAndRanges(page, index);
        var baseSize = page.baseSize !== undefined ? Number(page.baseSize) : 100;
        var baseLeading = page.baseLeading !== undefined ? Number(page.baseLeading) : 108;
        if (page.runs && page.runs.length > 0) {
            if (page.runs[0].size !== undefined) baseSize = Number(page.runs[0].size);
            if (page.runs[0].leading !== undefined) baseLeading = Number(page.runs[0].leading);
        }
        CE.setText(layer, tr.text, {
            font: page.font || "Figtree-SemiBold",
            fontSize: baseSize,
            fillColor: page.fill || [1, 1, 1],
            leading: baseLeading,
            justification: 7413,
            ranges: tr.ranges
        });
        return tr.text;
    }

    function setReveal(layer, page, index) {
        var tIn = num(page["in"], "pages[" + index + "].in");
        var tOut = num(page.out, "pages[" + index + "].out");
        var rs = page.revealStart !== undefined ? Number(page.revealStart) : tIn;
        var dur = tOut - tIn;
        var sweep = Math.max(0.48, Math.min(1.64, dur * 0.78));
        if (dur < 0.5) sweep = Math.max(0.28, Math.min(dur * 0.875, 0.48));
        var re = page.revealEnd !== undefined ? Number(page.revealEnd) : (rs + sweep);
        if (re <= rs) re = rs + 0.28;
        if (re > tOut) re = tOut - 0.04;
        if (re <= rs) re = rs + 0.01;

        var off = findOffsetProp(layer);
        CE.clearKeys(off);
        off.setValueAtTime(rs, -50);
        off.setValueAtTime(re, 100);
        CE.setEase(off, 1, 17, 17);
        CE.setEase(off, 2, 17, 17);
    }

    function shrinkToFit(layer, maxW, t) {
        var st = layer.property("ADBE Text Properties").property("ADBE Text Document");
        var r = CE.measure(layer, t);
        var guard = 0;
        while (r.width > maxW && guard < 18) {
            var td = st.value;
            var f = maxW / r.width;
            if (f > 0.98) f = 0.98;
            if (f < 0.82) f = 0.82;
            td.fontSize = Math.max(54, Math.floor(td.fontSize * f));
            st.setValue(td);
            r = CE.measure(layer, t);
            guard++;
            if (td.fontSize <= 54) break;
        }
        if (r.width > maxW) CE.log("WARN overflow risk: layer=" + layer.name + " width=" + r.width + " max=" + maxW);
    }

    function centerLayer(layer, comp, y, t) {
        var r = CE.measure(layer, t);
        var pos = layer.property("ADBE Transform Group").property("ADBE Position");
        setDimensionalValue(pos, [(comp.width - r.width) / 2 - r.left, y, 0]);
    }

    function placeLayer(layer, page, index, comp, mode) {
        var pos = layer.property("ADBE Transform Group").property("ADBE Position");
        if ((mode === "selftest" || page.lockPosition) && page.position) {
            setDimensionalValue(pos, [Number(page.position[0]), Number(page.position[1]), page.position.length > 2 ? Number(page.position[2]) : 0]);
        } else {
            var t = Number(page["in"]) + 0.10;
            var maxW = page.maxWidth !== undefined ? Number(page.maxWidth) : Math.min(1500, comp.width - 240);
            shrinkToFit(layer, maxW, t);
            centerLayer(layer, comp, page.y !== undefined ? Number(page.y) : 2228, t);
        }
    }

    try {
        params = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/akarshana_ai/params.json");
        if (!params) throw new Error("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/akarshana_ai/params.json did not parse");
        if (!params.mode) throw new Error("missing field: mode");
        if (!params.pagesPath) throw new Error("missing field: pagesPath");
        if (!params.srcComp) throw new Error("missing field: srcComp");
        if (!params.outComp) throw new Error("missing field: outComp");
        if (!params.logPath) throw new Error("missing field: logPath");

        if (params.mode !== "inplace" && params.sourceAep) {
            app.open(new File(params.sourceAep));
            CE.log("opened sourceAep " + params.sourceAep);
        }

        app.beginUndoGroup("assemble subtitles - akarshana");
        undoOpen = true;

        var pagesDoc = CE.readJSON(params.pagesPath);
        if (!pagesDoc) throw new Error("pages file did not parse");
        if (!pagesDoc.pages) throw new Error("missing field: pages");
        if (!isArrayLike(pagesDoc.pages)) throw new Error("field pages must be an array");
        if (pagesDoc.pages.length < 1) throw new Error("pages array is empty");

        var src = CE.findComp(params.srcComp);
        if (!src) throw new Error("source comp not found: " + params.srcComp);

        var master = null;
        var requestedMaster = null;
        if (params.masterLayer !== undefined && params.masterLayer !== null && String(params.masterLayer).length > 0) requestedMaster = String(params.masterLayer);
        else if (pagesDoc.masterLayer !== undefined && pagesDoc.masterLayer !== null && String(pagesDoc.masterLayer).length > 0) requestedMaster = String(pagesDoc.masterLayer);

        if (requestedMaster) {
            master = CE.findLayer(src, requestedMaster);
            if (!master) throw new Error("master layer not found: " + requestedMaster);
            CE.log("using requested masterLayer " + requestedMaster);
        } else {
            master = findFallbackMaster(src);
            if (!master) throw new Error("missing field: masterLayer and no fallback text layer found in srcComp");
            CE.log("WARN missing masterLayer; using fallback text master: " + master.name);
        }

        var lastOut = 0;
        for (var d = 0; d < pagesDoc.pages.length; d++) {
            if (pagesDoc.pages[d].out === undefined) throw new Error("missing field: pages[" + d + "].out");
            if (Number(pagesDoc.pages[d].out) > lastOut) lastOut = Number(pagesDoc.pages[d].out);
        }

        var comp;
        if (params.mode === "selftest") {
            comp = CE.newComp(params.outComp, src.width, src.height, src.frameRate, Math.max(src.duration, lastOut));
            comp.motionBlur = false;
            var bg = CE.addSolid(comp, [0, 0, 0], "BG");
            try { bg.moveToEnd(); } catch (eMove) {}
            CE.log("created selftest comp " + params.outComp);
        } else if (params.mode === "video") {
            if (!params.video) throw new Error("missing field: video");
            if (!params.video.path) throw new Error("missing field: video.path");
            comp = CE.newComp(params.outComp, 2160, 3840, params.video.fps || 25, params.video.duration || lastOut);
            comp.motionBlur = false;
            var ftg = CE.importFootage(params.video.path);
            CE.addVideo(comp, ftg, params.video.srcWidth || params.video.width || 2160);
            CE.log("created video comp " + params.outComp);
        } else if (params.mode === "inplace") {
            comp = CE.findComp(params.outComp);
            if (!comp) throw new Error("inplace comp not found: " + params.outComp);
            CE.log("using inplace comp " + params.outComp);
        } else {
            throw new Error("unknown mode: " + params.mode);
        }

        for (var i = 0; i < pagesDoc.pages.length; i++) {
            var page = pagesDoc.pages[i];
            if (page["in"] === undefined) throw new Error("missing field: pages[" + i + "].in");
            if (page.out === undefined) throw new Error("missing field: pages[" + i + "].out");
            var tIn = Number(page["in"]);
            var tOut = Number(page.out);
            if (isNaN(tIn) || isNaN(tOut)) throw new Error("invalid timing at pages[" + i + "]");
            if (tOut <= tIn) throw new Error("invalid timing at pages[" + i + "]: out <= in");

            var lyr = CE.copyLayerTo(master, comp, "caption_" + (i + 1));
            CE.retime(lyr, tIn, tOut);
            if (page.start !== undefined) {
                lyr.startTime = Number(page.start);
                lyr.inPoint = tIn;
                lyr.outPoint = tOut;
            }

            try { setDimensionalValue(lyr.property("ADBE Transform Group").property("ADBE Anchor Point"), [0, 0, 0]); } catch (eAP) {}
            try { setDimensionalValue(lyr.property("ADBE Transform Group").property("ADBE Scale"), [100, 100, 100]); } catch (eSC) {}
            try { lyr.property("ADBE Transform Group").property("ADBE Opacity").setValue(100); } catch (eOP) {}
            try { lyr.motionBlur = false; } catch (eMB) {}
            try { CE.setBlend(lyr, CE.blendModes.normal); } catch (eBL) {}

            var txt = setTextForPage(lyr, page, i);
            setReveal(lyr, page, i);
            placeLayer(lyr, page, i, comp, params.mode);

            CE.log("page " + (i + 1) + " in=" + tIn + " out=" + tOut + " text=" + txt.replace(/\n/g, "\\n"));
        }

        app.endUndoGroup();
        undoOpen = false;

        if (params.mode !== "inplace") {
            if (!params.saveAs) throw new Error("missing field: saveAs");
            CE.saveAs(params.saveAs);
        }

        CE.log("OK");
    } catch (err) {
        try {
            if (undoOpen) app.endUndoGroup();
        } catch (eEnd) {}
        CE.log("ERROR: " + err.toString());
    } finally {
        try {
            if (params && params.logPath) CE.flush(params.logPath);
        } catch (eFlush) {}
    }
})();