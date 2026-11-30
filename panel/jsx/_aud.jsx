(function(){var out=[];
try{var c=app.project.activeItem,L=c.layer(1);
  out.push("layer: "+L.name+" hasAudio="+L.hasAudio);
  for(var i=1;i<=L.numProperties;i++){var g=L.property(i);out.push("  ["+i+"] "+g.name+"  match="+g.matchName);}
  var ag=null;try{ag=L.property("Audio");}catch(e){out.push("byName 'Audio' failed: "+e);}
  if(!ag){try{ag=L.property("ADBE Audio Group");}catch(e){out.push("byMatch failed: "+e);}}
  if(ag){out.push("audio group OK: "+ag.name);
    for(var j=1;j<=ag.numProperties;j++)out.push("    - "+ag.property(j).name+"  match="+ag.property(j).matchName);}
  else out.push("NO AUDIO GROUP FOUND");
}catch(e){out.push("FATAL "+e);}
var t=out.join("\n");try{var f=new File("/tmp/ae-aud.txt");f.open("w");f.write(t);f.close();}catch(e){}})();
