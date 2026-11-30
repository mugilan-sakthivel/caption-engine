/**
 * "Bad news" moment — colour drains to black & white, picture hardens and
 * darkens, voice goes hollow. Applied to the SELECTED layer(s), spanning that
 * layer exactly: it starts at the layer's in-point and ends at its out-point.
 *
 * Why After Effects and not Resolve: Resolve Free blocks external scripting, and
 * its API exposes no audio effects at all. AE scripts both, so the whole effect
 * lands in one click instead of ~20 manual steps across two pages.
 *
 * Everything is keyframed on ONE pass so the desaturation, the contrast and the
 * darkening move together — if they drift apart by even a few frames it reads as
 * a filter fading in rather than as a hit.
 */

function _num(v, d) { return (typeof v === "number" && !isNaN(v)) ? v : d; }

/** addProperty by matchName, falling back to the display name.
 *  matchNames are locale-stable; display names are what still works if Adobe
 *  renames an internal id between versions. Try both before giving up. */
function _fx(layer, matchName, displayName) {
  var fx = layer.property("ADBE Effect Parade");
  try { return fx.addProperty(matchName); } catch (e) {}
  try { return fx.addProperty(displayName); } catch (e2) {}
  return null;
}

/** Property lookup by name, then by index — same reasoning as _fx. */
function _prop(effect, name, index) {
  if (!effect) return null;
  try { var p = effect.property(name); if (p) return p; } catch (e) {}
  try { return effect.property(index); } catch (e2) {}
  return null;
}

/** Fast-out / slow-in easing on every keyframe.
 *
 *  This is the single biggest difference between "an effect happened" and "that
 *  looked designed". Linear keyframes move at a constant rate, which reads as
 *  mechanical — nothing in the physical world starts and stops instantly. The
 *  curve here LEAVES fast (low influence out) and ARRIVES slow (high influence
 *  in), so the colour snaps away on the hit and settles rather than sliding.
 */
function _ease(prop) {
  if (!prop || prop.numKeys < 2) return;
  try {
    for (var k = 1; k <= prop.numKeys; k++) {
      prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.BEZIER,
                                        KeyframeInterpolationType.BEZIER);
      var slowIn = new KeyframeEase(0, 80);   // decelerate into the value
      var fastOut = new KeyframeEase(0, 15);  // leave it quickly
      prop.setTemporalEaseAtKey(k, [slowIn], [fastOut]);
    }
  } catch (e) {}
}

/** Ramp a property from `a` to `b`, then optionally back to `a` at the end.
 *  Hold keyframes at the boundaries stop AE easing INTO the effect from before
 *  the layer starts, which would leak a half-grey frame onto the previous shot. */
function _ramp(prop, t0, t1, a, b, tOutStart, tOut) {
  if (!prop) return false;
  try {
    prop.setValueAtTime(t0, a);
    prop.setValueAtTime(t1, b);
    if (tOutStart !== null && tOut !== null && tOut > tOutStart) {
      prop.setValueAtTime(tOutStart, b);
      prop.setValueAtTime(tOut, a);
    }
    _ease(prop);
    return true;
  } catch (e) { return false; }
}

/** Strip a previous run's effects so re-running RETIMES instead of stacking.
 *  Without this, every tweak adds a second Tint on top of the first and the
 *  result is twice as dark with two competing sets of keyframes. */
function _clearPrevious(L) {
  var fx = L.property("ADBE Effect Parade");
  // MUST list every effect badNews() adds. This drifted once: the audio chain
  // was rebuilt around High-Low Pass + Bass & Treble and they were not added
  // here, so a re-run left the old ones in place and AE named the new ones
  // "High-Low Pass 2" / "Bass & Treble 2" — two low-pass filters in series,
  // i.e. silently double-filtered audio. If you add an effect above, add it here.
  var mine = ["Tint", "Vibrance", "Brightness & Contrast", "CC Vignette",
              "Reverb", "Delay", "High-Low Pass", "Bass & Treble"];
  for (var i = fx.numProperties; i >= 1; i--) {
    var name = fx.property(i).name;
    for (var m = 0; m < mine.length; m++) {
      // exact, or AE's duplicate naming ("High-Low Pass 2")
      if (name === mine[m] || name.indexOf(mine[m] + " ") === 0) {
        try { fx.property(i).remove(); } catch (e) {}
        break;
      }
    }
  }
  // and the scale punch, which lives on Transform rather than in Effects
  try {
    var sc = L.property("ADBE Transform Group").property("ADBE Scale");
    while (sc.numKeys > 0) sc.removeKey(1);
  } catch (e2) {}
  // audio levels too — otherwise each re-run adds another +11.5dB on top
  try {
    var al = L.property("ADBE Audio Group").property("ADBE Audio Levels");
    while (al.numKeys > 0) al.removeKey(1);
  } catch (e3) {}
}

/**
 * TIMING IS ANCHORED TO THE PLAYHEAD, not to the layer.
 * A talking-head comp is usually ONE long layer, so anchoring to the layer's
 * in-point would drain the colour from frame 0 of the whole video. The playhead
 * is where the moment actually is, so that is where the effect starts:
 *
 *     playhead ──fadeIn──> full effect ──hold──> ──fadeOut──> back to normal
 *
 * @param {object} o
 *   fadeIn   frames to go from normal -> full effect   (default 14 ≈ 0.5s)
 *   hold     frames to stay at full effect             (default 45 ≈ 1.5s)
 *   fadeOut  frames to come back (0 = never, stay to the end of the layer)
 *   sat      how far saturation drops (-100 = full B&W)
 *   contrast contrast added at full effect
 *   vignette 0..1 darkened edges (0 = none)
 *   echo     true = add hollow room + slap-back to the layer's audio
 */
function badNews(o) {
  o = o || {};
  var comp = app.project.activeItem;
  if (!comp || !(comp instanceof CompItem)) return "ERR:open a comp first";

  var layers = comp.selectedLayers;
  if (!layers || layers.length === 0) return "ERR:select the layer you want the effect on";

  var fps = comp.frameRate;
  var fadeIn = _num(o.fadeIn, 14) / fps;
  var holdS = _num(o.hold, 45) / fps;
  var fadeOutS = _num(o.fadeOut, 0) / fps;
  var satTo = _num(o.sat, -100);
  var contTo = _num(o.contrast, 20);
  var vigTo = _num(o.vignette, 0.5);

  app.beginUndoGroup("Bad news moment");
  var done = [];
  var missed = [];
  try {
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      _clearPrevious(L);

      // Clamp into the layer: keyframes outside its in/out do nothing visible
      // and make the graph confusing to read later.
      var startAt = (typeof o.start === "number") ? o.start : comp.time;
      var t0 = Math.max(L.inPoint, Math.min(startAt, L.outPoint));
      var t1 = Math.min(t0 + fadeIn, L.outPoint);
      var tOutStart = null, tOut = null;

      if (typeof o.end === "number") {
        // An explicit END wins: the whole thing must finish on that frame, so
        // the return is measured BACKWARDS from it rather than forwards from
        // the hold. Otherwise "end at 6:00" drifts whenever fadeIn changes.
        tOut = Math.min(o.end, L.outPoint);
        tOutStart = Math.max(t1, tOut - fadeOutS);
        if (tOut <= t1) { tOutStart = null; tOut = null; }
      } else if (fadeOutS > 0) {
        tOutStart = Math.min(t1 + holdS, L.outPoint);
        tOut = Math.min(tOutStart + fadeOutS, L.outPoint);
        if (tOut <= tOutStart) { tOutStart = null; tOut = null; }  // no room left
      }

      // ---- colour drains out ------------------------------------------
      // NOT Hue/Saturation. Its "Master Saturation" reports canVaryOverTime =
      // FALSE in AE — it physically cannot hold a keyframe, so the first
      // version attached the effect, silently failed every setValueAtTime, and
      // still reported success. Tint's "Amount to Tint" does animate, and with
      // its default black->black / white->white mapping, 0 -> 100 is a pure
      // luminance conversion: exactly the colour-drains-away look.
      var tint = _fx(L, "ADBE Tint", "Tint");
      var drained = _ramp(_prop(tint, "Amount to Tint", 3), t0, t1, 0, 100, tOutStart, tOut);
      if (!drained) {
        // Vibrance's Saturation also animates (-100 = fully grey) — kept as a
        // fallback in case Tint is missing from a given install.
        if (tint) { try { tint.remove(); } catch (e) {} }
        var vib = _fx(L, "ADBE Vibrance", "Vibrance");
        drained = _ramp(_prop(vib, "Saturation", 2), t0, t1, 0, satTo, tOutStart, tOut);
      }
      if (!drained) missed.push("saturation");

      // ---- picture hardens and darkens --------------------------------
      var bc = _fx(L, "ADBE Brightness & Contrast 2", "Brightness & Contrast");
      _ramp(_prop(bc, "Contrast", 2), t0, t1, 0, contTo, tOutStart, tOut);
      _ramp(_prop(bc, "Brightness", 1), t0, t1, 0, -_num(o.brightness, 8), tOutStart, tOut);

      // ---- edges close in ---------------------------------------------
      if (vigTo > 0) {
        var vg = _fx(L, "CC Vignette", "CC Vignette");
        if (!_ramp(_prop(vg, "Amount", 1), t0, t1, 0, vigTo * 40, tOutStart, tOut)) {
          missed.push("vignette");
        }
      }

      // ---- the camera flinches -----------------------------------------
      // A ~3% push-in on the hit. Small enough that nobody consciously sees a
      // zoom, large enough that the moment registers as physical rather than
      // as a filter being switched on. This is most of "make it feel good".
      if (_num(o.punch, 3) > 0) {
        try {
          var scale = L.property("ADBE Transform Group").property("ADBE Scale");
          var base = scale.value;
          var up = [base[0] * (1 + _num(o.punch, 3) / 100),
                    base[1] * (1 + _num(o.punch, 3) / 100)];
          if (base.length > 2) up.push(base[2]);
          scale.setValueAtTime(t0, base);
          scale.setValueAtTime(t1, up);
          if (tOutStart !== null && tOut !== null) {
            scale.setValueAtTime(tOutStart, up);
            scale.setValueAtTime(tOut, base);
          }
          _ease(scale);
        } catch (e) { missed.push("punch"); }
      }

      // ---- voice goes hollow ------------------------------------------
      // Only meaningful on a layer that HAS audio; AE happily attaches an audio
      // effect to a silent layer and it simply does nothing, so check first.
      if (o.echo && L.hasAudio) {
        // REBUILT 2026-08-14. The first version was Reverb + a 120ms Delay and
        // it sounded cheap, because a slap-back delay on speech is an 80s vocal
        // effect — it makes the voice sound PROCESSED. The thing that actually
        // reads as "the bottom just fell out" is a LOW-PASS SWEEP: rolling the
        // high frequencies off makes the voice sound like it is being heard
        // from the next room, which is how dissociation is scored in film
        // (the same filtering used for underwater and concussion moments).
        // Reverb stays, quiet, as room — it is a supporting move, not the move.
        // The Delay is gone entirely.
        var lp = _fx(L, "ADBE Aud HiLo Pass", "High-Low Pass");
        if (lp) {
          var mode = _prop(lp, "Filter Options", 1);
          if (mode) mode.setValue(2);                 // 1 = High Pass, 2 = Low Pass
          var wet = _prop(lp, "Wet Out", 4);
          if (wet) wet.setValue(100);
          var dry = _prop(lp, "Dry Out", 3);
          if (dry) dry.setValue(0);
          // 20kHz is "no filtering at all", so the voice starts untouched and
          // closes down to a muffled 900Hz. Sweeping the CUTOFF (rather than
          // fading a wet level) is what makes it feel like a door closing.
          if (!_ramp(_prop(lp, "Cutoff Frequency", 2), t0, t1,
                     20000, _num(o.cutoff, 900), tOutStart, tOut)) missed.push("lowpass");
        } else { missed.push("high-low pass"); }

        // Tilt the tone as well as filter it: less air, a little more weight.
        var bt = _fx(L, "ADBE Aud Bass&Treble", "Bass & Treble");
        if (bt) {
          _ramp(_prop(bt, "Treble", 2), t0, t1, 0, -14, tOutStart, tOut);
          _ramp(_prop(bt, "Bass", 1), t0, t1, 0, 2, tOutStart, tOut);
        }

        try {
          var lvl = L.property("ADBE Audio Group").property("ADBE Audio Levels");
          var base0 = lvl.value;
          var lifted = (base0 instanceof Array)
            ? [base0[0] + _num(o.makeup, 11.5), base0[1] + _num(o.makeup, 11.5)]
            : base0 + _num(o.makeup, 11.5);
          lvl.setValueAtTime(t0, base0);
          lvl.setValueAtTime(t1, lifted);
          if (tOutStart !== null && tOut !== null) {
            lvl.setValueAtTime(tOutStart, lifted);
            lvl.setValueAtTime(tOut, base0);
          }
          _ease(lvl);
        } catch (e) { missed.push("makeup gain"); }

        var rv = _fx(L, "ADBE Aud Reverb", "Reverb");
        if (rv) {
          var rvTime = _prop(rv, "Reverb Time (ms)", 1);
          if (rvTime) rvTime.setValue(1400);          // bigger, darker, slower
          var rvDecay = _prop(rv, "Decay", 3);
          if (rvDecay) rvDecay.setValue(35);
          var rvBright = _prop(rv, "Brightness", 4);
          if (rvBright) rvBright.setValue(8);         // dull tail, not a bright hall
          // Ramp only the WET level: the dry voice stays put, so the words stay
          // intelligible — the room appears around them instead.
          if (!_ramp(_prop(rv, "Wet Out", 6), t0, t1, 0,
                     _num(o.reverbWet, 10), tOutStart, tOut)) missed.push("reverb wet");
        } else { missed.push("reverb"); }
      }

      done.push(L.name + (L.hasAudio ? "" : " (no audio)"));
    }
  } catch (err) {
    app.endUndoGroup();
    return "ERR:" + err.toString();
  }
  app.endUndoGroup();

  var msg = "OK:" + done.join(", ");
  if (missed.length) msg += "|missing:" + missed.join(",");
  return msg;
}
