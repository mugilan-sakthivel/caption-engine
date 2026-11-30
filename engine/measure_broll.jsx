// measure_broll.jsx — dump per-layer timing/type/layout for every comp in the open
// project, to <scratch>/measure_<projname>.json. Classifies b-roll vs A-roll vs
// caption vs solid, records in/out/dur, source kind (image/video/comp/solid/text),
// and position+scale (to infer layout: full / top-split / center-card).
(function () {
  var OUT = File($.fileName).parent.fsName + "/measure_broll_log.txt";
  function log(s){ var f=new File(OUT); f.open("w"); f.write(s); f.close(); }
  function kind(ly){
    try{
      if (ly instanceof TextLayer) return "text";
      if (!ly.source) return "other";
      if (ly.source instanceof CompItem) return "comp";
      var s=ly.source;
      if (s.mainSource && s.mainSource.toString().indexOf("Solid")>=0) return "solid";
      // footage: still vs video
      if (s.duration && s.duration>0 && s.hasVideo && s.frameRate>0 && s.footageMissing===false){
        // stills report duration 0 typically; video has frameRate & duration
        return (s.mainSource instanceof FileSource && s.duration>0.5) ? "video" : "still";
      }
      if (s.width && (!s.duration || s.duration===0)) return "image";
      return "video";
    }catch(e){ return "other"; }
  }
  try{
    var proj=app.project;
    var pname = proj.file ? proj.file.name.replace(/\.aep$/i,"") : "OPEN";
    var comps=[];
    for (var i=1;i<=proj.numItems;i++){
      var it=proj.item(i);
      if (!(it instanceof CompItem)) continue;
      var layers=[];
      for (var L=1; L<=it.numLayers; L++){
        var ly=it.layer(L);
        var k=kind(ly);
        var pos=null, scl=null, srcName="";
        try{ pos=ly.property("Transform").property("Position").value; }catch(e1){}
        try{ scl=ly.property("Transform").property("Scale").value; }catch(e2){}
        try{ srcName=ly.source? String(ly.source.name):""; }catch(e3){}
        layers.push({
          idx:L, name:String(ly.name), src:srcName, kind:k,
          inP:Math.round(ly.inPoint*1000)/1000, outP:Math.round(ly.outPoint*1000)/1000,
          dur:Math.round((ly.outPoint-ly.inPoint)*1000)/1000,
          enabled:ly.enabled, hasAudio:(ly.hasAudio||false),
          pos:pos, scl:scl,
          w:(ly.source&&ly.source.width)?ly.source.width:0,
          h:(ly.source&&ly.source.height)?ly.source.height:0
        });
      }
      comps.push({comp:String(it.name), dur:Math.round(it.duration*1000)/1000,
                  w:it.width, h:it.height, fps:Math.round(it.frameRate*100)/100, layers:layers});
    }
    var f=new File(File($.fileName).parent.fsName+"/measure_"+pname+".json");
    f.open("w"); f.write(JSON.stringify({project:pname, comps:comps})); f.close();
    log("OK: "+comps.length+" comps -> "+f.fsName);
  }catch(e){ log("ERROR: "+e.toString()); }
})();
