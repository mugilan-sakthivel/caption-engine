#!/usr/bin/env node
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AE_APP = "Adobe After Effects 2026";
const RUN = path.join(HERE, "agent", "runs", "2026-08-04T18-59-30");
const TMPL = path.join(HERE, "templates_ai", "attention");

function sh(cmd, opts = {}) { return execSync(cmd, { encoding: "utf8", maxBuffer: 64e6, ...opts }); }
function ae(script) {
  const loader = `$.evalFile("${script}");`.replace(/"/g, '\\"');
  return sh(`osascript -e 'with timeout of 300 seconds' -e 'tell application "${AE_APP}" to DoScript "${loader}"' -e 'end timeout'`);
}

// Step 1: Prep already done — log says OK
console.log("prep already done — CE_TEMPLATE_Comp 1 renamed, CE_CAPTIONS created");

// Step 2: Assemble
const asmPath = path.join(TMPL, "assembler.jsx");
const asmLog = path.join(TMPL, "assembler_video.log");
try { fs.rmSync(asmLog, { force: true }); } catch (_) {}
console.log("assembling...");
ae(asmPath);
let ilog = "";
for (let i = 0; i < 20; i++) {
  execSync("sleep 2");
  ilog = fs.existsSync(asmLog) ? fs.readFileSync(asmLog, "utf8").replace(/\r/g, "\n") : "";
  if (/\bOK\b|ERROR/.test(ilog)) break;
}
console.log("ASM:", ilog.slice(-500));
if (!/\bOK\b/.test(ilog)) { console.log("ASSEMBLY FAILED"); process.exit(1); }

// Step 3: Nest
const nestPath = path.join(HERE, "engine", "inplace_nest.jsx");
console.log("nesting...");
ae(nestPath);
const nestLog = path.join(RUN, "nest_final.log");
const nl = fs.existsSync(nestLog) ? fs.readFileSync(nestLog, "utf8").replace(/\r/g, "\n") : "no nest log";
console.log("NEST:", nl);
console.log("DONE — captions in Comp 1 as layer CAPTIONS");
