/* Apply the effect to the OPEN comp at the CURRENT playhead, selecting the
   footage layer automatically if nothing is selected. One undo group. */
(function(){
  var out=[];
  try{
    $.evalFile("/Users/mugilansakthivel/Developer/learning/caption-engine/panel/jsx/bad-news.jsx");
    var comp=app.project.activeItem;
    if(!comp||!(comp instanceof CompItem)){out.push("ERR: no comp open");}
    else{
      out.push("comp: "+comp.name+"  playhead "+comp.time.toFixed(2)+"s  fps "+comp.frameRate);
      if(!comp.selectedLayers||comp.selectedLayers.length===0){
        // nothing selected — take the first layer that has footage
        for(var i=1;i<=comp.numLayers;i++){
          if(comp.layer(i).source){comp.layer(i).selected=true;out.push("auto-selected: "+comp.layer(i).name);break;}
        }
      }
      var sel=comp.selectedLayers;
      out.push("selected: "+(sel.length?sel[0].name:"NONE"));
      out.push("result: "+badNews({start:4.40,end:6.00,fadeIn:10,fadeOut:1,echo:true}));

      if(sel.length){
        var fx=sel[0].property("ADBE Effect Parade");
        var ns=[];for(var j=1;j<=fx.numProperties;j++)ns.push(fx.property(j).name);
        out.push("effects now on layer: "+ns.join(", "));
        var t=fx.property("Tint");
        if(t){var p=t.property("Amount to Tint");
          var s2="Tint keys="+p.numKeys;
          for(var k=1;k<=p.numKeys;k++)s2+="  @"+p.keyTime(k).toFixed(2)+"s="+p.keyValue(k);
          out.push(s2);}
        var lpf=fx.property("High-Low Pass");
        if(lpf){var cp=lpf.property("Cutoff Frequency");var s3="LowPass cutoff keys="+cp.numKeys;
          for(var m=1;m<=cp.numKeys;m++)s3+="  @"+cp.keyTime(m).toFixed(2)+"s="+Math.round(cp.keyValue(m))+"Hz";
          out.push(s3);}
        try{var al=sel[0].property("ADBE Audio Group").property("ADBE Audio Levels");
          var s4="Audio Levels keys="+al.numKeys;
          for(var q=1;q<=al.numKeys;q++)s4+="  @"+al.keyTime(q).toFixed(2)+"s="+al.keyValue(q);
          out.push(s4);}catch(e){out.push("no audio levels");}
      }
    }
  }catch(e){out.push("FATAL "+e.toString());}
  var txt=out.join("\n");
  try{var f=new File("/tmp/ae-apply.txt");f.open("w");f.write(txt);f.close();}catch(e){}
})();
