(function(){var o=[];var pc=null;
 for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);if(it instanceof CompItem&&it.name==="Pre-comp 2"){pc=it;break;}}
 if(!pc){o.push("NOT FOUND");}else{
  o.push("Pre-comp 2 "+pc.width+"x"+pc.height+" dur="+pc.duration.toFixed(2)+" layers="+pc.numLayers);
  for(var L=1;L<=pc.numLayers;L++){var y=pc.layer(L);
   o.push(L+"|"+y.name+"|in="+y.inPoint.toFixed(2)+"|out="+y.outPoint.toFixed(2)+"|st="+y.startTime.toFixed(2)+"|vid="+y.enabled);}}
 var f=new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_p2.txt");f.open("w");f.write(o.join("\n"));f.close();})();
