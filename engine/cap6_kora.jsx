// cap6_kora.jsx — fix the product name in the caption layers of Pre-comp 1.
(function(){
  var ENG="/Users/mugilansakthivel/Developer/learning/caption-engine/engine";
  var o=[];
  function done(s){o.push(s);var f=new File(ENG+"/cap6_kora.log");f.open("w");f.write(o.join("\n"));f.close();}
  try{
    var pc=null;
    for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if(it instanceof CompItem&&it.name==="Pre-comp 1"){pc=it;break;}}
    if(!pc){done("REFUSED: Pre-comp 1 not found");return;}
    var RX=/\b(Cora|Quora|Qora|Cola|CoLa)\b/g;
    app.beginUndoGroup("Cora -> Kora");
    var n=0;
    for(var L=1;L<=pc.numLayers;L++){
      var y=pc.layer(L);
      if(!(y instanceof TextLayer)) continue;
      var st=y.property("Source Text");
      if(st.numKeys>0){o.push("SKIPPED keyframed: "+y.name);continue;}
      var doc=st.value, was=doc.text;
      if(!RX.test(was)){RX.lastIndex=0;continue;}
      RX.lastIndex=0;
      var now=was.replace(RX,"Kora");
      doc.text=now; st.setValue(doc);
      var got=st.value.text;
      if(got!==now){done("ABORTED at "+y.name+": write did not stick");app.endUndoGroup();return;}
      o.push(y.name+"  \""+was+"\"  ->  \""+now+"\"");
      n++;
    }
    app.endUndoGroup();
    done("OK changed="+n);
  }catch(e){try{app.endUndoGroup();}catch(e2){} done("ERROR: "+e.toString()+" line "+e.line);}
})();
