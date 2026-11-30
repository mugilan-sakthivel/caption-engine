(function(){
  var out=[];
  try{
    var c=app.project.activeItem;
    out.push("comp: "+(c?c.name:"none")+"  dur="+(c?c.duration.toFixed(2):"?")+"s");
    if(c&&c instanceof CompItem){
      for(var i=1;i<=c.numLayers;i++){
        var L=c.layer(i);
        var f="(no source file)";
        try{ if(L.source&&L.source.file) f=L.source.file.fsName; }catch(e){}
        var d="?"; try{d=L.source.duration.toFixed(2);}catch(e){}
        out.push("  ["+i+"] "+L.name+"  hasAudio="+L.hasAudio+"  srcDur="+d+"s\n       "+f);
      }
    }
    // also every footage item in the project
    out.push("--- project items ---");
    for(var j=1;j<=app.project.numItems;j++){
      var it=app.project.item(j);
      if(it instanceof FootageItem && it.file){
        out.push("  "+it.name+"  "+it.duration.toFixed(2)+"s\n     "+it.file.fsName);
      }
    }
  }catch(e){out.push("FATAL "+e.toString());}
  var t=out.join("\n");
  try{var f2=new File("/tmp/ae-src.txt");f2.open("w");f2.write(t);f2.close();}catch(e){}
})();
