(function(){var c=app.project.activeItem;var o=[];
 o.push("comp="+c.name+" layers="+c.numLayers+" dur="+c.duration.toFixed(2));
 for(var i=1;i<=c.numLayers;i++){var L=c.layer(i);o.push(i+"|"+L.name+"|in="+L.inPoint.toFixed(2)+"|out="+L.outPoint.toFixed(2)+"|st="+L.startTime.toFixed(2));}
 var ts=[31.5,165.0,193.5,238.5,260.5];
 for(var k=0;k<ts.length;k++) c.saveFrameToPng(ts[k],new File("/tmp/cap6/v"+k+".png"));
 var f=new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/cap6_state.txt");f.open("w");f.write(o.join("\n"));f.close();})();
