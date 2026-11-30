(function(){var o=[];var pc=null;
 for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);if(it instanceof CompItem&&it.name==="Pre-comp 1"){pc=it;break;}}
 if(!pc){o.push("NOT FOUND");}else{
  o.push("Pre-comp 1 layers="+pc.numLayers);
  for(var L=1;L<=pc.numLayers;L++){var y=pc.layer(L);
   if(y instanceof TextLayer){var t=y.property("Source Text").value.text;
    if(/cora|quora|qora|cola|kora|corra|cara/i.test(t)) o.push(L+"|"+y.name+"|in="+y.inPoint.toFixed(2)+"|"+t);}}}
 var f=new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_scan.txt");f.open("w");f.write(o.join("\n"));f.close();})();
