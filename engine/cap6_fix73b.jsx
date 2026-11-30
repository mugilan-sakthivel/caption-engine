(function(){
  var ENG="/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var o=[];function done(s){o.push(s);var f=new File(ENG+"/cap6_fix73.log");f.open("w");f.write(o.join("\n"));f.close();}
  try{
    var pc=null;
    for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if(it instanceof CompItem&&it.name==="Pre-comp 1"){pc=it;break;}}
    var y=null,n74=null;
    for(var L=1;L<=pc.numLayers;L++){var l=pc.layer(L);
      if(l.name==="CAP 73") y=l; if(l.name==="CAP 74") n74=l;}
    o.push("before: CAP73 in="+y.inPoint.toFixed(3)+" out="+y.outPoint.toFixed(3)+" | CAP74 in="+n74.inPoint.toFixed(3));
    app.beginUndoGroup("Trim CAP 73 to CAP 74");
    y.outPoint=n74.inPoint;                       // never overlap the next page
    app.endUndoGroup();
    o.push("after : CAP73 in="+y.inPoint.toFixed(3)+" out="+y.outPoint.toFixed(3)+" text=\""+y.property("Source Text").value.text+"\"");
    done(y.outPoint<=n74.inPoint+0.001 && y.inPoint>=190.72-0.001 ? "OK no overlap" : "CHECK FAILED");
  }catch(e){try{app.endUndoGroup();}catch(e2){} done("ERROR: "+e.toString());}
})();
