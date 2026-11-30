(function(){var out=[];
try{
  var c=app.project.activeItem;
  out.push("comp: "+c.name+"  "+c.width+"x"+c.height+"  "+c.duration.toFixed(2)+"s  "+c.frameRate.toFixed(2)+"fps");
  var rqi=app.project.renderQueue.items.add(c);
  out.push("--- output module templates ---");
  var t=rqi.outputModule(1).templates;
  for(var i=0;i<t.length;i++)out.push("  "+t[i]);
  out.push("--- render settings templates ---");
  var rt=rqi.templates;
  for(var j=0;j<rt.length;j++)out.push("  "+rt[j]);
  rqi.remove();
}catch(e){out.push("FATAL "+e);}
var s=out.join("\n");try{var f=new File("/tmp/ae-tmpl.txt");f.open("w");f.write(s);f.close();}catch(e){}})();
