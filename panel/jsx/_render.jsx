(function(){var out=[];
try{
  var c=app.project.activeItem;
  if(!c||!(c instanceof CompItem)){out.push("ERR no comp");}
  else{
    // clear any stale queue items so we render exactly one thing
    var rq=app.project.renderQueue;
    for(var i=rq.numItems;i>=1;i--){ if(rq.item(i).status!==RQItemStatus.DONE) rq.item(i).remove(); }
    var item=rq.items.add(c);
    item.applyTemplate("Best Settings");
    var om=item.outputModule(1);
    om.applyTemplate("H.264 - Match Render Settings - 40 Mbps");
    var dest="/Users/mugilansakthivel/Documents/2026 content creation/100 day challenge/video 58/Video 57 - bad news FX.mp4";
    om.file=new File(dest);
    out.push("queued: "+c.name+" -> "+dest);
    out.push("settings: Best Settings / H.264 40 Mbps");
    out.push("duration: "+c.duration.toFixed(2)+"s @ "+c.frameRate.toFixed(2)+"fps");
  }
}catch(e){out.push("FATAL "+e);}
var s=out.join("\n");try{var f=new File("/tmp/ae-render.txt");f.open("w");f.write(s);f.close();}catch(e){}})();
