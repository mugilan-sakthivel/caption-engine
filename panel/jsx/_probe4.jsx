(function(){
  var out=[],comp=null,imp=null;
  try{
    var io=new ImportOptions(File("/Users/mugilansakthivel/Developer/learning/resolve-fx/sfx/boom-impact.wav"));
    imp=app.project.importFile(io);
    comp=app.project.items.addComp("__probe4__",256,256,1,3,30);
    comp.openInViewer();
    var L=comp.layers.add(imp);
    var cands=[["ADBE Aud HiLo Pass","High-Low Pass"],["ADBE Aud Bass&Treble","Bass & Treble"],
               ["ADBE Aud Param EQ","Parametric EQ"],["ADBE Aud Modulator","Modulator"]];
    for(var c=0;c<cands.length;c++){
      var fx=null;
      try{fx=L.property("ADBE Effect Parade").addProperty(cands[c][0]);}catch(e){}
      if(!fx){try{fx=L.property("ADBE Effect Parade").addProperty(cands[c][1]);}catch(e2){}}
      if(!fx){out.push("MISSING "+cands[c][1]);continue;}
      out.push("=== "+fx.name+"  ("+cands[c][0]+")");
      for(var i=1;i<=fx.numProperties;i++){
        var p=fx.property(i);
        if(p.name==="Compositing Options")continue;
        var cv="?";try{cv=String(p.canVaryOverTime);}catch(e){}
        var v="";try{v=" val="+p.value;}catch(e){}
        out.push("  ["+i+"] "+p.name+"  canVary="+cv+v);
      }
    }
  }catch(e){out.push("FATAL "+e.toString());}
  try{if(comp)comp.remove();}catch(e){}
  try{if(imp)imp.remove();}catch(e){}
  var t=out.join("\n");
  try{var f=new File("/tmp/ae-p4.txt");f.open("w");f.write(t);f.close();}catch(e){}
})();
