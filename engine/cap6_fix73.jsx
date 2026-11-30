(function(){
  var ENG="/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var o=[];function done(s){o.push(s);var f=new File(ENG+"/cap6_fix73.log");f.open("w");f.write(o.join("\n"));f.close();}
  try{
    var pc=null;
    for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if(it instanceof CompItem&&it.name==="Pre-comp 1"){pc=it;break;}}
    if(!pc){done("REFUSED: Pre-comp 1 not found");return;}
    var y=null;
    for(var L=1;L<=pc.numLayers;L++) if(pc.layer(L).name==="CAP 73"){y=pc.layer(L);break;}
    if(!y){done("REFUSED: CAP 73 not found");return;}
    var st=y.property("Source Text");
    if(st.numKeys>0){done("REFUSED: CAP 73 Source Text is keyframed");return;}
    var was=st.value.text;
    if(was!=="the agent. I also need to"){done("REFUSED: CAP 73 text is \""+was+"\", not what I measured");return;}
    app.beginUndoGroup("Fix CAP 73 after the deleted line");
    var doc=st.value; doc.text="I also need to"; st.setValue(doc);
    y.inPoint=190.724;                       // start exactly at the cut, not before it
    app.endUndoGroup();
    done("OK  \""+was+"\" -> \""+st.value.text+"\"  in="+y.inPoint.toFixed(3)+" out="+y.outPoint.toFixed(3));
  }catch(e){try{app.endUndoGroup();}catch(e2){} done("ERROR: "+e.toString()+" line "+e.line);}
})();
