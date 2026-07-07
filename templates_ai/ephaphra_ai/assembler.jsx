#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"

(function () {
    var params = null;

    function isArray(v) {
        return v && v.constructor === Array;
    }

    function trimText(s) {
        return String(s).replace(/^\s+|\s+$/g, "");
    }

    function requireField(obj, field, where) {
        if (obj === undefined || obj === null || obj[field] === undefined || obj[field] === null) {
            throw new Error("missing field '" + field + "' at " + where);
        }
        return obj[field];
    }

    function propValueForDim(prop, v) {
        var cur = prop.value;
        if (cur instanceof Array) {
            if (cur.length === 2) return [v[0], v[1]];
            if (cur.length === 3) return [v[0], v[1], (v.length > 2 ? v[2] : 0)];
        }
        return v;
    }

    function getTextValue(layer) {
        try {
            return layer.property("ADBE Text Properties").property("ADBE Text Document").value.text;
        } catch (e) {
            return "";
        }
    }

    function findSourceLayer(srcComp, wantedName, wantedText, fallbackName) {
        var l = null;
        if (wantedName !== undefined && wantedName !== null) {
            l = CE.findLayer(srcComp, wantedName);
            if (l) return l;
            l = CE.findLayer(srcComp, trimText(wantedName));
            if (l) return l;
            for (var i = 1; i <= srcComp.numLayers; i++) {
                if (trimText(srcComp.layer(i).name) === trimText(wantedName)) return srcComp.layer(i);
            }
        }
        if (wantedText !== undefined && wantedText !== null) {
            for (var j = 1; j <= srcComp.numLayers; j++) {
                if (getTextValue(srcComp.layer(j)) === wantedText) return srcComp.layer(j);
            }
            for (var k = 1; k <= srcComp.numLayers; k++) {
                if (trimText(getTextValue(srcComp.layer(k))) === trimText(wantedText)) return srcComp.layer(k);
            }
        }
        if (fallbackName) {
            l = CE.findLayer(srcComp, fallbackName);
            if (l) return l;
        }
        return null;
    }

    function setEffectGlow(layer, rgba) {
        if (!rgba) return;
        CE.setEffectColor(layer, 2, "ADBE Drop Shadow-0001", rgba);
    }

    function setPositionKeys(layer, keys) {
        if (!keys || !keys.length) return;
        var p = layer.property("ADBE Transform Group").property("ADBE Position");
        CE.clearKeys(p);
        for (var i = 0; i < keys.length; i++) {
            p.setValueAtTime(keys[i].t, propValueForDim(p, keys[i].v));
        }
        for (var k = 0; k < keys.length; k++) {
            CE.setEase(p, k + 1, keys[k].easeIn, keys[k].easeOut);
        }
    }

    function setOpacityKeys(layer, keys) {
        if (!keys || !keys.length) return;
        var p = layer.property("ADBE Transform Group").property("ADBE Opacity");
        CE.clearKeys(p);
        for (var i = 0; i < keys.length; i++) {
            p.setValueAtTime(keys[i].t, keys[i].v);
        }
        for (var k = 0; k < keys.length; k++) {
            CE.setEase(p, k + 1, keys[k].easeIn, keys[k].easeOut);
        }
    }

    function setAnchor(layer, anchor) {
        if (!anchor) return;
        var p = layer.property("ADBE Transform Group").property("ADBE Anchor Point");
        p.setValue(propValueForDim(p, anchor));
    }

    function applyStyle(layer, style) {
        if (!style) return;
        var opts = {};
        if (style.fontSize) opts.fontSize = style.fontSize;
        if (style.font) opts.font = style.font;
        if (style.fillColor) opts.fillColor = style.fillColor;
        if (style.leading) opts.leading = style.leading;
        if (style.justification) opts.justification = style.justification;
        if (style.ranges) opts.ranges = style.ranges;
        var current = getTextValue(layer);
        CE.setText(layer, current, opts);
        if (style.glowColor) setEffectGlow(layer, style.glowColor);
        if (style.blend !== undefined && style.blend !== null) {
            try { layer.blendingMode = style.blend; } catch (eBlend) { CE.log("WARN blend style: " + eBlend.toString()); }
        }
    }

    function buildExactElement(srcComp, destComp, page, el, pageIndex, elementIndex, masterName) {
        var txt = requireField(el, "text", "pages[" + pageIndex + "].elements[" + elementIndex + "]");
        if (trimText(txt).length === 0) throw new Error("empty text at pages[" + pageIndex + "].elements[" + elementIndex + "]");
        var tin = requireField(el, "in", "pages[" + pageIndex + "].elements[" + elementIndex + "]");
        var tout = requireField(el, "out", "pages[" + pageIndex + "].elements[" + elementIndex + "]");
        var src = findSourceLayer(srcComp, el.sourceLayer, txt, masterName);
        if (!src) throw new Error("source layer not found for element text '" + txt + "'");
        var layer = CE.copyLayerTo(src, destComp, "cap_p" + pageIndex + "_e" + elementIndex + "_" + txt);
        layer.motionBlur = true;
        CE.retime(layer, tin, tout);
        CE.setText(layer, txt, null);
        if (el.style) applyStyle(layer, el.style);
        if (el.blend !== undefined && el.blend !== null) {
            try { layer.blendingMode = el.blend; } catch (eBlend) { CE.log("WARN blend element: " + eBlend.toString()); }
        }
        if (el.anchor) setAnchor(layer, el.anchor);
        if (el.positionKeys) setPositionKeys(layer, el.positionKeys);
        if (el.opacityKeys) setOpacityKeys(layer, el.opacityKeys);
        CE.log("page " + pageIndex + " element " + elementIndex + " text=" + txt + " in=" + tin + " out=" + tout);
        return layer;
    }

    function splitWords(s) {
        var a = trimText(s).split(/\s+/);
        var out = [];
        for (var i = 0; i < a.length; i++) if (a[i] !== "") out.push(a[i]);
        return out;
    }

    function chooseTemplateName(styleType) {
        if (styleType === "big") return "video";
        if (styleType === "yellow") return "namma";
        return "indha ";
    }

    function styleFor(styleType) {
        if (styleType === "big") {
            return {
                font: "SFProDisplay-Heavy",
                fontSize: 171,
                fillColor: [1, 1, 1],
                leading: 82,
                glowColor: [1, 1, 1, 1],
                blend: 5233
            };
        }
        if (styleType === "yellow") {
            return {
                font: "SFProDisplay-Heavy",
                fontSize: 107,
                fillColor: [1, 0.639, 0.18],
                leading: 82,
                glowColor: [1, 0.643, 0.192, 1],
                blend: 5212
            };
        }
        return {
            font: "SFProDisplay-Heavy",
            fontSize: 107,
            fillColor: [1, 1, 1],
            leading: 82,
            glowColor: [1, 1, 1, 1],
            blend: 5233
        };
    }

    function setEntrance(layer, t, outT, finalPos) {
        var posProp = layer.property("ADBE Transform Group").property("ADBE Position");
        var opProp = layer.property("ADBE Transform Group").property("ADBE Opacity");
        CE.clearKeys(posProp);
        CE.clearKeys(opProp);
        posProp.setValueAtTime(t, propValueForDim(posProp, [finalPos[0], finalPos[1] + 112, 0]));
        posProp.setValueAtTime(t + 0.76, propValueForDim(posProp, [finalPos[0], finalPos[1], 0]));
        CE.setEase(posProp, 1, 33, 33);
        CE.setEase(posProp, 2, 100, 33);
        opProp.setValueAtTime(t, 0);
        opProp.setValueAtTime(t + 0.76, 100);
        CE.setEase(opProp, 1, 33, 33);
        CE.setEase(opProp, 2, 100, 33);
        layer.inPoint = t;
        layer.outPoint = outT;
    }

    function buildGenericPage(srcComp, destComp, page, pageIndex, masterName) {
        var raw = requireField(page, "text", "pages[" + pageIndex + "]");
        if (trimText(raw).length === 0) throw new Error("empty text at pages[" + pageIndex + "]");
        var pin = requireField(page, "in", "pages[" + pageIndex + "]");
        var pout = requireField(page, "out", "pages[" + pageIndex + "]");
        var parsed = CE.parseMarkers(raw);
        var clean = parsed.clean;
        var words = splitWords(clean);
        if (words.length === 0) throw new Error("page yields no words at pages[" + pageIndex + "]");
        if (words.length > 5) CE.log("WARN page " + pageIndex + " has " + words.length + " words; original conservative maximum is 5");

        var emphWordIndex = 1;
        if (parsed.ranges && parsed.ranges.length) {
            var chars = 0;
            for (var wi = 0; wi < words.length; wi++) {
                var start = clean.indexOf(words[wi], chars);
                var end = start + words[wi].length;
                chars = end;
                if (start >= parsed.ranges[0].start && end <= parsed.ranges[0].end) {
                    emphWordIndex = wi;
                    break;
                }
            }
        }
        if (emphWordIndex < 0 || emphWordIndex >= words.length) emphWordIndex = Math.min(1, words.length - 1);

        var rows = [];
        var r1 = [];
        for (var a = 0; a < emphWordIndex; a++) r1.push({ text: words[a], styleType: "base" });
        if (r1.length === 0) r1.push({ text: words[0], styleType: "base" });
        rows.push(r1);

        rows.push([{ text: words[emphWordIndex], styleType: "big" }]);

        var r3 = [];
        for (var b = emphWordIndex + 1; b < words.length; b++) r3.push({ text: words[b], styleType: "yellow" });
        if (r3.length) rows.push(r3);

        var rowY = [1080, 1200, 1289, 1378];
        var lockupX = 265;
        var maxW = Math.min(900, destComp.width - 120);
        var wordCounter = 0;

        for (var r = 0; r < rows.length; r++) {
            var layerRow = [];
            var sizes = [];
            for (var c = 0; c < rows[r].length; c++) {
                var token = rows[r][c];
                var srcName = chooseTemplateName(token.styleType);
                var src = findSourceLayer(srcComp, srcName, null, masterName);
                if (!src) throw new Error("source layer not found for generic style " + token.styleType);
                var lyr = CE.copyLayerTo(src, destComp, "cap_p" + pageIndex + "_w" + wordCounter + "_" + token.text);
                lyr.motionBlur = true;
                setAnchor(lyr, [0, 0, 0]);
                CE.setText(lyr, token.text, styleFor(token.styleType));
                applyStyle(lyr, styleFor(token.styleType));
                layerRow.push(lyr);
                sizes.push(token.styleType === "big" ? 171 : 107);
                wordCounter++;
            }

            CE.fitRow(layerRow, [], sizes, maxW, 28);

            var total = 0;
            var widths = [];
            for (var m = 0; m < layerRow.length; m++) {
                var rect = CE.measure(layerRow[m], pin + 0.05);
                widths.push(rect.width);
                total += rect.width;
            }
            total += 28 * (layerRow.length - 1);
            var x = lockupX - total / 2;

            for (var n = 0; n < layerRow.length; n++) {
                var rr = CE.measure(layerRow[n], pin + 0.05);
                var finalPos = [x - rr.left, rowY[r], 0];
                var startT = pin + n * 0.48 + (r === 1 ? 0.2 : (r > 1 ? 0.56 : 0));
                var elementOut = Math.min(startT + 3.96, pout);
                if (elementOut <= startT + 0.8) elementOut = pout;
                setEntrance(layerRow[n], startT, elementOut, finalPos);
                x += rr.width + 28;
                CE.log("page " + pageIndex + " generic word " + n + " text=" + getTextValue(layerRow[n]));
            }
        }
    }

    function buildPage(srcComp, destComp, page, pageIndex, masterName) {
        var pageText = requireField(page, "text", "pages[" + pageIndex + "]");
        if (trimText(pageText).length === 0) throw new Error("empty page text at pages[" + pageIndex + "]");
        if (page.elements && page.elements.length) {
            for (var i = 0; i < page.elements.length; i++) {
                buildExactElement(srcComp, destComp, page, page.elements[i], pageIndex, i, masterName);
            }
        } else {
            buildGenericPage(srcComp, destComp, page, pageIndex, masterName);
        }
    }

    try {
        params = CE.readJSON("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/ephaphra_ai/params.json");
        if (!params) throw new Error("/Users/mugilansakthivel/Developer/learning/caption-engine/templates_ai/ephaphra_ai/params.json did not produce params");
        var mode = requireField(params, "mode", "params");
        var pagesPath = requireField(params, "pagesPath", "params");
        var srcCompName = requireField(params, "srcComp", "params");
        var outCompName = requireField(params, "outComp", "params");
        var masterName = params.masterLayer;

        CE.log("mode=" + mode);
        app.beginUndoGroup("caption template build");

        var srcComp = CE.findComp(srcCompName);
        if (!srcComp && mode !== "inplace" && params.sourceAep) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eClose) {}
            app.open(new File(params.sourceAep));
            srcComp = CE.findComp(srcCompName);
        }
        if (!srcComp) throw new Error("source comp not found: " + srcCompName);

        var pagesDoc = CE.readJSON(pagesPath);
        if (!pagesDoc) throw new Error("pages file is empty");
        var pages = requireField(pagesDoc, "pages", "pages document");
        if (!pages.length) throw new Error("pages document has no pages");

        var comp = null;
        if (mode === "selftest") {
            comp = CE.newComp(outCompName, srcComp.width, srcComp.height, srcComp.frameRate, srcComp.duration);
            comp.motionBlur = true;
            var bg = CE.addSolid(comp, [0, 0, 0], "BG");
            bg.moveToEnd();
        } else if (mode === "video") {
            var dur = (params.video && params.video.duration) ? params.video.duration : srcComp.duration;
            var fps = (params.video && params.video.fps) ? params.video.fps : srcComp.frameRate;
            comp = CE.newComp(outCompName, srcComp.width, srcComp.height, fps, dur);
            comp.motionBlur = true;
            if (!params.video) throw new Error("missing field 'video' at params for video mode");
            var vpath = requireField(params.video, "path", "params.video");
            var footage = CE.importFootage(vpath);
            var vid = CE.addVideo(comp, footage, params.video.srcWidth || params.video.width || srcComp.width);
            vid.moveToEnd();
        } else if (mode === "inplace") {
            comp = CE.findComp(outCompName);
            if (!comp) throw new Error("inplace output comp not found: " + outCompName);
            comp.motionBlur = true;
        } else {
            throw new Error("unknown mode: " + mode);
        }

        CE.log("building comp=" + comp.name + " pages=" + pages.length);

        for (var p = 0; p < pages.length; p++) {
            buildPage(srcComp, comp, pages[p], p, masterName);
        }

        app.endUndoGroup();

        if (mode !== "inplace") {
            if (!params.saveAs) throw new Error("missing field 'saveAs' at params");
            CE.saveAs(params.saveAs);
        }

        CE.log("OK");
        CE.flush(params.logPath);
    } catch (err) {
        try { app.endUndoGroup(); } catch (eUndo) {}
        CE.log("ERROR: " + err.toString());
        if (params && params.logPath) CE.flush(params.logPath);
    }
})();