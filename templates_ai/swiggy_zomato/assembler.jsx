#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"

(function () {
    var params = null;

    function req(o, k, where) {
        if (!o || o[k] === undefined || o[k] === null) throw new Error("missing field " + where + "." + k);
        return o[k];
    }

    function maxOut(doc) {
        var m = 0;
        for (var i = 0; i < doc.pages.length; i++) {
            var p = doc.pages[i];
            if (p.out !== undefined && p.out > m) m = p.out;
            if (p.elements) {
                for (var j = 0; j < p.elements.length; j++) if (p.elements[j].out > m) m = p.elements[j].out;
            }
        }
        return Math.max(m, 1);
    }

    function findOffsetProp(layer, animatorIndex) {
        try {
            var tp = layer.property("ADBE Text Properties");
            var anims = tp.property("ADBE Text Animators");
            if (!anims) return null;
            var anim = anims.property(animatorIndex || 1);
            if (!anim) return null;
            var sels = anim.property("ADBE Text Selectors");
            if (!sels) return null;
            var sel = sels.property(1);
            if (!sel) return null;
            return sel.property("ADBE Text Percent Offset");
        } catch (e) {
            CE.log("WARN findOffsetProp: " + e.toString());
            return null;
        }
    }

    function rekeyReveal(layer, el) {
        if (el.revealStart === undefined || el.revealEnd === undefined) return;
        var off = findOffsetProp(layer, el.animatorIndex || 1);
        if (!off) {
            CE.log("WARN no reveal offset prop for " + el.id);
            return;
        }
        CE.clearKeys(off);
        off.setValueAtTime(el.revealStart, -100);
        off.setValueAtTime(el.revealEnd, 100);
        CE.setEase(off, 1, 17, 17);
        CE.setEase(off, 2, 17, 17);
    }

    function setLayerText(layer, el) {
        var opts = {};
        if (el.fontSize) opts.fontSize = el.fontSize;
        if (el.font) opts.font = el.font;
        if (el.fillColor) opts.fillColor = el.fillColor;
        if (el.leading) opts.leading = el.leading;
        if (el.ranges) opts.ranges = el.ranges;
        CE.setText(layer, el.text, opts);
    }

    function applyTransform(layer, el) {
        var tr = layer.property("ADBE Transform Group");
        if (el.position) tr.property("ADBE Position").setValue(el.position);
        if (el.scale) tr.property("ADBE Scale").setValue(el.scale);
        if (el.opacity !== undefined) tr.property("ADBE Opacity").setValue(el.opacity);
    }

    function copyParents(srcComp, outComp, doc) {
        var map = {};
        if (!doc.parents) return map;
        for (var i = 0; i < doc.parents.length; i++) {
            var pn = req(doc.parents[i], "name", "parents[" + i + "]");
            if (map[pn]) continue;
            var src = CE.findLayer(srcComp, pn);
            if (!src) throw new Error("missing parent/master layer in srcComp: " + pn);
            var cp = CE.copyLayerTo(src, outComp, pn);
            if (doc.parents[i].in !== undefined && doc.parents[i].out !== undefined) CE.retime(cp, doc.parents[i].in, doc.parents[i].out);
            map[pn] = cp;
            CE.log("copied parent " + pn);
        }
        return map;
    }

    function flattenElements(doc) {
        req(doc, "pages", "document");
        var arr = [];
        for (var i = 0; i < doc.pages.length; i++) {
            var p = doc.pages[i];
            req(p, "elements", "pages[" + i + "]");
            for (var j = 0; j < p.elements.length; j++) {
                var el = p.elements[j];
                req(el, "id", "pages[" + i + "].elements[" + j + "]");
                req(el, "text", "pages[" + i + "].elements[" + j + "]");
                if (el.text === "") throw new Error("empty text for element " + el.id);
                req(el, "masterName", "pages[" + i + "].elements[" + j + "]");
                req(el, "in", "pages[" + i + "].elements[" + j + "]");
                req(el, "out", "pages[" + i + "].elements[" + j + "]");
                if (el.out <= el.in) throw new Error("bad timing for element " + el.id);
                if (el.originalIndex === undefined) el.originalIndex = 9999 - arr.length;
                arr.push(el);
            }
        }
        arr.sort(function (a, b) { return b.originalIndex - a.originalIndex; });
        return arr;
    }

    function fitAndCheck(layer, el, comp) {
        try {
            var t = Math.max(el.in + 0.05, el.revealEnd ? el.revealEnd + 0.05 : el.in + 0.05);
            if (t > el.out - 0.02) t = (el.in + el.out) / 2;
            var r = CE.measure(layer, t);
            var tr = layer.property("ADBE Transform Group");
            var sc = tr.property("ADBE Scale").value;
            var visibleW = r.width * sc[0] / 100.0;
            var maxW = 1000;
            if (visibleW > maxW) {
                var f = maxW / visibleW;
                tr.property("ADBE Scale").setValue([sc[0] * f, sc[1] * f, sc.length > 2 ? sc[2] : 100]);
                CE.log("WARN shrink " + el.id + " visibleW=" + visibleW);
                r = CE.measure(layer, t);
                sc = tr.property("ADBE Scale").value;
            }
            if (!layer.parent) {
                var pos = tr.property("ADBE Position").value;
                var left = pos[0] + r.left * sc[0] / 100.0;
                var right = left + r.width * sc[0] / 100.0;
                var top = pos[1] + r.top * sc[1] / 100.0;
                var bottom = top + r.height * sc[1] / 100.0;
                if (left < 0 || right > comp.width || top < 0 || bottom > comp.height) {
                    CE.log("WARN bounds " + el.id + " rect=[" + left + "," + top + "," + right + "," + bottom + "]");
                    var nx = pos[0], ny = pos[1];
                    if (left < 0) nx += -left + 10;
                    if (right > comp.width) nx -= (right - comp.width + 10);
                    if (top < 0) ny += -top + 10;
                    if (bottom > comp.height) ny -= (bottom - comp.height + 10);
                    tr.property("ADBE Position").setValue([nx, ny, pos.length > 2 ? pos[2] : 0]);
                }
            }
        } catch (e) {
            CE.log("WARN fit/check failed for " + el.id + ": " + e.toString());
        }
    }

    function buildCaptions(srcComp, outComp, doc) {
        var parentMap = copyParents(srcComp, outComp, doc);
        var elements = flattenElements(doc);
        for (var i = 0; i < elements.length; i++) {
            var el = elements[i];
            CE.log("page element " + (i + 1) + "/" + elements.length + " " + el.id);
            var src = CE.findLayer(srcComp, el.masterName);
            if (!src) throw new Error("missing master layer in srcComp: " + el.masterName);
            var lyr = CE.copyLayerTo(src, outComp, el.id);
            try { lyr.moveToBeginning(); } catch (eMove) {}
            if (el.parentName) {
                var pp = parentMap[el.parentName];
                if (!pp) throw new Error("missing copied parent " + el.parentName + " for " + el.id);
                lyr.parent = pp;
            }
            CE.retime(lyr, el.in, el.out);
            setLayerText(lyr, el);
            applyTransform(lyr, el);
            rekeyReveal(lyr, el);
            fitAndCheck(lyr, el, outComp);
        }
    }

    function addVideoScrim(comp) {
        var scrim = CE.addSolid(comp, [0, 0, 0], "Caption Contrast Scrim");
        scrim.property("ADBE Transform Group").property("ADBE Opacity").setValue(25);
        try { scrim.moveToBeginning(); } catch (e) {}
        return scrim;
    }

    try {
        params = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/swiggy_zomato/params.json");
        req(params, "mode", "params");
        req(params, "pagesPath", "params");
        req(params, "srcComp", "params");
        req(params, "outComp", "params");

        if (params.mode !== "inplace" && params.sourceAep) {
            try { app.open(new File(params.sourceAep)); } catch (eOpen) { CE.log("WARN open sourceAep: " + eOpen.toString()); }
        }

        var doc = CE.readJSON(params.pagesPath);
        var srcComp = CE.findComp(params.srcComp);
        if (!srcComp) throw new Error("srcComp not found: " + params.srcComp);

        var dur = maxOut(doc);
        var outComp = null;

        if (params.mode === "selftest") {
            outComp = CE.newComp(params.outComp, srcComp.width, srcComp.height, srcComp.frameRate, Math.max(dur, srcComp.duration));
            outComp.motionBlur = false;
            var bg = CE.addSolid(outComp, [0, 0, 0], "BG");
            try { bg.moveToEnd(); } catch (eBg) {}
        } else if (params.mode === "video") {
            var v = req(params, "video", "params");
            var vd = v.duration || dur;
            outComp = CE.newComp(params.outComp, 1080, 1920, v.fps || 60, Math.max(vd, dur));
            outComp.motionBlur = false;
            var footage = CE.importFootage(req(v, "path", "params.video"));
            var vid = CE.addVideo(outComp, footage, v.srcWidth || v.width || 1080);
            try { vid.moveToEnd(); } catch (eVid) {}
            addVideoScrim(outComp);
        } else if (params.mode === "inplace") {
            outComp = CE.findComp(params.outComp);
            if (!outComp) throw new Error("outComp not found for inplace: " + params.outComp);
        } else {
            throw new Error("unknown mode: " + params.mode);
        }

        buildCaptions(srcComp, outComp, doc);

        CE.log("OK");
        if (params.mode !== "inplace" && params.saveAs) CE.saveAs(params.saveAs);
        CE.flush(params.logPath);
    } catch (err) {
        CE.log("ERROR: " + err.toString());
        if (params && params.logPath) CE.flush(params.logPath);
    }
})();