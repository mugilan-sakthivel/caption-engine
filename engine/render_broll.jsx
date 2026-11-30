// render_broll.jsx — render a comp to ~/Downloads as H.264 mp4. Reads render_params.json
// { comp:"BROLL AUTO - Comp 1", outfile:"~/Downloads/BROLL AUTO - Comp 1.mp4" }
(function () {
  var HERE = File($.fileName).parent.fsName;
  var OUT = HERE + "/render_broll_log.txt";
  function log(s){ var f=new File(OUT); f.open("w"); f.write(s); f.close(); }
  try {
    var pf = new File(HERE + "/render_params.json"); pf.open("r");
    var P = eval("(" + pf.read() + ")"); pf.close();
    var comp = null;
    for (var i=1;i<=app.project.numItems;i++){
      var it=app.project.item(i);
      if (it instanceof CompItem && it.name===P.comp){ comp=it; break; }
    }
    if (!comp){ log("ERROR: comp not found: "+P.comp); return; }
    var savedS=comp.workAreaStart, savedD=comp.workAreaDuration;
    comp.workAreaStart=0; comp.workAreaDuration=comp.duration;

    var rq=app.project.renderQueue, parked=[];
    for (var q=1;q<=rq.numItems;q++){ if (rq.item(q).status===RQItemStatus.QUEUED){ rq.item(q).render=false; parked.push(q); } }
    var item=rq.items.add(comp);
    var om=item.outputModule(1);
    var applied=false, tried=[];
    var tmpls=["H.264 - Match Render Settings - 15 Mbps","H.264 - Match Render Settings - 40 Mbps","H.264","H.264 - Match Render Settings - 5 Mbps"];
    var avail=om.templates;
    for (var t=0;t<tmpls.length && !applied;t++){
      for (var a=0;a<avail.length;a++){ if (avail[a]===tmpls[t]){ om.applyTemplate(tmpls[t]); applied=true; tried.push("applied:"+tmpls[t]); break; } }
    }
    if (!applied){ // fall back to lossless QuickTime
      om.applyTemplate("Lossless"); tried.push("fallback:Lossless (available: "+avail.join(" | ")+")");
    }
    var dest=new File(P.outfile);
    om.file=dest;
    rq.render();
    try{ item.remove(); }catch(eR){}
    for (var p=0;p<parked.length;p++){ try{ rq.item(parked[p]).render=true; }catch(eP){} }
    comp.workAreaStart=savedS; comp.workAreaDuration=savedD;
    try{ app.purge(PurgeTarget.ALL_CACHES); }catch(ep){}
    // AE may append an extension; check dir for the produced file
    var made = dest.exists;
    log((made?"OK: ":"CHECK: ")+dest.fsName+" ("+tried.join(" ; ")+")"+(dest.exists?" ("+(dest.length/1048576).toFixed(1)+" MB)":""));
  } catch(e){ log("ERROR: "+e.toString()); }
})();
