// measure_multi.jsx — measure b-roll across several projects safely.
// Saves the current project, opens each target read-only, dumps measure_<name>.json,
// then reopens the original so the user's session is restored. Dialogs suppressed.
(function () {
  var HERE = File($.fileName).parent.fsName;
  var OUT = HERE + "/measure_multi_log.txt";
  function log(s){ var f=new File(OUT); f.open("w"); f.write(s); f.close(); }
  function kind(ly){
    try{
      if (ly instanceof TextLayer) return "text";
      if (!ly.source) return "other";
      if (ly.source instanceof CompItem) return "comp";
      var s=ly.source;
      if (s.mainSource && (s.mainSource instanceof SolidSource)) return "solid";
      if (s.mainSource instanceof FileSource){
        if (s.duration && s.duration>0.4 && s.hasVideo) return "video";
        return "image";
      }
      return "other";
    }catch(e){ return "other"; }
  }
  function measure(proj){
    var pname = proj.file ? proj.file.name.replace(/\.aep$/i,"") : "OPEN";
    var comps=[];
    for (var i=1;i<=proj.numItems;i++){
      var it=proj.item(i);
      if (!(it instanceof CompItem)) continue;
      if (it.numLayers===0) continue;
      var layers=[];
      for (var L=1; L<=it.numLayers; L++){
        var ly=it.layer(L);
        var pos=null, scl=null, srcName="";
        try{ pos=ly.property("Transform").property("Position").value; }catch(e1){}
        try{ scl=ly.property("Transform").property("Scale").value; }catch(e2){}
        try{ srcName=ly.source? String(ly.source.name):""; }catch(e3){}
        layers.push({idx:L, name:String(ly.name), src:srcName, kind:kind(ly),
          inP:Math.round(ly.inPoint*1000)/1000, outP:Math.round(ly.outPoint*1000)/1000,
          dur:Math.round((ly.outPoint-ly.inPoint)*1000)/1000,
          pos:pos, scl:scl,
          w:(ly.source&&ly.source.width)?ly.source.width:0,
          h:(ly.source&&ly.source.height)?ly.source.height:0});
      }
      comps.push({comp:String(it.name), dur:Math.round(it.duration*1000)/1000,
                  w:it.width, h:it.height, fps:Math.round(it.frameRate*100)/100, layers:layers});
    }
    var f=new File(HERE+"/measure_"+pname+".json");
    f.open("w"); f.write(JSON.stringify({project:pname, comps:comps})); f.close();
    return pname+":"+comps.length;
  }
  try{
    app.beginSuppressDialogs();
    var origFile = app.project.file;                 // loyola collage.aep
    try{ if (origFile) app.project.save(); }catch(eSave){}
    var targets = [
      "/Users/mugilansakthivel/Downloads/Akarshana testimonial 02.aep",
      "/Users/mugilansakthivel/Documents/2026 content creation/ae_pre_extract_1775579074027.aep"
    ];
    var done=[];
    for (var t=0;t<targets.length;t++){
      var tf=new File(targets[t]);
      if (!tf.exists){ done.push("MISSING "+targets[t]); continue; }
      try{ var p=app.open(tf); done.push(measure(p)); }catch(eo){ done.push("ERR "+targets[t]+" "+eo.toString()); }
    }
    if (origFile) app.open(origFile);                // restore his session
    app.endSuppressDialogs(false);
    log("OK: "+done.join(" | "));
  }catch(e){ try{app.endSuppressDialogs(false);}catch(x){} log("ERROR: "+e.toString()); }
})();
