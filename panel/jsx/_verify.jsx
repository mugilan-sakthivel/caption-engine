(function(){var out=[];
try{var c=app.project.activeItem,L=c.layer(1);
  var al=L.property("ADBE Audio Group").property("ADBE Audio Levels");
  out.push("Audio Levels keys="+al.numKeys);
  for(var k=1;k<=al.numKeys;k++){
    var v=al.keyValue(k);
    out.push("   @"+al.keyTime(k).toFixed(2)+"s = ["+v.toString()+"] dB");
  }
  var fx=L.property("ADBE Effect Parade");
  var names=[];for(var i=1;i<=fx.numProperties;i++)names.push(fx.property(i).name);
  out.push("effects: "+names.join(", "));
  var bt=fx.property("Bass & Treble");
  if(bt){var tr=bt.property("Treble");var s="Treble keys="+tr.numKeys;
    for(var m=1;m<=tr.numKeys;m++)s+="  @"+tr.keyTime(m).toFixed(2)+"="+tr.keyValue(m);out.push(s);}
  var rv=fx.property("Reverb");
  if(rv){var w=rv.property("Wet Out");var s2="Reverb wet keys="+w.numKeys;
    for(var n=1;n<=w.numKeys;n++)s2+="  @"+w.keyTime(n).toFixed(2)+"="+w.keyValue(n);out.push(s2);}
}catch(e){out.push("FATAL "+e);}
var t=out.join("\n");try{var f=new File("/tmp/ae-ver.txt");f.open("w");f.write(t);f.close();}catch(e){}})();
