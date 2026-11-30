// cap6_reorder.jsx — reorder the comp into script order.
// AV layers are split into one trimmed copy per segment; CAP text layers and
// comp markers are shifted by their own segment's delta. Dropped range removed.
(function () {
  var ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var LOG = ENG + "/cap6_reorder.log";
  var out = [];
  function log(s) { out.push(s); var f = new File(LOG); f.open("w"); f.write(out.join("\n")); f.close(); }
  try {
    var comp = app.project.activeItem;
    if (!(comp && comp instanceof CompItem)) { log("ERROR: no active comp"); return; }
    var pf = new File(ENG + "/cap6_reorder.json"); pf.open("r");
    var R = JSON.parse(pf.read()); pf.close();
    var S = R.segments, EPS = 0.001;

    function segOf(t) {                       // source time -> segment, or null if dropped
      for (var i = 0; i < S.length; i++) if (t >= S[i].src - EPS && t < S[i].end - EPS) return S[i];
      return null;
    }

    app.beginUndoGroup("Reorder to script order");

    // 1. collect the AV layers and the caption layers as they stand now
    var av = [], caps = [];
    for (var i = 1; i <= comp.numLayers; i++) {
      var L = comp.layer(i);
      if (L.name.indexOf("CAP ") === 0) caps.push(L);
      else if (L.hasVideo || L.hasAudio) av.push(L);
    }
    log("av=" + av.length + " caps=" + caps.length);

    // 2. move each caption to its new time (or delete it if it sat in the dropped range)
    var moved = 0, dropped = 0;
    for (var c = 0; c < caps.length; c++) {
      var ly = caps[c], sIn = ly.inPoint, sOut = ly.outPoint;
      var sg = segOf(sIn);
      if (!sg) { ly.remove(); dropped++; continue; }
      var d = sg["new"] - sg.src;
      if (sOut > sg.end) sOut = sg.end;                 // never spill past its segment
      ly.startTime = ly.startTime + d;
      ly.inPoint = sIn + d;
      ly.outPoint = sOut + d;
      moved++;
    }
    log("captions moved=" + moved + " dropped=" + dropped);

    // 3. rebuild the AV layers: one trimmed duplicate per segment, in the new order
    for (var a = 0; a < av.length; a++) {
      var base = av[a];
      for (var s = 0; s < S.length; s++) {
        var seg = S[s];
        var dup = base.duplicate();
        dup.name = base.name + " [" + (s + 1) + "]";
        dup.startTime = base.startTime + (seg["new"] - seg.src);
        dup.inPoint = seg["new"];
        dup.outPoint = seg["new"] + seg.dur;
        dup.moveToEnd();
      }
      base.remove();
    }

    // 4. markers follow their own segment too
    var mp = comp.markerProperty, keep = [];
    for (var k = 1; k <= mp.numKeys; k++) {
      var t = mp.keyTime(k), mk = mp.keyValue(k), sg2 = segOf(t);
      if (sg2) keep.push({ t: t + (sg2["new"] - sg2.src), c: mk.comment });
    }
    for (var k2 = mp.numKeys; k2 >= 1; k2--) mp.removeKey(k2);
    for (var m = 0; m < keep.length; m++) {
      var nv = new MarkerValue(keep[m].c); nv.comment = keep[m].c;
      mp.setValueAtTime(keep[m].t, nv);
    }

    comp.duration = R.total;
    comp.workAreaStart = 0; comp.workAreaDuration = R.total;
    app.endUndoGroup();
    log("OK layers=" + comp.numLayers + " duration=" + comp.duration.toFixed(2) + " markers=" + mp.numKeys);
  } catch (e) { log("ERROR: " + e.toString() + " line " + e.line); }
})();
