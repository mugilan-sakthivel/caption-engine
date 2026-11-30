#!/usr/bin/env node
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AE_APP = "Adobe After Effects 2026";

function sh(cmd, opts = {}) { return execSync(cmd, { encoding: "utf8", maxBuffer: 64e6, ...opts }); }
function ae(script) {
  const loader = `$.evalFile("${script}");`.replace(/"/g, '\\"');
  return sh(`osascript -e 'with timeout of 300 seconds' -e 'tell application "${AE_APP}" to DoScript "${loader}"' -e 'end timeout'`);
}

const scr = path.join(HERE, "engine", "inplace_prep.jsx");
console.log("running", scr);
ae(scr);

// Wait for log
execSync("sleep 5");
const logPath = path.join(HERE, "agent", "runs", "2026-08-04T18-59-30", "prep4.log");
if (fs.existsSync(logPath)) {
  console.log(fs.readFileSync(logPath, "utf8").replace(/\r/g, "\n"));
} else {
  console.log("(no log file)");
}
