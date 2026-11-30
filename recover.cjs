#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const { execSync } = require("child_process");

const HERE = __dirname;
const ENGINE = path.join(HERE, "engine");
const runDir = path.join(HERE, "agent", "runs", "2026-08-04T18-59-30");
const tpl = JSON.parse(fs.readFileSync(path.join(HERE, "agent", "templates.json"), "utf8")).attention;
const info = JSON.parse(fs.readFileSync(path.join(runDir, "comp_info.json"), "utf8"));

// Use cached pages from the GPT run
fs.copyFileSync(
  path.join(runDir, "pages.json"),
  path.join(HERE, "templates_ai", "attention", "video_pages.json")
);

// Write params
fs.writeFileSync(path.join(ENGINE, "inplace_params.json"), JSON.stringify({
  templateAep: tpl.preOpenAep,
  srcComp: tpl.srcComp,
  capsComp: "CE_CAPTIONS",
  w: tpl.compWidth, h: tpl.compHeight,
  fps: info.fps, dur: info.duration,
  targetComp: info.compName,
  targetLayerIndex: null,
  layerStart: 0,
  prepLog: path.join(runDir, "prep2.log"),
  nestLog: path.join(runDir, "nest2.log"),
}));

function ae(scr) {
  const loader = `$.evalFile("${scr}");`.replace(/"/g, '\\"');
  execSync(`osascript -e 'with timeout of 120 seconds' -e 'tell application "Adobe After Effects 2026" to DoScript "${loader}"' -e 'end timeout'`, { encoding: "utf8" });
}

// Step 1: Import template, rename comp, create CE_CAPTIONS
console.log("step 1: recovery prep...");
ae(path.join(ENGINE, "retry_inplace.jsx"));
console.log(fs.readFileSync(path.join(runDir, "prep2.log"), "utf8").replace(/\r/g, "\n"));

// Step 2: Assemble captions
const renamedSrc = "CE_TEMPLATE_" + tpl.srcComp;
const R = (rel) => path.resolve(path.join(HERE, "agent"), rel);
fs.writeFileSync(R(tpl.paramsPath), JSON.stringify({
  mode: "inplace", pagesPath: R(tpl.pagesPath), srcComp: renamedSrc, masterLayer: null,
  outComp: "CE_CAPTIONS", video: null, logPath: R(tpl.assemblerLog), saveAs: null,
}));
fs.rmSync(R(tpl.assemblerLog), { force: true });

console.log("step 2: assembling captions...");
ae(R(tpl.assembler));

let ilog = "";
for (let i = 0; i < 20; i++) {
  execSync("sleep 2");
  ilog = fs.existsSync(R(tpl.assemblerLog)) ? fs.readFileSync(R(tpl.assemblerLog), "utf8").replace(/\r/g, "\n") : "";
  if (/\bOK\b|ERROR/.test(ilog)) break;
}
console.log(ilog);
if (!/\bOK\b/.test(ilog)) process.exit(1);

// Step 3: Nest into target comp
console.log("step 3: nesting...");
ae(path.join(ENGINE, "inplace_nest.jsx"));
console.log(fs.existsSync(path.join(runDir, "nest2.log")) ? fs.readFileSync(path.join(runDir, "nest2.log"), "utf8").replace(/\r/g, "\n") : "no nest log");
console.log("DONE");
