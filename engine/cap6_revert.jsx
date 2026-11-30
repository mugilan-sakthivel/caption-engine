(function(){var o=[];var f2=new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_state.txt");
try{
  o.push("project file: "+(app.project.file?app.project.file.fsName:"NONE"));
  var id=app.findMenuCommandId("Revert");
  o.push("revert id="+id);
}catch(e){o.push("ERR "+e);}
f2.open("w");f2.write(o.join("\n"));f2.close();})();
