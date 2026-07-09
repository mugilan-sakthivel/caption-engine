#include "/Users/mugilansakthivel/Developer/learning/caption-engine/engine/primitives.jsxinc"
(function(){
  try {
    var names=[];
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);if(it instanceof CompItem)names.push(it.name+" ("+it.numLayers+" layers, "+Math.round(it.duration)+"s)");}
    CE.log("project: "+(app.project.file?app.project.file.fsName:"UNSAVED"));
    CE.log("comps: "+names.join(" | "));
    CE.log("OK");
  } catch(e){ CE.log("ERROR: "+e.toString()); }
  CE.flush("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/ce_probe.log");
})();
