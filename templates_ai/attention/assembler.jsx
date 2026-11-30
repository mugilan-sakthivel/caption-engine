#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"

(function () {
    var params = null;

    function req(obj, field, ctx) {
        if (obj === undefined || obj === null) throw new Error("missing object for " + ctx);
        if (obj[field] === undefined || obj[field] === null) throw new Error("missing field '" + field + "' in " + ctx);
        return obj[field];
    }

    function isTextLayer(layer) {
        try {
            return layer.property("ADBE Text Properties") !== null;
        } catch (e) {
            return false;
        }
    }

    function setOpacity(layer, v) {
        if (v === undefined || v === null) return;
        var p = layer.property("ADBE Transform Group").property("ADBE Opacity");
        if (p.numKeys > 0) return;
        p.setValue(v);
    }

    function setStaticTransform(layer, e) {
        var tr = layer.property("ADBE Transform Group");
        if (e.position) {
            var pp = tr.property("ADBE Position");
            if (pp.numKeys === 0 || e.forceTransform) pp.setValue(e.position);
        }
        if (e.scale) {
            var sp = tr.property("ADBE Scale");
            if (sp.numKeys === 0 || e.forceTransform) sp.setValue(e.scale);
        }
        if (e.rotation !== undefined && e.rotation !== null) {
            var rp = tr.property("ADBE Rotate Z");
            if (rp && (rp.numKeys === 0 || e.forceTransform)) rp.setValue(e.rotation);
        }
        setOpacity(layer, e.opacity);
    }

    function getAnimatorOffset(layer, animatorIndex) {
        try {
            var tp = layer.property("ADBE Text Properties");
            var anims = tp.property("ADBE Text Animators");
            var anim = anims.property(animatorIndex || 1);
            var sels = anim.property("ADBE Text Selectors");
            var rs = sels.property(1);
            return rs.property("ADBE Text Percent Offset");
        } catch (err) {
            return null;
        }
    }

    function retimeSweep(layer, tIn, tOut, element) {
        if (element && element.preserveText) return;
        var off = getAnimatorOffset(layer, (element && element.animatorIndex) || 1);
        if (!off) return;
        var dur = Math.max(0.18, Math.min(1.75, (tOut - tIn) * 0.75));
        if (element && element.sweepDuration !== undefined) dur = element.sweepDuration;
        var startVal = -100, endVal = 100;
        if (element && element.sweepValues) {
            startVal = element.sweepValues[0];
            endVal = element.sweepValues[1];
        }
        CE.clearKeys(off);
        off.setValueAtTime(tIn + 0.05, startVal);
        off.setValueAtTime(Math.min(tOut, tIn + 0.05 + dur), endVal);
        CE.setEase(off, 1, 17, 17);
        CE.setEase(off, 2, 17, 17);
    }

    function applyText(layer, e) {
        if (!isTextLayer(layer)) return;
        if (e.preserveText) return;

        var raw = req(e, "text", "element");
        if (raw === "") throw new Error("empty text in element " + (e.name || e.master));
        var parsed = CE.parseMarkers(raw);
        var ranges = [];
        var r;

        if (e.ranges) {
            for (r = 0; r < e.ranges.length; r++) ranges.push(e.ranges[r]);
        } else if (parsed.ranges.length) {
            for (r = 0; r < parsed.ranges.length; r++) {
                ranges.push({
                    start: parsed.ranges[r].start,
                    end: parsed.ranges[r].end,
                    fillColor: [0.063, 0.647, 0],
                    font: e.emphasisFont || "AppleGaramond-Italic"
                });
            }
        }

        var opts = {};
        if (e.fontSize) opts.fontSize = e.fontSize;
        if (e.font) opts.font = e.font;
        if (e.fillColor) opts.fillColor = e.fillColor;
        if (e.leading) opts.leading = e.leading;
        if (e.justification) opts.justification = e.justification;
        if (ranges.length) opts.ranges = ranges;

        CE.setText(layer, parsed.clean, opts);
    }

    function boundsFor(layer, t) {
        var r = CE.measure(layer, t);
        var pos = layer.property("ADBE Transform Group").property("ADBE Position").valueAtTime(t, false);
        var sc = layer.property("ADBE Transform Group").property("ADBE Scale").valueAtTime(t, false);
        var sx = sc[0] / 100.0;
        var sy = sc[1] / 100.0;
        return {
            left: pos[0] + r.left * sx,
            top: pos[1] + r.top * sy,
            right: pos[0] + (r.left + r.width) * sx,
            bottom: pos[1] + (r.top + r.height) * sy
        };
    }

    function collisionCheck(comp, layers, t, pageId) {
        var boxes = [];
        for (var i = 0; i < layers.length; i++) {
            if (!isTextLayer(layers[i])) continue;
            var b = boundsFor(layers[i], t);
            boxes.push({ layer: layers[i], b: b });
            if (b.left < -5 || b.top < -5 || b.right > comp.width + 5 || b.bottom > comp.height + 5) {
                CE.log("WARN page " + pageId + " bounds overflow on " + layers[i].name);
            }
        }
        for (var a = 0; a < boxes.length; a++) {
            for (var c = a + 1; c < boxes.length; c++) {
                var A = boxes[a].b, B = boxes[c].b;
                var overlap = !(A.right < B.left || B.right < A.left || A.bottom < B.top || B.bottom < A.top);
                if (overlap) CE.log("WARN page " + pageId + " possible text overlap: " + boxes[a].layer.name + " / " + boxes[c].layer.name);
            }
        }
    }

    function buildElement(comp, srcComp, page, e, idx) {
        req(e, "master", "element");
        req(e, "text", "element");
        if (e.text === "") throw new Error("empty text in element " + idx + " page " + page.id);

        var src = CE.findLayer(srcComp, e.master);
        if (!src) throw new Error("master layer not found in source comp: '" + e.master + "'");

        var newName = "CE_" + page.id + "_" + idx + "_" + e.master;
        var layer = CE.copyLayerTo(src, comp, newName);

        try { layer.parent = null; } catch (pErr) {}
        layer.motionBlur = true;

        var tIn = (e.in !== undefined && e.in !== null) ? e.in : page.in;
        var tOut = (e.out !== undefined && e.out !== null) ? e.out : page.out;
        CE.retime(layer, tIn, tOut);

        applyText(layer, e);
        setStaticTransform(layer, e);
        retimeSweep(layer, tIn, tOut, e);

        return layer;
    }

    function buildPages(comp, srcComp, doc, mode) {
        if (!doc) throw new Error("pages document is empty");
        var pages = req(doc, "pages", "pages document");
        if (!(pages instanceof Array)) throw new Error("pages must be an array");

        for (var p = 0; p < pages.length; p++) {
            var page = pages[p];
            req(page, "id", "page");
            req(page, "in", "page " + page.id);
            req(page, "out", "page " + page.id);
            var elements = req(page, "elements", "page " + page.id);
            if (!(elements instanceof Array) || elements.length === 0) throw new Error("page " + page.id + " has no elements");

            CE.log("PAGE " + page.id + " in=" + page.in + " out=" + page.out + " elements=" + elements.length);
            var built = [];
            for (var i = 0; i < elements.length; i++) {
                built.push(buildElement(comp, srcComp, page, elements[i], i));
            }
            collisionCheck(comp, built, page.in + 0.10, page.id);
        }
    }

    function maxOut(doc, fallback) {
        var m = fallback || 1;
        if (doc && doc.pages) {
            for (var i = 0; i < doc.pages.length; i++) if (doc.pages[i].out > m) m = doc.pages[i].out;
        }
        return m;
    }

    function makeComp(params, srcComp, doc) {
        var mode = req(params, "mode", "params");
        var outName = req(params, "outComp", "params");
        var comp;

        if (mode === "inplace") {
            comp = CE.findComp(outName);
            if (!comp) throw new Error("inplace outComp not found: " + outName);
            comp.motionBlur = true;
            return comp;
        }

        if (mode === "video") {
            var v = req(params, "video", "params.video");
            var dur = v.duration || maxOut(doc, srcComp.duration);
            comp = CE.newComp(outName, 1080, 1920, v.fps || 60, dur);
            comp.motionBlur = true;
            var footage = CE.importFootage(req(v, "path", "params.video"));
            CE.addVideo(comp, footage, v.srcWidth || v.width || 1080);
            var scrim = CE.addSolid(comp, [0, 0, 0], "caption contrast scrim");
            scrim.property("ADBE Transform Group").property("ADBE Opacity").setValue(35);
            return comp;
        }

        if (mode === "selftest") {
            comp = CE.newComp(outName, srcComp.width, srcComp.height, srcComp.frameRate, maxOut(doc, srcComp.duration));
            comp.motionBlur = true;
            CE.addSolid(comp, [0, 0, 0], "BG");
            return comp;
        }

        throw new Error("unknown mode: " + mode);
    }

    try {
        params = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/attention/params.json");
        if (!params) throw new Error("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/attention/params.json did not parse");

        if (params.mode !== "inplace" && params.sourceAep) {
            try { app.open(new File(params.sourceAep)); } catch (openErr) { CE.log("WARN open sourceAep: " + openErr.toString()); }
        }

        var srcName = params.srcComp || "Comp 1";
        var srcComp = CE.findComp(srcName);
        if (!srcComp) throw new Error("source comp not found: " + srcName);

        var pagesPath = req(params, "pagesPath", "params");
        var doc = CE.readJSON(pagesPath);
        var comp = makeComp(params, srcComp, doc);

        buildPages(comp, srcComp, doc, params.mode);

        CE.log("OK");
        if (params.mode !== "inplace" && params.saveAs) CE.saveAs(params.saveAs);
        CE.flush(params.logPath);
    } catch (err) {
        CE.log("ERROR: " + err.toString());
        if (params && params.logPath) CE.flush(params.logPath);
        throw err;
    }
})();