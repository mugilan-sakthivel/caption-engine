#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"

(function () {
    var params = null;

    function fail(msg) { throw new Error(msg); }

    function arr3(a, fallbackZ) {
        if (!a || a.length < 2) fail("position/scale array missing values");
        if (a.length === 2) return [a[0], a[1], fallbackZ || 0];
        return [a[0], a[1], a[2]];
    }

    function maxOut(pages) {
        var m = 0;
        for (var i = 0; i < pages.length; i++) {
            if (typeof pages[i].out !== "number") fail("page " + i + " missing numeric out");
            if (pages[i].out > m) m = pages[i].out;
            if (pages[i].elements) {
                for (var j = 0; j < pages[i].elements.length; j++) {
                    if (typeof pages[i].elements[j].out === "number" && pages[i].elements[j].out > m) m = pages[i].elements[j].out;
                }
            }
        }
        return m;
    }

    function validatePages(doc) {
        if (!doc) fail("pages document missing");
        if (!doc.pages || !(doc.pages instanceof Array)) fail("pages document missing field: pages[]");
        for (var i = 0; i < doc.pages.length; i++) {
            var p = doc.pages[i];
            if (typeof p["in"] !== "number") fail("page " + i + " missing numeric field: in");
            if (typeof p.out !== "number") fail("page " + i + " missing numeric field: out");
            if (!p.elements || !(p.elements instanceof Array) || p.elements.length === 0) fail("page " + i + " missing nonempty field: elements[]");
            for (var j = 0; j < p.elements.length; j++) {
                var e = p.elements[j];
                if (!e.masterName) fail("page " + i + " element " + j + " missing field: masterName");
                if (e.text === undefined || e.text === null || e.text === "") fail("page " + i + " element " + j + " empty/missing field: text");
                if (typeof e["in"] !== "number") fail("page " + i + " element " + j + " missing numeric field: in");
                if (typeof e.out !== "number") fail("page " + i + " element " + j + " missing numeric field: out");
                if (!e.position) fail("page " + i + " element " + j + " missing field: position");
                if (!e.scale) fail("page " + i + " element " + j + " missing field: scale");
            }
        }
        return doc.pages;
    }

    function getAllElements(pages) {
        var all = [];
        for (var i = 0; i < pages.length; i++) {
            CE.log("page " + i + " in=" + pages[i]["in"] + " out=" + pages[i].out + " elements=" + pages[i].elements.length);
            for (var j = 0; j < pages[i].elements.length; j++) {
                var e = pages[i].elements[j];
                e._pageIndex = i;
                all.push(e);
            }
        }
        all.sort(function (a, b) {
            var as = (typeof a.stackIndex === "number") ? a.stackIndex : 9999;
            var bs = (typeof b.stackIndex === "number") ? b.stackIndex : 9999;
            return bs - as;
        });
        return all;
    }

    function applyText(layer, rawText, e) {
        var parsed = CE.parseMarkers(rawText);
        var ranges = [];
        if (parsed.ranges && parsed.ranges.length) {
            for (var i = 0; i < parsed.ranges.length; i++) {
                ranges.push({
                    start: parsed.ranges[i].start,
                    end: parsed.ranges[i].end,
                    font: "CreatoDisplay-Bold"
                });
            }
        }
        CE.setText(layer, parsed.clean, { ranges: ranges });
    }

    // Re-key the copied master's reveal sweep to the element's own timing.
    // Copied animator keys ride along with retime at the MASTER's original
    // offsets; without re-keying, sweeps/exits misfire on pages whose duration
    // differs from the master's. e.reveal = {start, end, endValue} in comp time.
    function findRevealProp(lyr) {
        var tp = lyr.property("ADBE Text Properties");
        if (!tp) return null;
        var anims = tp.property("ADBE Text Animators");
        if (!anims) return null;
        for (var a = 1; a <= anims.numProperties; a++) {
            var sels = anims.property(a).property("ADBE Text Selectors");
            if (!sels) continue;
            for (var s = 1; s <= sels.numProperties; s++) {
                var st = sels.property(s).property("ADBE Text Index Start");
                if (st && st.numKeys > 0) return st;
                var pct = sels.property(s).property("ADBE Text Percent Start");
                if (pct && pct.numKeys > 0) return pct;
            }
        }
        return null;
    }

    function applyReveal(lyr, e) {
        if (!e.reveal || typeof e.reveal.start !== "number" || typeof e.reveal.end !== "number") return;
        var prop = findRevealProp(lyr);
        if (!prop) { CE.log("WARN no keyed reveal animator on " + lyr.name + " — master sweep kept"); return; }
        var endValue = (typeof e.reveal.endValue === "number") ? e.reveal.endValue : prop.keyValue(prop.numKeys);
        // transplant the master's exact velocity curve — the editor's "fast
        // first, slow last" lives in these ease values, not in the key times
        var n = prop.numKeys;
        var e1i = prop.keyInTemporalEase(1), e1o = prop.keyOutTemporalEase(1);
        var e2i = prop.keyInTemporalEase(n), e2o = prop.keyOutTemporalEase(n);
        CE.clearKeys(prop);
        var k1 = prop.addKey(e.reveal.start); prop.setValueAtKey(k1, 0);
        var k2 = prop.addKey(e.reveal.end);   prop.setValueAtKey(k2, endValue);
        try {
            prop.setTemporalEaseAtKey(k1, e1i, e1o);
            prop.setTemporalEaseAtKey(k2, e2i, e2o);
        } catch (eEase) { CE.setEase(prop, k1, 17, 17); CE.setEase(prop, k2, 17, 17); }
    }

    // Exit keyframes (effect Transform fades/drops) are hand-placed relative to
    // the MASTER page's end. After retime they sit at fixed offsets from layer
    // START, so on a longer page the exit fires mid-page. Re-anchor them to the
    // element's own out. Only when the page is LONGER (delta > 0): on shorter
    // pages the exit trims off and the style hard-cuts, matching the source.
    function anchorExitKeys(lyr, srcLayer, e) {
        var masterSpan = srcLayer.outPoint - srcLayer.inPoint;
        var delta = (e.out - e["in"]) - masterSpan;
        if (delta <= 0.01) return;
        var fx = lyr.property("ADBE Effect Parade");
        if (!fx) return;
        var cutoff = e["in"] + masterSpan * 0.5;
        for (var i = 1; i <= fx.numProperties; i++) {
            var ef = fx.property(i);
            if (!ef) continue;
            for (var j = 1; j <= ef.numProperties; j++) {
                var pr = ef.property(j);
                if (!pr || pr.propertyType !== PropertyType.PROPERTY || pr.numKeys < 1) continue;
                var moved = [];
                for (var k = pr.numKeys; k >= 1; k--) {
                    if (pr.keyTime(k) <= cutoff) continue;
                    moved.unshift({
                        t: pr.keyTime(k) + delta,
                        v: pr.keyValue(k),
                        ei: pr.keyInTemporalEase(k),
                        eo: pr.keyOutTemporalEase(k)
                    });
                    pr.removeKey(k);
                }
                for (var m = 0; m < moved.length; m++) {
                    var nk = pr.addKey(moved[m].t);
                    pr.setValueAtKey(nk, moved[m].v);
                    try { pr.setTemporalEaseAtKey(nk, moved[m].ei, moved[m].eo); } catch (eE2) {}
                }
                if (moved.length) CE.log("exit re-anchored: " + lyr.name + " / " + ef.name + "." + pr.name + " +" + Math.round(delta * 100) / 100 + "s");
            }
        }
    }

    function boundsFor(layer, t) {
        var r = CE.measure(layer, t);
        var tr = layer.property("ADBE Transform Group");
        var p = tr.property("ADBE Position").value;
        var s = tr.property("ADBE Scale").value;
        var sx = s[0] / 100.0;
        var sy = s[1] / 100.0;
        return {
            left: p[0] + r.left * sx,
            top: p[1] + r.top * sy,
            right: p[0] + (r.left + r.width) * sx,
            bottom: p[1] + (r.top + r.height) * sy,
            width: r.width * sx,
            height: r.height * sy
        };
    }

    function selfCheckAndWarn(comp, layers, mode) {
        for (var i = 0; i < layers.length; i++) {
            var li = layers[i];
            var t = Math.max(li.inPoint + 0.05, li.inPoint);
            var b = boundsFor(li, t);
            if (b.left < 0 || b.right > comp.width || b.top < 0 || b.bottom > comp.height) {
                CE.log("WARN bounds: " + li.name + " [" + Math.round(b.left) + "," + Math.round(b.top) + "," + Math.round(b.right) + "," + Math.round(b.bottom) + "]");
                if (mode === "video" || mode === "inplace") {
                    var maxW = comp.width - 160;
                    if (b.width > maxW) {
                        var f = maxW / b.width;
                        var sc = li.property("ADBE Transform Group").property("ADBE Scale");
                        var sv = sc.value;
                        sc.setValue([sv[0] * f, sv[1] * f, sv[2]]);
                        CE.log("WARN shrink applied to " + li.name);
                    }
                    // shift back into frame: fitting text must never hang off an edge
                    try {
                        var b2 = boundsFor(li, t);
                        var mgn = 40, dx = 0, dy = 0;
                        if (b2.right > comp.width - mgn) dx = (comp.width - mgn) - b2.right;
                        if (b2.left + dx < mgn) dx = mgn - b2.left;
                        if (b2.bottom > comp.height - mgn) dy = (comp.height - mgn) - b2.bottom;
                        if (b2.top + dy < mgn) dy = mgn - b2.top;
                        if (dx !== 0 || dy !== 0) {
                            var posP = li.property("ADBE Transform Group").property("ADBE Position");
                            var pv = posP.value;
                            posP.setValue([pv[0] + dx, pv[1] + dy, pv[2]]);
                            CE.log("WARN shifted into frame: " + li.name + " dx=" + Math.round(dx) + " dy=" + Math.round(dy));
                        }
                    } catch (eShift) { CE.log("WARN shift-into-frame failed on " + li.name); }
                }
            }
            for (var j = i + 1; j < layers.length; j++) {
                var lj = layers[j];
                if (!(li.inPoint < lj.outPoint && lj.inPoint < li.outPoint)) continue;
                var tt = Math.max(li.inPoint, lj.inPoint) + 0.05;
                var bi = boundsFor(li, tt);
                var bj = boundsFor(lj, tt);
                var overlap = !(bi.right < bj.left || bj.right < bi.left || bi.bottom < bj.top || bj.bottom < bi.top);
                if (overlap) {
                    CE.log("WARN overlap: " + li.name + " with " + lj.name);
                }
            }
        }
    }

    function buildCaptions(comp, srcComp, pages, mode) {
        comp.motionBlur = true;
        var elements = getAllElements(pages);
        var built = [];
        for (var i = 0; i < elements.length; i++) {
            var e = elements[i];
            var srcLayer = CE.findLayer(srcComp, e.masterName);
            if (!srcLayer) fail("master layer not found in srcComp: " + e.masterName);
            var lyr = CE.copyLayerTo(srcLayer, comp, "CAP_p" + e._pageIndex + "_" + i + "_" + e.masterName);
            lyr.motionBlur = true;

            CE.retime(lyr, e["in"], e.out);
            applyText(lyr, e.text, e);
            applyReveal(lyr, e);
            anchorExitKeys(lyr, srcLayer, e);

            var pos = lyr.property("ADBE Transform Group").property("ADBE Position");
            pos.setValue(arr3(e.position, 0));

            var sc = lyr.property("ADBE Transform Group").property("ADBE Scale");
            sc.setValue(arr3(e.scale, 100));

            built.push(lyr);
            CE.log("built " + lyr.name + " text=\"" + e.text + "\"");
        }

        if (mode === "video") {
            var scrim = comp.layers.addSolid([0, 0, 0], "caption readability scrim", comp.width, comp.height, 1, comp.duration);
            scrim.property("ADBE Transform Group").property("ADBE Opacity").setValue(35);
            scrim.moveToEnd();
            CE.log("video mode scrim added");
        }

        selfCheckAndWarn(comp, built, mode);
    }

    function main() {
        params = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/viral_new/params.json");
        if (!params.mode) fail("params missing field: mode");
        if (!params.pagesPath) fail("params missing field: pagesPath");
        if (!params.srcComp) fail("params missing field: srcComp");
        if (!params.outComp) fail("params missing field: outComp");

        var srcComp = CE.findComp(params.srcComp);
        if (!srcComp && params.mode !== "inplace" && params.sourceAep) {
            app.open(new File(params.sourceAep));
            srcComp = CE.findComp(params.srcComp);
        }
        if (!srcComp) fail("srcComp not found: " + params.srcComp);

        var doc = CE.readJSON(params.pagesPath);
        var pages = validatePages(doc);
        var dur = Math.max(srcComp.duration, maxOut(pages));

        var comp = null;
        if (params.mode === "selftest") {
            comp = CE.newComp(params.outComp, srcComp.width, srcComp.height, srcComp.frameRate, dur);
            comp.motionBlur = true;
            var bg = CE.addSolid(comp, [0, 0, 0], "BG");
            bg.moveToEnd();
            CE.log("selftest comp created");
        } else if (params.mode === "video") {
            if (!params.video || !params.video.path) fail("video mode missing params.video.path");
            var vw = params.video.width || srcComp.width;
            var vh = params.video.height || srcComp.height;
            var fps = params.video.fps || srcComp.frameRate;
            var vd = params.video.duration || dur;
            comp = CE.newComp(params.outComp, vw, vh, fps, vd);
            comp.motionBlur = true;
            var footage = CE.importFootage(params.video.path);
            CE.addVideo(comp, footage, params.video.srcWidth || params.video.width || srcComp.width);
            CE.log("video comp created");
        } else if (params.mode === "inplace") {
            comp = CE.findComp(params.outComp);
            if (!comp) fail("inplace outComp not found: " + params.outComp);
            comp.motionBlur = true;
            CE.log("inplace comp found");
        } else {
            fail("unknown mode: " + params.mode);
        }

        buildCaptions(comp, srcComp, pages, params.mode);

        CE.log("OK");
        if (params.mode !== "inplace" && params.saveAs) CE.saveAs(params.saveAs);
        CE.flush(params.logPath);
    }

    try {
        main();
    } catch (err) {
        try {
            CE.log("ERROR: " + err.toString());
            if (params && params.logPath) CE.flush(params.logPath);
        } catch (e2) {}
    }
})();