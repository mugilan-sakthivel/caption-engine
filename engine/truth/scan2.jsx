// R1 — extended AE ground-truth scanner (design §10.0, §3.1).
//
// Reads engine/truth/scan2_params.json:
//   { "aep": "/path.aep", "comp": "comp name", "out": "/path/scan2.json",
//     "samplesPerSpan": 60, "maxSamplesPerProp": 3000 }
//
// What this fixes over engine/scan_template.jsx (the old scanner):
//   1. keyframe INTERPOLATION TYPES per key side — the authority for §3.1,
//      never inferred from speed (AE prints spd=0 for eased keys too).
//   2. FULL-FLOAT ease speed and influence. The old scanner rounded both to
//      integers, which printed a real influence of 0.4 as `inf=0` — a value AE
//      cannot even author (minimum 0.1), so the fact was destroyed, not rounded.
//   3. SPATIAL tangents + roving on spatial properties.
//   4. valueAtTime INTERIOR samples per keyed track — the only oracle that can
//      say whether the curve BETWEEN two keys is AE's curve.
//   5. ADBE Text More Options (anchor grouping / grouping alignment), which the
//      old scanner never dumped at all, so R2 had to hardcode a guess.
//   6. NO 10-key truncation (attention L14/L15 hit the old cap).
//   7. Layer classification for the caption-only render (design §Scope).
//   8. Font resolution: what AE ACTUALLY resolved each requested face to, so a
//      silent substitution is recorded instead of shipped as truth.
//
// Output is JSON, and the ExtendScript engine has no JSON object, so this file
// carries its own serializer. Numbers are emitted at full precision.

var PARAMS = (function () {
    var f = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth/scan2_params.json");
    f.open("r"); var d = eval("(" + f.read() + ")"); f.close(); return d;
})();

var SAMPLES_PER_SPAN = PARAMS.samplesPerSpan || 60;
/* The window the property currently being dumped is alive in, set per layer.
   An EXPRESSION-driven property with no keyframes is still animated — swiggy
   carries 48 of them on caption layers (ADBE Ramp start/end = toComp(value))
   and attention L2's Character Offset is wiggle(4,40), which the old scan
   reported as the static value 29.28. Sampling only keyed tracks would record
   every one of those as a constant. */
var CUR_IN = 0, CUR_OUT = 0, CUR_FPS = 25;
var MAX_SAMPLES = PARAMS.maxSamplesPerProp || 3000;
var NOTES = [];
function note(m) { NOTES.push("" + m); }

/* ——— JSON serializer (ExtendScript has none) ——— */
function jstr(s) {
    var out = '"', c;
    for (var i = 0; i < s.length; i++) {
        c = s.charAt(i);
        var code = s.charCodeAt(i);
        if (c === '"') out += '\\"';
        else if (c === "\\") out += "\\\\";
        else if (c === "\n") out += "\\n";
        else if (c === "\r") out += "\\r";
        else if (c === "\t") out += "\\t";
        else if (code < 0x20 || code > 0x7e) {
            var h = code.toString(16);
            while (h.length < 4) h = "0" + h;
            out += "\\u" + h;
        } else out += c;
    }
    return out + '"';
}
function jnum(n) {
    if (n === null || n === undefined) return "null";
    if (isNaN(n)) return '"NaN"';
    if (!isFinite(n)) return n > 0 ? '"Infinity"' : '"-Infinity"';
    // full precision; ExtendScript's String() gives ~15 significant digits
    return "" + n;
}
function J(v) {
    if (v === null || v === undefined) return "null";
    var t = typeof v;
    if (t === "number") return jnum(v);
    if (t === "boolean") return v ? "true" : "false";
    if (t === "string") return jstr(v);
    if (v instanceof Array) {
        var a = [];
        for (var i = 0; i < v.length; i++) a.push(J(v[i]));
        return "[" + a.join(",") + "]";
    }
    var o = [];
    for (var k in v) {
        if (!v.hasOwnProperty(k)) continue;
        if (v[k] === undefined) continue;
        o.push(jstr(k) + ":" + J(v[k]));
    }
    return "{" + o.join(",") + "}";
}

/* ——— helpers ——— */
function vec(v) {
    if (v instanceof Array) {
        var r = [];
        for (var i = 0; i < v.length; i++) r.push(typeof v[i] === "number" ? v[i] : null);
        return r;
    }
    if (typeof v === "number") return [v];
    if (typeof v === "boolean") return [v ? 1 : 0];
    return null;
}
function safe(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
}
function interpName(t) {
    if (t === KeyframeInterpolationType.LINEAR) return "linear";
    if (t === KeyframeInterpolationType.BEZIER) return "bezier";
    if (t === KeyframeInterpolationType.HOLD) return "hold";
    return "unknown:" + t;
}
function easeArr(a) {
    if (!a) return null;
    var r = [];
    for (var i = 0; i < a.length; i++) r.push({ speed: a[i].speed, influence: a[i].influence });
    return r;
}
function isSpatialType(vt) {
    return vt === PropertyValueType.TwoD_SPATIAL || vt === PropertyValueType.ThreeD_SPATIAL;
}
function valueTypeName(vt) {
    var m = {};
    m[PropertyValueType.NO_VALUE] = "none";
    m[PropertyValueType.ThreeD_SPATIAL] = "3dSpatial";
    m[PropertyValueType.ThreeD] = "3d";
    m[PropertyValueType.TwoD_SPATIAL] = "2dSpatial";
    m[PropertyValueType.TwoD] = "2d";
    m[PropertyValueType.OneD] = "1d";
    m[PropertyValueType.COLOR] = "color";
    m[PropertyValueType.CUSTOM_VALUE] = "custom";
    m[PropertyValueType.MARKER] = "marker";
    m[PropertyValueType.LAYER_INDEX] = "layerIndex";
    m[PropertyValueType.MASK_INDEX] = "maskIndex";
    m[PropertyValueType.SHAPE] = "shape";
    m[PropertyValueType.TEXT_DOCUMENT] = "textDocument";
    return m[vt] !== undefined ? m[vt] : ("vt:" + vt);
}

/* ——— the track dumper: keys + typed interpolation + full-float ease +
       spatial tangents + valueAtTime interior samples ——— */
function dumpTrack(prop) {
    if (!prop) return null;
    var vt = safe(function () { return prop.propertyValueType; }, null);
    if (vt === PropertyValueType.TEXT_DOCUMENT || vt === PropertyValueType.NO_VALUE ||
        vt === PropertyValueType.MARKER || vt === PropertyValueType.SHAPE ||
        vt === PropertyValueType.CUSTOM_VALUE) {
        return { kind: "unsampleable", valueType: valueTypeName(vt) };
    }
    var t = {
        valueType: valueTypeName(vt),
        matchName: safe(function () { return prop.matchName; }, ""),
        name: safe(function () { return prop.name; }, ""),
        canSetExpression: safe(function () { return prop.canSetExpression; }, false),
        expressionEnabled: safe(function () { return prop.expressionEnabled; }, false),
        expression: safe(function () { return prop.expression; }, "") || undefined,
        dimensionsSeparated: safe(function () { return prop.dimensionsSeparated; }, undefined),
        isSeparationLeader: safe(function () { return prop.isSeparationLeader; }, undefined),
        unitsText: safe(function () { return prop.unitsText; }, undefined)
    };
    var n = safe(function () { return prop.numKeys; }, 0);
    if (!n) {
        t.kind = "static";
        t.v = vec(safe(function () { return prop.value; }, null));
        if (t.expressionEnabled && CUR_OUT > CUR_IN) {
            // one sample per frame of the layer's own life, capped
            var stepN = Math.round((CUR_OUT - CUR_IN) * CUR_FPS);
            if (stepN < 1) stepN = 1;
            var stride = 1;
            if (stepN > MAX_SAMPLES) stride = Math.ceil(stepN / MAX_SAMPLES);
            var es = [];
            for (var f = 0; f <= stepN; f += stride) {
                var tt2 = CUR_IN + f / CUR_FPS;
                if (tt2 > CUR_OUT) tt2 = CUR_OUT;
                es.push({ t: tt2, v: vec(safe((function (tv) {
                    return function () { return prop.valueAtTime(tv, false); };
                })(tt2), null)) });
            }
            t.samples = es;
            t.expressionSampled = true;
            // is it actually varying, or an expression that happens to be constant?
            var varies = false;
            for (var q2 = 1; q2 < es.length && !varies; q2++) {
                var a2 = es[q2 - 1].v || [], b2 = es[q2].v || [];
                for (var c2 = 0; c2 < Math.max(a2.length, b2.length); c2++) {
                    if (Math.abs((a2[c2] || 0) - (b2[c2] || 0)) > 1e-9) { varies = true; break; }
                }
            }
            t.expressionVaries = varies;
            note("expression on unkeyed " + t.matchName + " sampled over the layer window (varies=" + varies + ")");
        }
        return t;
    }
    t.kind = "keyed";
    t.numKeys = n;
    t.keys = [];
    var spatial = isSpatialType(vt);
    for (var k = 1; k <= n; k++) {
        var key = {
            i: k,
            t: prop.keyTime(k),
            v: vec(prop.keyValue(k)),
            interp: {
                "in": interpName(safe(function () { return prop.keyInInterpolationType(k); }, -1)),
                out: interpName(safe(function () { return prop.keyOutInterpolationType(k); }, -1))
            }
        };
        var ei = safe(function () { return easeArr(prop.keyInTemporalEase(k)); }, null);
        var eo = safe(function () { return easeArr(prop.keyOutTemporalEase(k)); }, null);
        if (ei || eo) key.ease = { "in": ei, out: eo };
        if (spatial) {
            key.spatial = {
                inTangent: vec(safe(function () { return prop.keyInSpatialTangent(k); }, null)),
                outTangent: vec(safe(function () { return prop.keyOutSpatialTangent(k); }, null)),
                roving: safe(function () { return prop.keyRoving(k); }, false),
                continuous: safe(function () { return prop.keySpatialContinuous(k); }, false),
                autoBezier: safe(function () { return prop.keySpatialAutoBezier(k); }, false)
            };
        }
        key.temporalContinuous = safe(function () { return prop.keyTemporalContinuous(k); }, undefined);
        key.temporalAutoBezier = safe(function () { return prop.keyTemporalAutoBezier(k); }, undefined);
        t.keys.push(key);
    }
    // interior samples: SAMPLES_PER_SPAN across each key span, endpoints included
    var spans = n - 1;
    var per = SAMPLES_PER_SPAN;
    if (spans > 0 && spans * per > MAX_SAMPLES) {
        per = Math.max(4, Math.floor(MAX_SAMPLES / spans));
        note("sample density reduced to " + per + "/span on " + t.matchName + " (" + n + " keys)");
    }
    var samples = [];
    if (spans === 0) {
        samples.push({ t: prop.keyTime(1), v: vec(prop.valueAtTime(prop.keyTime(1), false)) });
    } else {
        for (var s = 1; s <= spans; s++) {
            var t0 = prop.keyTime(s), t1 = prop.keyTime(s + 1), dt = t1 - t0;
            var last = (s === spans) ? per : per - 1; // avoid duplicating the shared endpoint
            for (var q = 0; q <= last; q++) {
                var tt = dt === 0 ? t0 : t0 + (dt * q) / per;
                samples.push({ t: tt, v: vec(prop.valueAtTime(tt, false)) });
            }
        }
    }
    t.samples = samples;
    t.samplesPerSpan = per;
    if (t.expressionEnabled) {
        // the keys are NOT the rendered truth when an expression drives the
        // property; carry both so a mismatch is diagnosable rather than silent
        var pre = [];
        for (var p2 = 0; p2 < samples.length; p2++) {
            pre.push({ t: samples[p2].t, v: vec(safe(function () { return prop.valueAtTime(samples[p2].t, true); }, null)) });
        }
        t.preExpressionSamples = pre;
        note("expression drives " + t.matchName + " — post-expression samples are the render truth");
    }
    return t;
}

/* ——— generic property-group walk (effects, animators, more options) ——— */
function dumpAny(prop, depth) {
    if (depth > 8) return { kind: "depth-limit" };
    var ptype = safe(function () { return prop.propertyType; }, null);
    if (ptype === PropertyType.PROPERTY) return dumpTrack(prop);
    var g = {
        kind: "group",
        name: safe(function () { return prop.name; }, ""),
        matchName: safe(function () { return prop.matchName; }, ""),
        enabled: safe(function () { return prop.enabled; }, undefined),
        isModified: safe(function () { return prop.isModified; }, undefined),
        children: []
    };
    var n = safe(function () { return prop.numProperties; }, 0);
    for (var i = 1; i <= n; i++) {
        var child = safe(function () { return prop.property(i); }, null);
        if (!child) continue;
        g.children.push(dumpAny(child, depth + 1));
    }
    return g;
}

/* ——— text ——— */
/* `at` is the time the caller also measures sourceRectAtTime at, and passing it
   is not optional. Reading `st.value` returns the TextDocument at the COMP's
   current time, which on a layer with source-text keyframes is a DIFFERENT
   STRING from the one the rect was measured for. R4 measured what that costs:
   23 of attention's 24 layers dump a run describing one string beside a
   `text=` reading another (L22: text="the", run "Trying to understand"), and
   swiggy L12 carries the same defect invisibly — its rect claims 674px for a
   14-character string because the rect belongs to different text. Nothing on
   such a layer can be compared with anything. */
function dumpText(ly, at) {
    var tp = ly.property("ADBE Text Properties");
    var st = tp.property("ADBE Text Document");
    var td = safe(function () { return st.valueAtTime(at, false); }, null) || st.value;
    var txt = safe(function () { return td.text; }, "");
    var o = {
        text: txt,
        /* the time BOTH this document and the layer's rects were read at */
        sampledAtSec: at,
        sourceTextKeyed: safe(function () { return st.numKeys; }, 0) > 0,
        sourceTextKeys: safe(function () { return st.numKeys; }, 0),
        font: safe(function () { return td.font; }, null),
        fontFamily: safe(function () { return td.fontFamily; }, null),
        fontStyle: safe(function () { return td.fontStyle; }, null),
        fontSize: safe(function () { return td.fontSize; }, null),
        applyFill: safe(function () { return td.applyFill; }, null),
        fillColor: safe(function () { return vec(td.fillColor); }, null),
        applyStroke: safe(function () { return td.applyStroke; }, null),
        strokeColor: safe(function () { return vec(td.strokeColor); }, null),
        strokeWidth: safe(function () { return td.strokeWidth; }, null),
        strokeOverFill: safe(function () { return td.strokeOverFill; }, null),
        justification: safe(function () { return td.justification; }, null),
        leading: safe(function () { return td.leading; }, null),
        autoLeading: safe(function () { return td.autoLeading; }, null),
        tracking: safe(function () { return td.tracking; }, null),
        baselineShift: safe(function () { return td.baselineShift; }, null),
        allCaps: safe(function () { return td.allCaps; }, null),
        smallCaps: safe(function () { return td.smallCaps; }, null),
        fauxBold: safe(function () { return td.fauxBold; }, null),
        fauxItalic: safe(function () { return td.fauxItalic; }, null),
        boxText: safe(function () { return td.boxText; }, null),
        boxTextSize: safe(function () { return vec(td.boxTextSize); }, null),
        boxTextPos: safe(function () { return vec(td.boxTextPos); }, null),
        horizontalScale: safe(function () { return td.horizontalScale; }, null),
        verticalScale: safe(function () { return td.verticalScale; }, null),
        // AE 2020+ resolves the requested face here; a substitution shows up as
        // a resolved name that differs from `font` (defect 8, viral_bj)
        fontLocation: safe(function () { return td.fontLocation; }, null),
        runs: []
    };
    // per-character runs
    var ck = null, rs = 0, prev = null;
    for (var c = 0; c < txt.length; c++) {
        var cr = safe(function () { return td.characterRange(c, c + 1); }, null);
        if (!cr) { note("characterRange unreadable at " + c); break; }
        var k = {
            fontSize: safe(function () { return cr.fontSize; }, null),
            font: safe(function () { return cr.font; }, null),
            fillColor: safe(function () { return vec(cr.fillColor); }, null),
            applyFill: safe(function () { return cr.applyFill; }, null),
            leading: safe(function () { return cr.leading; }, null),
            autoLeading: safe(function () { return cr.autoLeading; }, null),
            tracking: safe(function () { return cr.tracking; }, null),
            baselineShift: safe(function () { return cr.baselineShift; }, null),
            allCaps: safe(function () { return cr.allCaps; }, null)
        };
        var sig = J(k);
        if (sig !== ck) {
            if (ck !== null) { prev.to = c; prev.text = txt.substring(rs, c); o.runs.push(prev); }
            ck = sig; rs = c; prev = k; prev.from = c;
        }
    }
    if (ck !== null) { prev.to = txt.length; prev.text = txt.substring(rs); o.runs.push(prev); }

    // ADBE Text More Options — anchor grouping and grouping alignment.
    // The old scanner never dumped this; R2 hardcoded "character"/[0,0].
    var mo = safe(function () { return tp.property("ADBE Text More Options"); }, null);
    if (mo) {
        o.moreOptions = {
            anchorPointOption: dumpTrack(safe(function () { return mo.property("ADBE Text Anchor Point Option"); }, null)),
            anchorPointAlign: dumpTrack(safe(function () { return mo.property("ADBE Text Anchor Point Align"); }, null)),
            renderOrder: dumpTrack(safe(function () { return mo.property("ADBE Text Render Order"); }, null)),
            characterBlendMode: dumpTrack(safe(function () { return mo.property("ADBE Text Character Blend Mode"); }, null)),
            fillAndStroke: dumpTrack(safe(function () { return mo.property("ADBE Text Fill And Stroke"); }, null)),
            interCharacterBlending: dumpTrack(safe(function () { return mo.property("ADBE Text Inter-Character Blending"); }, null)),
            raw: dumpAny(mo, 0)
        };
    } else {
        note("ADBE Text More Options absent on a text layer");
    }
    var po = safe(function () { return tp.property("ADBE Text Path Options"); }, null);
    if (po) o.pathOptions = dumpAny(po, 0);
    return o;
}

/* ——— animators, in R2's addressing order ——— */
function dumpAnimators(ly) {
    var out = [];
    var an = safe(function () { return ly.property("ADBE Text Properties").property("ADBE Text Animators"); }, null);
    if (!an) return out;
    var n = safe(function () { return an.numProperties; }, 0);
    var ai = 0;
    for (var i = 1; i <= n; i++) {
        var g = an.property(i);
        // R2 counts ONLY ADBE Text Animator groups when it assigns anim[ai]
        if (safe(function () { return g.matchName; }, "") !== "ADBE Text Animator") {
            note("non-animator child of ADBE Text Animators: " + safe(function () { return g.matchName; }, "?"));
            continue;
        }
        var rec = {
            animIndex: ai,
            name: safe(function () { return g.name; }, ""),
            matchName: "ADBE Text Animator",
            enabled: safe(function () { return g.enabled; }, undefined),
            selectors: [],
            props: []
        };
        var sels = safe(function () { return g.property("ADBE Text Selectors"); }, null);
        if (sels) {
            var sn = safe(function () { return sels.numProperties; }, 0);
            for (var s = 1; s <= sn; s++) {
                var sel = sels.property(s);
                var srec = {
                    selIndex: s - 1,
                    name: safe(function () { return sel.name; }, ""),
                    matchName: safe(function () { return sel.matchName; }, ""),
                    enabled: safe(function () { return sel.enabled; }, undefined),
                    tracks: {},
                    raw: dumpAny(sel, 0)
                };
                var adv = safe(function () { return sel.property("ADBE Text Range Advanced"); }, null);
                var pick = [
                    ["percent.start", sel, "ADBE Text Percent Start"],
                    ["percent.end", sel, "ADBE Text Percent End"],
                    ["percent.offset", sel, "ADBE Text Percent Offset"],
                    ["index.start", sel, "ADBE Text Index Start"],
                    ["index.end", sel, "ADBE Text Index End"],
                    ["index.offset", sel, "ADBE Text Index Offset"]
                ];
                for (var p = 0; p < pick.length; p++) {
                    var pr = safe((function (host, mn) {
                        return function () { return host.property(mn); };
                    })(pick[p][1], pick[p][2]), null);
                    if (pr) srec.tracks[pick[p][0]] = dumpTrack(pr);
                }
                if (adv) {
                    var seed = safe(function () { return adv.property("ADBE Text Random Seed"); }, null);
                    if (seed) srec.tracks["randomSeed"] = dumpTrack(seed);
                    srec.advanced = dumpAny(adv, 0);
                }
                rec.selectors.push(srec);
            }
        }
        var props = safe(function () { return g.property("ADBE Text Animator Properties"); }, null);
        if (props) {
            var pn = safe(function () { return props.numProperties; }, 0);
            for (var q = 1; q <= pn; q++) {
                var pp = props.property(q);
                rec.props.push({
                    matchName: safe(function () { return pp.matchName; }, ""),
                    track: dumpAny(pp, 0)
                });
            }
        }
        out.push(rec);
        ai++;
    }
    return out;
}

/* ——— effects, in R2's fx[fi] order (mapped effects only get an index) ——— */
var MAPPED_EFFECTS = {
    "ADBE Drop Shadow": 1, "ADBE Glo2": 1, "ADBE Ramp": 1,
    "ADBE Gaussian Blur 2": 1, "ADBE Geometry2": 1
};
function dumpEffects(ly) {
    var out = [];
    var parade = safe(function () { return ly.property("ADBE Effect Parade"); }, null);
    if (!parade) return out;
    var n = safe(function () { return parade.numProperties; }, 0);
    var fi = 0;
    for (var i = 1; i <= n; i++) {
        var fx = parade.property(i);
        var mn = safe(function () { return fx.matchName; }, "");
        var mapped = MAPPED_EFFECTS[mn] === 1;
        var rec = {
            paradeIndex: i - 1,
            fxIndex: mapped ? fi : null,   // null = R2's compiler drops it, so it has no address
            mapped: mapped,
            name: safe(function () { return fx.name; }, ""),
            matchName: mn,
            enabled: safe(function () { return fx.enabled; }, undefined),
            params: []
        };
        var pn = safe(function () { return fx.numProperties; }, 0);
        for (var p = 1; p <= pn; p++) {
            var pr = safe(function () { return fx.property(p); }, null);
            if (!pr) continue;
            rec.params.push({
                matchName: safe(function () { return pr.matchName; }, ""),
                name: safe(function () { return pr.name; }, ""),
                track: dumpAny(pr, 0)
            });
        }
        out.push(rec);
        if (mapped) fi++;
    }
    return out;
}

/* ——— layer classification for the caption-only render (design §Scope) ———
   INK layers that are not text are disabled. Cameras, lights and adjustment
   layers are KEPT: a camera contributes no pixels but sets the 3D projection
   of attention's 3D text (disabling it silently reprojects every caption), and
   an adjustment layer above the text is part of the caption's own look. */
function classify(ly) {
    var isText = safe(function () { return !!(ly.property("ADBE Text Properties") &&
        ly.property("ADBE Text Properties").property("ADBE Text Document")); }, false);
    if (isText) return { kind: "TEXT", role: "caption", keepInCaptionOnly: true };
    if (ly instanceof CameraLayer) return { kind: "CAMERA", role: "nonCaption", keepInCaptionOnly: true, why: "sets the 3D projection of 3D text layers" };
    if (ly instanceof LightLayer) return { kind: "LIGHT", role: "nonCaption", keepInCaptionOnly: true, why: "3D material shading of text layers" };
    var adj = safe(function () { return ly.adjustmentLayer; }, false);
    if (adj) return { kind: "ADJUSTMENT", role: "nonCaption", keepInCaptionOnly: true, why: "applies to the caption layers below it" };
    var src = safe(function () { return ly.source; }, null);
    var kind = "OTHER";
    if (src) {
        if (src instanceof CompItem) kind = "PRECOMP";
        else if (safe(function () { return src.mainSource instanceof SolidSource; }, false)) kind = "SOLID";
        else kind = "FOOTAGE";
    } else if (safe(function () { return ly.property("ADBE Root Vectors Group") !== null; }, false)) kind = "SHAPE";
    if (safe(function () { return ly.nullLayer; }, false)) {
        return { kind: "NULL", role: "nonCaption", keepInCaptionOnly: true, why: "renders nothing; may be a parent" };
    }
    return { kind: kind, role: "nonCaption", keepInCaptionOnly: false, why: "contributes non-caption ink" };
}

/* ——— main ——— */
var RESULT = { schema: "ae-truth/scan2@1" };
var PROGRESS = [];
try {
    // never destroy unsaved work
    try {
        if (app.project.file && app.project.dirty) app.project.save();
        else if (!app.project.file && app.project.numItems > 0) {
            app.project.save(new File(Folder.desktop.fsName + "/Caption Engine Rescue.aep"));
            note("rescued an untitled project to the Desktop before opening");
        }
    } catch (eS) { note("pre-open save failed: " + eS.toString()); }
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
    app.beginSuppressDialogs();
    try { app.open(new File(PARAMS.aep)); } catch (eO) { note("open threw: " + eO.toString()); }
    app.endSuppressDialogs(false);

    RESULT.env = {
        aeVersion: safe(function () { return app.version; }, null),
        buildName: safe(function () { return app.buildName; }, null),
        buildNumber: safe(function () { return app.buildNumber; }, null),
        isoLanguage: safe(function () { return app.isoLanguage; }, null),
        os: safe(function () { return $.os; }, null),
        aepFile: PARAMS.aep,
        scannedAtSec: safe(function () { return (new Date()).getTime() / 1000; }, null)
    };
    RESULT.project = {
        workingSpace: safe(function () { return app.project.workingSpace; }, null),
        bitsPerChannel: safe(function () { return app.project.bitsPerChannel; }, null),
        linearBlending: safe(function () { return app.project.linearBlending; }, null),
        linearizeWorkingSpace: safe(function () { return app.project.linearizeWorkingSpace; }, null),
        compensateForSceneReferredProfiles: safe(function () { return app.project.compensateForSceneReferredProfiles; }, null),
        expressionEngine: safe(function () { return app.project.expressionEngine; }, null),
        framesCountType: safe(function () { return app.project.framesCountType; }, null),
        footageTimecodeDisplayStartType: safe(function () { return app.project.footageTimecodeDisplayStartType; }, null)
    };

    function findComp(items, name) {
        for (var i = 1; i <= items.length; i++) {
            var it = items[i];
            if (it instanceof CompItem && it.name === name) return it;
            if (it instanceof FolderItem) { var f = findComp(it.items, name); if (f) return f; }
        }
        return null;
    }
    var comp = findComp(app.project.items, PARAMS.comp);
    if (!comp) throw new Error("comp not found: " + PARAMS.comp);

    RESULT.comp = {
        name: comp.name,
        w: comp.width, h: comp.height,
        fps: comp.frameRate,
        durationSec: comp.duration,
        frameDuration: comp.frameDuration,
        numFrames: Math.round(comp.duration * comp.frameRate),
        workAreaStart: comp.workAreaStart,
        workAreaDuration: comp.workAreaDuration,
        displayStartTime: comp.displayStartTime,
        pixelAspect: comp.pixelAspect,
        motionBlur: comp.motionBlur,
        shutterAngle: comp.shutterAngle,
        shutterPhase: comp.shutterPhase,
        motionBlurSamplesPerFrame: safe(function () { return comp.motionBlurSamplesPerFrame; }, null),
        motionBlurAdaptiveSampleLimit: safe(function () { return comp.motionBlurAdaptiveSampleLimit; }, null),
        bg: vec(comp.bgColor),
        preserveNestedFrameRate: comp.preserveNestedFrameRate,
        preserveNestedResolution: comp.preserveNestedResolution,
        numLayers: comp.numLayers,
        renderer: safe(function () { return comp.renderer; }, null)
    };

    // fonts actually resolved by this AE install
    RESULT.fonts = [];
    try {
        var fo = app.fonts;
        if (fo) {
            var all = fo.allFonts;
            RESULT.fontsInstalledCount = all ? all.length : null;
        }
    } catch (eFo) { note("app.fonts unavailable: " + eFo.toString()); }

    RESULT.layers = [];
    for (var j = 1; j <= comp.numLayers; j++) {
        var ly = comp.layer(j);
        var cls = classify(ly);
        CUR_FPS = comp.frameRate;
        CUR_IN = Math.max(0, Math.min(ly.inPoint, comp.duration));
        CUR_OUT = Math.max(CUR_IN, Math.min(ly.outPoint, comp.duration));
        var rec = {
            index: j,
            name: safe(function () { return ly.name; }, ""),
            kind: cls.kind,
            role: cls.role,
            keepInCaptionOnly: cls.keepInCaptionOnly,
            keepReason: cls.why,
            isCaptionText: cls.role === "caption",
            enabled: safe(function () { return ly.enabled; }, null),
            solo: safe(function () { return ly.solo; }, null),
            shy: safe(function () { return ly.shy; }, null),
            locked: safe(function () { return ly.locked; }, null),
            inSec: ly.inPoint, outSec: ly.outPoint, startSec: ly.startTime,
            stretch: safe(function () { return ly.stretch; }, null),
            blend: safe(function () { return ly.blendingMode; }, null),
            motionBlur: safe(function () { return ly.motionBlur; }, null),
            threeDLayer: safe(function () { return ly.threeDLayer; }, null),
            adjustmentLayer: safe(function () { return ly.adjustmentLayer; }, null),
            preserveTransparency: safe(function () { return ly.preserveTransparency; }, null),
            trackMatteType: safe(function () { return ly.trackMatteType; }, null),
            hasTrackMatte: safe(function () { return ly.hasTrackMatte; }, null),
            isTrackMatte: safe(function () { return ly.isTrackMatte; }, null),
            /* Is the source a moving image? The caption-only "look" pass keeps
               the SOLIDS and STILLS a blend-mode caption samples through
               (ephaphra L5's plate, viral_bj's Black Solid + Gradient Ramp)
               and drops moving footage, which is the user's video and not part
               of the template. AE reports duration 0 for a still. */
            sourceName: safe(function () { return ly.source ? ly.source.name : null; }, null),
            sourceDurationSec: safe(function () { return ly.source ? ly.source.duration : null; }, null),
            sourceIsStill: safe(function () { return ly.source ? (ly.source.duration === 0) : null; }, null),
            sourceIsSolid: safe(function () { return !!(ly.source && ly.source.mainSource && (ly.source.mainSource instanceof SolidSource)); }, false),
            parentIndex: safe(function () { return ly.parent ? ly.parent.index : null; }, null),
            parentName: safe(function () { return ly.parent ? ly.parent.name : null; }, null),
            quality: safe(function () { return ly.quality; }, null),
            samplingQuality: safe(function () { return ly.samplingQuality; }, null),
            frameBlendingType: safe(function () { return ly.frameBlendingType; }, null),
            effectsActive: safe(function () { return ly.effectsActive; }, null),
            transform: {},
            fx: dumpEffects(ly)
        };
        var tf = safe(function () { return ly.property("ADBE Transform Group"); }, null);
        if (tf) {
            // slot names are R2's, so props.json addresses line up with collectSpecTracks
            var slots = [
                ["anchorPoint", "ADBE Anchor Point"],
                ["position", "ADBE Position"],
                ["scale", "ADBE Scale"],
                ["rotation", "ADBE Rotate Z"],
                ["opacityPct", "ADBE Opacity"],
                ["orientation", "ADBE Orientation"],
                ["rotationX", "ADBE Rotate X"],
                ["rotationY", "ADBE Rotate Y"],
                ["positionX", "ADBE Position_0"],
                ["positionY", "ADBE Position_1"],
                ["positionZ", "ADBE Position_2"]
            ];
            for (var sl = 0; sl < slots.length; sl++) {
                var pr2 = safe((function (mn) { return function () { return tf.property(mn); }; })(slots[sl][1]), null);
                if (pr2) rec.transform[slots[sl][0]] = dumpTrack(pr2);
            }
        }
        if (rec.isCaptionText) {
            /* the same instant the geo rects below are sampled at, so a rect
               and the string it belongs to can never disagree again */
            var textT = Math.min(Math.max(ly.inPoint + comp.frameDuration, 0), Math.max(0, comp.duration - comp.frameDuration));
            rec.text = safe((function (tv) { return function () { return dumpText(ly, tv); }; })(textT), null);
            if (!rec.text) note("text dump failed on layer " + j);
            rec.animators = dumpAnimators(ly);
            // measured block geometry across the layer's life, not one sample
            rec.geo = [];
            var gts = [];
            var lo = Math.max(ly.inPoint, 0), hi = Math.min(ly.outPoint, comp.duration);
            if (hi > lo) {
                gts.push(textT);                                  /* pairs with rec.text, by construction */
                gts.push(lo + Math.min(0.001, (hi - lo) / 100));
                gts.push(lo + (hi - lo) * 0.5);
                gts.push(hi - Math.min(0.05, (hi - lo) / 100));
                var mt = Math.min(ly.inPoint + 1.0, ly.outPoint - 0.05);
                if (mt > lo && mt < hi) gts.push(mt);   // the old scanner's sample point, for continuity
            }
            for (var gi = 0; gi < gts.length; gi++) {
                var r = safe((function (tv) { return function () { return ly.sourceRectAtTime(tv, false); }; })(gts[gi]), null);
                if (r) rec.geo.push({ t: gts[gi], left: r.left, top: r.top, width: r.width, height: r.height });
            }
        }
        RESULT.layers.push(rec);
        PROGRESS.push("layer " + j + " " + cls.kind + " ok");
    }
    RESULT.status = "SCAN OK";
} catch (err) {
    RESULT.status = "SCAN ERROR: " + err.toString();
    note("fatal: " + err.toString() + (err.line ? (" @line " + err.line) : ""));
    note("progress: " + PROGRESS.length + " layers completed; last = " + (PROGRESS.length ? PROGRESS[PROGRESS.length - 1] : "none"));
}
RESULT.notes = NOTES;

/* Streaming writer. Building the whole document as one ExtendScript string
   first is what silently produced a 0-byte scan: a multi-megabyte concat
   throws, the throw lands after File.open("w") has already truncated, and the
   failure looks exactly like a successful run that found nothing. Writing as
   we serialize keeps partial output (which is diagnosable) instead of none. */
var TRACE = new File(PARAMS.out.replace(/\.json$/, "") + ".trace.txt");
TRACE.encoding = "UTF-8"; TRACE.open("w");
function trace(m) { try { TRACE.write(m + "\n"); } catch (e) {} }

var OUT = new File(PARAMS.out);
OUT.encoding = "UTF-8";
OUT.open("w");
function emit(s) { OUT.write(s); }
function stream(v, depth) {
    if (depth > 40) { emit('"depth-overflow"'); return; }
    if (v === null || v === undefined) { emit("null"); return; }
    var t = typeof v;
    if (t === "number") { emit(jnum(v)); return; }
    if (t === "boolean") { emit(v ? "true" : "false"); return; }
    if (t === "string") { emit(jstr(v)); return; }
    if (v instanceof Array) {
        emit("[");
        for (var i = 0; i < v.length; i++) { if (i) emit(","); stream(v[i], depth + 1); }
        emit("]");
        return;
    }
    emit("{");
    var first = true;
    for (var k in v) {
        if (!v.hasOwnProperty(k)) continue;
        if (v[k] === undefined) continue;
        if (!first) emit(",");
        first = false;
        emit(jstr(k) + ":");
        stream(v[k], depth + 1);
    }
    emit("}");
}
/* Layers are streamed ONE AT A TIME, each in its own try, each traced.
   Streaming the whole document in a single call truncated akarshana's scan at
   226,050 bytes with no exception and no trace — the ExtendScript engine died
   inside the write, and a silently short JSON file is exactly the class of
   defect this row exists to remove. Per-layer framing means a failure names
   the layer it happened on and costs one layer, not the file. */
var LAYERS = RESULT.layers;
try {
    trace("streaming " + LAYERS.length + " layers, status=" + RESULT.status);
    RESULT.layers = null;
    emit("{");
    var firstTop = true;
    for (var tk in RESULT) {
        if (!RESULT.hasOwnProperty(tk)) continue;
        if (tk === "layers") continue;
        if (RESULT[tk] === undefined) continue;
        if (!firstTop) emit(",");
        firstTop = false;
        emit(jstr(tk) + ":");
        stream(RESULT[tk], 0);
    }
    emit(",\"layers\":[");
    var failed = [];
    for (var li = 0; li < LAYERS.length; li++) {
        if (li) emit(",");
        try {
            /* Per-KEY framing with an interleaved trace write, always — not a
               debug mode. Streaming a whole layer in one `stream()` call kills
               the ExtendScript engine outright on akarshana L2: no exception,
               no trace, just a JSON file that stops mid-object (71,696 bytes).
               The identical traversal, broken into per-key writes with a trace
               write between them, completes all 27 layers. The write pattern is
               load-bearing, so it is the only path. */
            emit("{"); var f2 = true;
            for (var lk in LAYERS[li]) {
                if (!LAYERS[li].hasOwnProperty(lk) || LAYERS[li][lk] === undefined) continue;
                trace("  L" + LAYERS[li].index + " key " + lk);
                if (!f2) emit(","); f2 = false;
                emit(jstr(lk) + ":"); stream(LAYERS[li][lk], 1);
                trace("  L" + LAYERS[li].index + " key " + lk + " ok");
            }
            emit("}");
        } catch (eL) {
            failed.push(LAYERS[li].index);
            emit('{"index":' + LAYERS[li].index + ',"streamError":' + jstr(eL.toString()) + "}");
            trace("layer " + LAYERS[li].index + " FAILED: " + eL.toString());
        }
        OUT.write("");   // force the buffer out per layer
        trace("layer " + LAYERS[li].index + " streamed");
    }
    emit("]");
    emit(",\"streamFailedLayers\":" + J(failed));
    emit("}");
    trace("stream OK");
} catch (eW) {
    trace("STREAM FAILED: " + eW.toString() + (eW.line ? (" @line " + eW.line) : ""));
}
OUT.close();
TRACE.close();
