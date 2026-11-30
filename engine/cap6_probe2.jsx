(function(){
  var o=[]; var c=app.project.activeItem;
  o.push("comp="+c.name+" dur="+c.duration.toFixed(2)+" layers="+c.numLayers+" saved="+(app.project.file?app.project.file.fsName:"UNSAVED")+" dirty="+app.project.dirty);
  for(var i=1;i<=c.numLayers;i++){var L=c.layer(i);
    var src=L.source?L.source.name:"-";
    var sd=(L.source&&L.source.duration)?L.source.duration.toFixed(2):"-";
    o.push(i+" | "+L.name+" | src="+src+" srcDur="+sd+" | in="+L.inPoint.toFixed(2)+" out="+L.outPoint.toFixed(2)+" st="+L.startTime.toFixed(2)
      +" | video="+L.enabled+" audio="+(L.hasAudio?L.audioEnabled:"n/a")+" solo="+L.solo);
  }
  var f=new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_probe2.txt");f.open("w");f.write(o.join("\n"));f.close();
})();
