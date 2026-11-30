(function(){
  var o={};
  var c=app.project.activeItem;
  o.comp={name:c.name,w:c.width,h:c.height,dur:c.duration,fps:c.frameRate,
          waStart:c.workAreaStart,waDur:c.workAreaDuration,numLayers:c.numLayers};
  o.layers=[];
  for(var i=1;i<=c.numLayers;i++){var L=c.layer(i);
    o.layers.push({i:i,name:L.name,inP:L.inPoint,outP:L.outPoint,st:L.startTime,
                   vid:L.enabled,aud:(L.hasAudio?L.audioEnabled:null)});}
  o.markers=[];
  var mp=c.markerProperty;
  for(var k=1;k<=mp.numKeys;k++) o.markers.push({t:mp.keyTime(k),c:mp.keyValue(k).comment});
  var pc=null,p2=null;
  for(var j=1;j<=app.project.numItems;j++){var it=app.project.item(j);
    if(it instanceof CompItem&&it.name==="Pre-comp 1") pc=it;
    if(it instanceof CompItem&&it.name==="Pre-comp 2") p2=it;}
  o.caps=[];
  if(pc){for(var L2=1;L2<=pc.numLayers;L2++){var y=pc.layer(L2);
    if(y instanceof TextLayer) o.caps.push({n:y.name,inP:y.inPoint,outP:y.outPoint,
      t:y.property("Source Text").value.text});}}
  o.broll=[];
  if(p2){for(var L3=1;L3<=p2.numLayers;L3++){var b=p2.layer(L3);
    o.broll.push({n:b.name,inP:b.inPoint,outP:b.outPoint});}}
  var f=new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_final.json");
  f.open("w");f.write(o.toSource());f.close();
})();
