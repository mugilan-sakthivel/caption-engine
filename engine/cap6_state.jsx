(function(){var o=[];var c=app.project.activeItem;
o.push("comp="+c.name+" layers="+c.numLayers+" dur="+c.duration.toFixed(2)+" markers="+c.markerProperty.numKeys);
for(var i=1;i<=c.numLayers;i++){var L=c.layer(i);o.push(i+"|"+L.name+"|in="+L.inPoint.toFixed(2)+"|out="+L.outPoint.toFixed(2)+"|st="+L.startTime.toFixed(2));}
var f=new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_state.txt");f.open("w");f.write(o.join("\n"));f.close();})();
