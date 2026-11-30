#!/usr/bin/env node
// Template creator: AI writes the template, the harness verifies it against the
// original's own pages. Usage:
//   node create_template.mjs "<aep>" --comp "<caption comp>" --name <template-name>
//     [--seconds 8] [--threshold 0.93] [--max-iters 3]
// Output: templates_ai/<name>/{profile.json, assembler.jsx, selftest_pages.json,
//         scan.txt, selftest.aep, gt.mov, rec.mov, report.json}

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
process.env.PATH = `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || "/usr/bin:/bin"}`;
const AERENDER = "/Applications/Adobe After Effects 2026/aerender";
const AE_APP = "Adobe After Effects 2026";

function die(m) { console.error("FATAL: " + m); process.exit(1); }
const COST = { inTok: 0, outTok: 0, scribeSec: 0 };
function meterAI(u) { if (u) { COST.inTok += u.promptTokens || u.inputTokens || 0; COST.outTok += u.completionTokens || u.outputTokens || 0; } }
function costLine() {
  const usd = (COST.inTok / 1e6) * 1.25 + (COST.outTok / 1e6) * 10 + (COST.scribeSec / 3600) * 0.4;
  return `~$${(Math.round(usd * 10000) / 10000)} (${COST.inTok} in / ${COST.outTok} out tok, ${Math.round(COST.scribeSec)}s ASR)`;
}
function log(s, m) { console.log(`[${s}] ${m}`); }
function sh(cmd, opts = {}) { return execSync(cmd, { encoding: "utf8", maxBuffer: 64e6, ...opts }); }
// Run a .jsx in AE via INLINE DoScript (read+eval), NOT DoScriptFile — DoScriptFile is
// gated by AE's "Allow Scripts to Write Files and Access Network" preference and fails
// silently (0-byte outputs) when it's off. #includes are inlined so eval() is self-contained.
function ae(script) {
  const loader = `$.evalFile("${script}");`.replace(/"/g, '\\"');
  return sh(`osascript -e 'with timeout of 900 seconds' -e 'tell application "${AE_APP}" to DoScript "${loader}"' -e 'end timeout'`);
}
function readCR(p) { return fs.readFileSync(p, "utf8").replace(/\r/g, "\n"); }

// ---- args ----
const args = process.argv.slice(2);
const aep = path.resolve(args[0] || "");
if (!fs.existsSync(aep)) die("aep not found");
const compName = args[args.indexOf("--comp") + 1];
const name = args[args.indexOf("--name") + 1];
if (!compName || !name) die("--comp and --name required");
const SECONDS = args.includes("--seconds") ? parseFloat(args[args.indexOf("--seconds") + 1]) : 8;
const THRESHOLD = args.includes("--threshold") ? parseFloat(args[args.indexOf("--threshold") + 1]) : 0.93;
const MAX_ITERS = args.includes("--max-iters") ? parseInt(args[args.indexOf("--max-iters") + 1]) : 3;
const audioSrc = args.includes("--audio") ? args[args.indexOf("--audio") + 1] : null; // original's source video/audio for speech-coupling

const DIR = path.join(HERE, "..", "templates_ai", name);
fs.mkdirSync(DIR, { recursive: true });

// ---- OpenAI key ----
const envFile = path.join(HERE, "..", "agent", ".env");
if (!process.env.OPENAI_API_KEY && fs.existsSync(envFile)) {
  const m = fs.readFileSync(envFile, "utf8").match(/OPENAI_API_KEY=(\S+)/);
  if (m) process.env.OPENAI_API_KEY = m[1];
}
const MODEL = process.env.CREATOR_MODEL || "gpt-5.5";

// ---- 1. scan ----
const scanPath = path.join(DIR, "scan.txt");
fs.writeFileSync(path.join(HERE, "scan_params.json"),
  JSON.stringify({ aep, comp: compName, out: scanPath }));
log("scan", "scanning template comp in AE ...");
ae(path.join(HERE, "scan_template.jsx"));
for (let i = 0; i < 60 && !fs.existsSync(scanPath); i++) sh("sleep 2");
const scan = readCR(scanPath);
if (!scan.includes("SCAN OK")) die("scan failed:\n" + scan.slice(-500));
log("scan", scan.split("\n").length + " lines");

// ---- 2. AI creates the template ----
const guide = fs.readFileSync(path.join(HERE, "TEMPLATE_GUIDE.md"), "utf8");
const prims = fs.readFileSync(path.join(HERE, "primitives.jsxinc"), "utf8");
const { generateText } = await import("ai");
const { openai } = await import("@ai-sdk/openai");

function parseBlocks(text) {
  const grab = (tag) => {
    const m = text.match(new RegExp(`===${tag}===\\s*([\\s\\S]*?)(?====[A-Z_]+===|$)`));
    return m ? m[1].trim().replace(/^```[a-z]*\n?/, "").replace(/```$/, "").trim() : null;
  };
  return { profile: grab("PROFILE"), assembler: grab("ASSEMBLER"), pages: grab("SELFTEST_PAGES") };
}

// optional: transcribe the original's own audio so the model can learn the sync law
let speechBlock = "";
if (audioSrc && fs.existsSync(audioSrc)) {
  log("speech", "transcribing the original's audio for speech-coupling ...");
  const key = (fs.readFileSync(envFile, "utf8").match(/ELEVENLABS_API_KEY=(\S+)/) || [])[1];
  const audioMp3 = path.join(DIR, "src_audio.mp3");
  sh(`ffmpeg -y -v error -i "${audioSrc}" -vn -ac 1 -ar 16000 "${audioMp3}"`);
  const raw = sh(`curl -s -X POST "https://api.elevenlabs.io/v1/speech-to-text" -H "xi-api-key: ${key}" -F model_id=scribe_v1 -F file=@"${audioMp3}" -F timestamps_granularity=word`);
  try {
    const j = JSON.parse(raw);
    const words = (j.words || []).filter((w) => w.type === "word")
      .map((w) => `${w.start.toFixed(2)}-${w.end.toFixed(2)} ${w.text}`).join(" | ");
    fs.writeFileSync(path.join(DIR, "src_transcript.json"), raw);
    COST.scribeSec += 60; // approx; scribe bills by audio length
    speechBlock = `\n\n## SPOKEN WORDS of the original's audio (start-end word) — correlate with caption layer in/outs to derive the speechCoupling law:\n${words}\n(language: ${j.language_code})`;
    log("speech", `${(j.words || []).length} words transcribed`);
  } catch (e) { log("speech", "transcription failed, continuing without: " + e.message); }
}

const baseMessages = [{
  role: "user",
  content:
    guide +
    "\n\n## PRIMITIVES LIBRARY (CE.*) available to your assembler:\n```\n" + prims + "\n```" +
    "\n\n## RUNTIME NOTES\n" +
    `- srcComp name: "${compName}". Self-test excludes icon/aux layers — captions only.\n` +
    `- The verifier renders the first ${SECONDS} seconds; your SELFTEST_PAGES must cover at least that range with the original content.\n` +
    speechBlock +
    "\n\n## THE SCAN\n" + scan,
}];

let messages = [...baseMessages];
let report = { name, comp: compName, iterations: [] };
let passed = false;

for (let iter = 1; iter <= MAX_ITERS; iter++) {
  log("create", `iteration ${iter}: calling ${MODEL} ...`);
  const res = await generateText({ model: openai(MODEL), messages, maxRetries: 2 });
  meterAI(res.usage);
  const blocks = parseBlocks(res.text);
  if (!blocks.profile || !blocks.assembler || !blocks.pages) {
    messages.push({ role: "assistant", content: res.text },
      { role: "user", content: "Your output was missing one of the three ===DELIMITED=== blocks. Re-output all three blocks completely." });
    continue;
  }
  try { JSON.parse(blocks.profile); JSON.parse(blocks.pages); }
  catch (e) {
    messages.push({ role: "assistant", content: res.text },
      { role: "user", content: "PROFILE or SELFTEST_PAGES is not valid JSON: " + e.message + ". Re-output all three blocks." });
    continue;
  }
  fs.writeFileSync(path.join(DIR, "profile.json"), blocks.profile);
  fs.writeFileSync(path.join(DIR, "selftest_pages.json"), blocks.pages);
  const paramsPath = path.join(DIR, "params.json");
  const assembler = blocks.assembler
    .replace(/PRIMITIVES_PATH/g, path.join(HERE, "primitives.jsxinc"))
    .replace(/PARAMS_PATH/g, paramsPath);
  fs.writeFileSync(path.join(DIR, "assembler.jsx"), assembler);

  // ---- 3. self-test ----
  const selftestAep = path.join(DIR, "selftest.aep");
  fs.writeFileSync(path.join(HERE, "prep_params.json"),
    JSON.stringify({ aep, comp: compName, gtComp: "CE_GT", saveAs: selftestAep }));
  log("selftest", "building ground-truth comp ...");
  ae(path.join(HERE, "selftest_prep.jsx"));
  const prepLog = readCR(selftestAep.replace(/\.aep$/, "_prep.log"));
  if (!prepLog.includes("OK")) die("prep failed: " + prepLog);

  const logPath = path.join(DIR, "assembler.log");
  fs.writeFileSync(paramsPath, JSON.stringify({
    mode: "selftest", pagesPath: path.join(DIR, "selftest_pages.json"),
    srcComp: compName, masterLayer: null, outComp: "CE_RECREATION",
    logPath, saveAs: selftestAep,
  }));
  log("selftest", "running generated assembler ...");
  fs.rmSync(logPath, { force: true }); // a stale log from a previous run must never count
  try { ae(path.join(DIR, "assembler.jsx")); } catch (e) { log("selftest", "osascript: " + e.message.split("\n")[0]); }
  sh("sleep 3");
  const alog = fs.existsSync(logPath) ? readCR(logPath) : "(no log written — script likely failed to parse/run)";
  fs.writeFileSync(path.join(DIR, `assembler_iter${iter}.log`), alog);
  if (!/\bOK\b/.test(alog)) {
    log("selftest", "assembler FAILED — feeding error back");
    report.iterations.push({ iter, result: "assembler-error", log: alog.slice(-400) });
    messages.push({ role: "assistant", content: res.text },
      { role: "user", content: "Your assembler failed at runtime. Its log:\n" + alog.slice(-1500) + "\nFix the assembler. Re-output all three blocks completely." });
    continue;
  }

  // ---- 4. render both comps & compare ----
  const gtMov = path.join(DIR, "gt.mov"), recMov = path.join(DIR, "rec.mov");
  fs.rmSync(gtMov, { force: true }); fs.rmSync(recMov, { force: true });
  const endFrame = Math.round(SECONDS * 25); // fps read from scan header is ~25/24; harmless if over
  log("render", "rendering ground truth + recreation ...");
  sh(`"${AERENDER}" -project "${selftestAep}" -comp "CE_GT" -s 0 -e ${endFrame} -OMtemplate "Lossless" -output "${gtMov}"`);
  sh(`"${AERENDER}" -project "${selftestAep}" -comp "CE_RECREATION" -s 0 -e ${endFrame} -OMtemplate "Lossless" -output "${recMov}"`);
  if (!fs.existsSync(recMov) || !fs.existsSync(gtMov)) {
    log("render", "a render produced no file — feeding back");
    report.iterations.push({ iter, result: "render-missing" });
    messages.push({ role: "assistant", content: res.text },
      { role: "user", content: "Your assembler logged OK but the saved project did not contain a renderable '" + "CE_RECREATION" + "' comp (render produced no file). Ensure the comp is created, populated, and CE.saveAs(params.saveAs) runs AFTER all changes. Re-output all three blocks completely." });
    continue;
  }
  // a ground truth with no visible content would trivially match an empty recreation
  const gtLuma = parseFloat(sh(
    `ffmpeg -i "${gtMov}" -vf "signalstats,metadata=print:key=lavfi.signalstats.YAVG" -f null - 2>&1 | grep -o "YAVG=[0-9.]*" | cut -d= -f2 | sort -rn | head -1`).trim() || "0");
  if (gtLuma < 2) {
    die(`ground truth is visually EMPTY in the test window (max frame luma ${gtLuma}). ` +
        `The captions in this comp are likely inside PRECOMPS (not raw text layers) — not yet supported, ` +
        `or they start after --seconds. Refusing to certify a template against nothing.`);
  }
  const ssimOut = sh(`ffmpeg -i "${gtMov}" -i "${recMov}" -lavfi "ssim=stats_file=${path.join(DIR, "ssim.log")}" -f null - 2>&1 | grep "SSIM" || true`);
  const mean = parseFloat((ssimOut.match(/All:([\d.]+)/) || [])[1] || "0");
  log("compare", `mean SSIM = ${mean} (threshold ${THRESHOLD})`);

  // worst frame extraction (for report + feedback)
  const stats = fs.readFileSync(path.join(DIR, "ssim.log"), "utf8").trim().split("\n");
  let worst = { n: 1, v: 1 };
  for (const line of stats) {
    const n = parseInt((line.match(/n:(\d+)/) || [])[1]);
    const v = parseFloat((line.match(/All:([\d.]+)/) || [])[1]);
    if (v < worst.v) worst = { n, v };
  }
  const wt = (worst.n / 25).toFixed(2);
  sh(`ffmpeg -y -v error -ss ${wt} -i "${gtMov}" -frames:v 1 "${path.join(DIR, `worst_gt_i${iter}.png`)}"` + " 2>/dev/null || true");
  sh(`ffmpeg -y -v error -ss ${wt} -i "${recMov}" -frames:v 1 "${path.join(DIR, `worst_rec_i${iter}.png`)}"` + " 2>/dev/null || true");
  report.iterations.push({ iter, result: "compared", meanSSIM: mean, worstFrame: { time: wt, ssim: worst.v } });

  if (mean >= THRESHOLD) { passed = true; report.finalSSIM = mean; break; }

  log("iterate", "below threshold — sending diff evidence back to the model");
  const feedbackContent = [
    { type: "text", text: `Recreation scored mean SSIM ${mean} (need ${THRESHOLD}). Worst frame at t=${wt}s scored ${worst.v}. First image = ORIGINAL, second = YOUR recreation at that moment. Diagnose the differences (layout? sizes? timing? easing? missing animator behavior?) and fix. Re-output all three blocks completely.` },
  ];
  // attach images only if they exist
  const gtPng = path.join(DIR, `worst_gt_i${iter}.png`);
  const recPng = path.join(DIR, `worst_rec_i${iter}.png`);
  if (fs.existsSync(gtPng) && fs.statSync(gtPng).size > 0) feedbackContent.push({ type: "image", image: fs.readFileSync(gtPng) });
  if (fs.existsSync(recPng) && fs.statSync(recPng).size > 0) feedbackContent.push({ type: "image", image: fs.readFileSync(recPng) });
  messages.push({ role: "assistant", content: res.text }, { role: "user", content: feedbackContent });
}

report.passed = passed;
fs.writeFileSync(path.join(DIR, "report.json"), JSON.stringify(report, null, 2));

// ---- 5. register verified template in the agent registry ----
if (passed) {
  const dims = scan.match(/COMP "[^"]+" (\d+)x(\d+)/);
  const regPath = path.join(HERE, "..", "agent", "templates.json");
  const registry = JSON.parse(fs.readFileSync(regPath, "utf8"));
  const rel = (f) => path.relative(path.join(HERE, "..", "agent"), path.join(DIR, f));
  registry[name] = {
    aiTemplate: true,
    profile: rel("profile.json"),
    pagesPath: rel("video_pages.json"),
    examplePath: rel("selftest_pages.json"),
    assembler: rel("assembler.jsx"),
    assemblerLog: rel("assembler_video.log"),
    paramsPath: rel("params.json"),
    outAep: rel("video.aep"),
    mainComp: "MAIN",
    preOpenAep: aep,
    srcComp: compName,
    compWidth: dims ? parseInt(dims[1]) : 1080,
    compHeight: dims ? parseInt(dims[2]) : 1920,
    verifiedSSIM: report.finalSSIM,
  };
  fs.writeFileSync(regPath, JSON.stringify(registry, null, 2));
  // stale pages from a previous generation use the OLD format — must not survive
  fs.rmSync(path.join(DIR, "video_pages.json"), { force: true });
  log("register", `"${name}" added to agent registry (SSIM ${report.finalSSIM})`);
}
report.cost = costLine();
fs.writeFileSync(path.join(DIR, "report.json"), JSON.stringify(report, null, 2));
console.log(`\n${passed ? "✓ TEMPLATE VERIFIED" : "✗ DID NOT PASS"} — ${DIR}/report.json\n  creation cost: ${costLine()}`);
process.exit(passed ? 0 : 1);
