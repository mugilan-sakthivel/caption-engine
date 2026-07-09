#!/usr/bin/env node
// Caption Engine agent CLI.
//   node caption.mjs run <video> --style <name> [--lang <code>] [--from-pages]
// Pipeline: probe -> transcribe (ElevenLabs Scribe) -> compose (claude -p, obeys
// template profile) -> assemble (AE via osascript) -> render (aerender) -> verify
// (frame extraction + checks). Every artifact lands in agent/runs/<timestamp>/.

import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// GUI-launched processes (AE panel) get a bare PATH — ensure homebrew tools resolve
process.env.PATH = `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || "/usr/bin:/bin"}`;
const AERENDER = "/Applications/Adobe After Effects 2026/aerender";
const AE_APP = "Adobe After Effects 2026";

function die(msg) { console.error("FATAL: " + msg); process.exit(1); }
function log(step, msg) { console.log(`[${step}] ${msg}`); }

// cost meter — rates configurable in agent/.env (USD): GPT_IN_PER_M, GPT_OUT_PER_M, SCRIBE_PER_HOUR
const COST = { inTok: 0, outTok: 0, scribeSec: 0 };
function meterAI(usage) { if (usage) { COST.inTok += usage.promptTokens || usage.inputTokens || 0; COST.outTok += usage.completionTokens || usage.outputTokens || 0; } }
function costReport() {
  const env = fs.existsSync(path.join(HERE, ".env")) ? fs.readFileSync(path.join(HERE, ".env"), "utf8") : "";
  const rate = (k, d) => parseFloat((env.match(new RegExp(k + "=([\\d.]+)")) || [])[1] || d);
  const usd = (COST.inTok / 1e6) * rate("GPT_IN_PER_M", 1.25) + (COST.outTok / 1e6) * rate("GPT_OUT_PER_M", 10) + (COST.scribeSec / 3600) * rate("SCRIBE_PER_HOUR", 0.40);
  return { ...COST, estUSD: Math.round(usd * 10000) / 10000 };
}
function sh(cmd, opts = {}) { return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }); }

// ---------- args ----------
const args = process.argv.slice(2);
if (args[0] !== "run" || !args[1]) die("usage: node caption.mjs run <video>|--from-comp <comp> --style <name> [--lang en] [--from-pages] [--composer gpt|claude]");
// --from-comp: caption the OPEN project's comp AS EDITED — render the comp itself
// (picture + edited audio, comp time) and run the pipeline on that render, so cuts,
// retimed segments, and scaling are what the viewer actually sees.
const fromComp = args.includes("--from-comp") ? args[args.indexOf("--from-comp") + 1] : null;
let videoPath = fromComp ? null : path.resolve(args[1]);
let compInfo = null; // set by the --from-comp export (comp facts + video segment map)
const styleName = args[args.indexOf("--style") + 1];
const lang = args.includes("--lang") ? args[args.indexOf("--lang") + 1] : null;
const fromPages = args.includes("--from-pages");
const composer = args.includes("--composer") ? args[args.indexOf("--composer") + 1] : "gpt";
const noRender = args.includes("--no-render");
// --inplace: build captions into the OPEN AE project's comp (no video import, no render, no save)
const inplace = args.includes("--inplace") || !!fromComp;
let targetComp = args.includes("--target-comp") ? args[args.indexOf("--target-comp") + 1] : (fromComp || null);
const targetLayerIndex = args.includes("--target-layer") ? parseInt(args[args.indexOf("--target-layer") + 1]) : 1;
const layerStart = args.includes("--layer-start") ? parseFloat(args[args.indexOf("--layer-start") + 1]) : 0;
if (inplace && !targetComp) die("--inplace requires --target-comp");
if (!fromComp && !fs.existsSync(videoPath)) die("video not found: " + videoPath);

const registry = JSON.parse(fs.readFileSync(path.join(HERE, "templates.json"), "utf8"));
const tpl = registry[styleName];
if (!tpl) die(`unknown style "${styleName}" — have: ${Object.keys(registry).join(", ")}`);
const R = (p) => path.resolve(HERE, p); // registry paths are relative to agent/

const runDir = path.join(HERE, "runs", new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
fs.mkdirSync(runDir, { recursive: true });
log("run", `artifacts -> ${runDir}`);

// ---------- 0b. --from-comp: render the edited comp to a preview ----------
if (fromComp) {
  const ENGINE0 = path.resolve(HERE, "../engine");
  const xpOut = path.join(runDir, "comp_info.json");
  const xpLog = path.join(runDir, "comp_export.log");
  fs.writeFileSync(path.join(ENGINE0, "comp_export_params.json"),
    JSON.stringify({ compName: fromComp, previewBase: path.join(runDir, "comp_preview"), outJson: xpOut, logPath: xpLog }, null, 2));
  log("comp", `rendering "${fromComp}" inside your open AE (render queue) — the preview carries the comp's own edited picture + audio ...`);
  sh(`osascript -e 'with timeout of 600 seconds' -e 'tell application "${AE_APP}" to DoScriptFile "${path.join(ENGINE0, "comp_export.jsx")}"' -e 'end timeout'`);
  const xl = fs.existsSync(xpLog) ? fs.readFileSync(xpLog, "utf8").replace(/\r/g, "\n") : "no export log";
  if (!/\bOK\b/.test(xl)) die("comp export failed: " + xl.trim());
  compInfo = JSON.parse(fs.readFileSync(xpOut, "utf8"));
  targetComp = compInfo.comp;
  videoPath = compInfo.preview;
  log("comp", `edited audio exported + ${compInfo.segments.length} video segment(s) mapped — no video render needed`);
}

// ---------- 1. probe ----------
const probe = JSON.parse(sh(`ffprobe -v error -print_format json -show_format -show_streams "${videoPath}"`));
const vstream = probe.streams.find((s) => s.codec_type === "video");
// comp dims are template-native (text sizes/positions live in that space);
// the source video is scaled to fit by the assembler (V.width / V.srcWidth)
// --from-comp previews are audio-only: picture facts come from the comp itself.
const video = {
  path: videoPath,
  srcWidth: compInfo ? compInfo.w : vstream.width, srcHeight: compInfo ? compInfo.h : vstream.height,
  width: tpl.compWidth || (compInfo ? compInfo.w : vstream.width), height: tpl.compHeight || (compInfo ? compInfo.h : vstream.height),
  fps: compInfo ? Math.round(compInfo.fps * 100) / 100 : Math.round(eval(vstream.r_frame_rate) * 100) / 100,
  duration: Math.round(parseFloat(probe.format.duration) * 1000) / 1000,
};
log("probe", `${video.srcWidth}x${video.srcHeight} @${video.fps} ${video.duration}s${compInfo ? " (comp facts + edited audio)" : ""}`);

// ---------- 1b. scene luminance in the caption zone ----------
// Styles with light/dark color variants must pick by contrast against the actual
// scene. Measured per second in the band where captions live (center, y 50-88%).
// 0 = black, 255 = white. Measured facts are the harness's job, never the model's.
// Measured over segments: each {file, ss (source seek), dur, offset (comp time)}.
// Plain video = one segment covering the whole file. --from-comp = the comp's own
// video layers, measured straight from their SOURCE files — no video render.
function measureSegments() {
  if (!compInfo) return [{ file: videoPath, ss: 0, dur: video.duration, offset: 0 }];
  const end = Math.min(compInfo.workStart + compInfo.workDur, compInfo.dur);
  return compInfo.segments
    .map((s) => {
      const a = Math.max(s.in, compInfo.workStart), b = Math.min(s.out, end);
      return { file: s.file, ss: a - s.start, dur: b - a, offset: a };
    })
    .filter((s) => s.dur > 0.1 && fs.existsSync(s.file));
}
function lumaTimeline(segs) {
  const perSec = {};
  for (const g of segs) {
    const raw = sh(`ffmpeg -v error -ss ${g.ss.toFixed(3)} -t ${g.dur.toFixed(3)} -i "${g.file}" -vf "crop=iw*0.8:ih*0.38:iw*0.1:ih*0.5,fps=2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - 2>/dev/null`);
    let t = 0;
    for (const line of raw.split("\n")) {
      const mt = line.match(/pts_time:([\d.]+)/);
      if (mt) { t = parseFloat(mt[1]); continue; }
      const mv = line.match(/YAVG=([\d.]+)/);
      if (mv) (perSec[Math.floor(t + g.offset)] ||= []).push(parseFloat(mv[1]));
    }
  }
  return Object.keys(perSec).map(Number).sort((a, b) => a - b)
    .map((s) => `${s}s:${Math.round(perSec[s].reduce((a, b) => a + b, 0) / perSec[s].length)}`)
    .join(" ");
}
const SEGS = measureSegments();
let sceneLuma = "";
try {
  sceneLuma = lumaTimeline(SEGS);
  log("luma", `caption-zone scene luminance measured (${sceneLuma.split(" ").length} samples, ${SEGS.length} segment(s))`);
} catch (eL) { log("luma", "luminance measurement failed — composing without it"); }

// ---------- 1c. scene cuts ----------
// Editors align caption pages with shot changes. Measured, fed to the composer.
// In comp mode every segment seam IS a cut (the editor's own edit points), plus
// any shot changes inside a segment's source footage.
let sceneCuts = "";
try {
  const cuts = new Set();
  if (compInfo) for (const g of SEGS) { if (g.offset > 0.05) cuts.add(Math.round(g.offset * 100) / 100); }
  for (const g of SEGS) {
    const raw = sh(`ffmpeg -v error -ss ${g.ss.toFixed(3)} -t ${g.dur.toFixed(3)} -i "${g.file}" -vf "select='gt(scene,0.3)',metadata=print:key=lavfi.scene_score:file=-" -f null - 2>/dev/null`);
    for (const m of raw.matchAll(/pts_time:([\d.]+)/g)) cuts.add(Math.round((parseFloat(m[1]) + g.offset) * 100) / 100);
  }
  sceneCuts = [...cuts].sort((a, b) => a - b).join(", ");
  log("cuts", `scene cuts at: ${sceneCuts || "(none)"}`);
} catch (eC) { log("cuts", "cut detection failed — composing without it"); }

let pagesOut;
if (fromPages) {
  log("compose", "using existing pages file (--from-pages)");
  pagesOut = JSON.parse(fs.readFileSync(R(tpl.pagesPath), "utf8"));
} else {
  // ---------- 2. transcribe ----------
  const key = process.env.ELEVENLABS_API_KEY ||
    (fs.existsSync(path.join(HERE, ".env")) &&
      (fs.readFileSync(path.join(HERE, ".env"), "utf8").match(/ELEVENLABS_API_KEY=(\S+)/) || [])[1]);
  if (!key) die("no ELEVENLABS_API_KEY (env or agent/.env)");
  const audio = path.join(runDir, "audio.mp3");
  sh(`ffmpeg -y -v error -i "${videoPath}" -vn -ac 1 -ar 16000 "${audio}"`);
  const form = ["-F", "model_id=scribe_v1", "-F", `file=@${audio}`, "-F", "timestamps_granularity=word"];
  if (lang) form.push("-F", `language_code=${lang}`);
  const scribeRaw = execFileSync("curl", ["-s", "-X", "POST", "https://api.elevenlabs.io/v1/speech-to-text",
    "-H", `xi-api-key: ${key}`, ...form], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  fs.writeFileSync(path.join(runDir, "transcript.json"), scribeRaw);
  const scribe = JSON.parse(scribeRaw);
  if (!scribe.words) die("transcription failed: " + scribeRaw.slice(0, 300));
  COST.scribeSec += video.duration;
  const words = scribe.words.filter((w) => w.type === "word")
    .map((w) => ({ w: w.text, s: Math.round(w.start * 100) / 100, e: Math.round(w.end * 100) / 100 }));
  log("transcribe", `${words.length} words, lang=${scribe.language_code}`);

  // ---------- 3. compose (claude -p, must obey the template profile) ----------
  const profile = tpl.profile ? fs.readFileSync(R(tpl.profile), "utf8") : "{}";
  // format example: for AI templates ALWAYS the current generation's verified self-test
  // pages (the only format the current assembler certifiably reads); stale
  // video_pages from an older generation must never define the format.
  const examplePath = (tpl.aiTemplate && tpl.examplePath && fs.existsSync(R(tpl.examplePath)))
    ? R(tpl.examplePath)
    : R(tpl.pagesPath);
  const example = fs.readFileSync(examplePath, "utf8");
  const prompt = `You are the caption composer for a template-driven caption engine.

TEMPLATE PROFILE (the grammar you MUST obey — rhythm, emphasis rate/shapes, layout):
${profile}

WORD-LEVEL TRANSCRIPT (spoken words with start/end seconds):
${JSON.stringify(words)}

VIDEO: ${JSON.stringify(video)}

SCENE LUMINANCE IN THE CAPTION ZONE (measured, 0=black 255=white, per second):
${sceneLuma || "(unavailable)"}

SCENE CUTS (measured shot changes, seconds): ${sceneCuts || "(none detected)"}

SCENE-CUT LAW: captions follow the VOICE — a page persists over a B-roll cut while
its words are still being spoken (that is this genre's normal voice-over captioning).
But if a page's last word ENDS before a cut that falls inside its window, end the
page at that cut instead of letting it hang silently over the new shot. Prefer
starting a page exactly on a cut when the first word starts within 0.3s of one.

SCENE-CONTRAST LAW (hard, overrides variant habits but never invents colors outside
the profile): if the profile has more than one text color variant, pick each page's
variant by contrast with the measured luminance during that page's time window.
Variant luma = (0.299*R + 0.587*G + 0.114*B) * 255 from its fill. Require
|variant luma - scene luma| >= 60 unless the style always places a scrim/backdrop
behind that variant. Dark variants are for BRIGHT scenes only; light/gold variants
for DARK scenes. Never place a dark variant on a scene reading below 100.

FORMAT EXAMPLE (an approved pages file for this template — match its exact JSON shape, but compose fresh pages for THIS transcript):
${example}

Rules (universal mechanics only — the STYLE's law lives in the profile):
- THE PROFILE'S "composition" SECTION IS HARD LAW. Words-per-page, lines-per-page,
  words-per-line, standalone-word rule, emphasis rate/count/position, casing and
  punctuation policy, page rhythm, and every item in its "never" list — obey them
  exactly. They differ per style; do not import habits from any other style. If
  the profile marks a rule low-confidence, act conservatively within it.
- PHRASE BOUNDARIES ARE PAGE BOUNDARIES: a page must never contain the end of one
  sentence/clause and the beginning of the next. Break pages at punctuation and at
  word gaps > 0.3s in the transcript timestamps, splitting long phrases at natural
  sub-phrases.
- The format example may show only one page — that is a FORMAT sample, not a
  rhythm sample; page rhythm comes from the profile.
- Pages are back-to-back: each page's "in" = previous page's "out"; first page starts at first word; last page ends at video duration.
- Emphasis: follow the profile's rate and shapes. Use *asterisks* around emphasized text (akarshana format) or the per-word flags (ephaphra format), matching the example's mechanism.
- Line breaks and indent spaces follow the staggered style shown in the example.
- Keep the "video" block updated with the VIDEO values above. Keep "aep"/"srcComp"/master fields exactly as in the example.
- If the profile lists icons and the template supports them, place 2-4 on topically matching pages using icon names from the example.
- Translate to English if the transcript is another language, keeping caption-style punchy phrasing.

Output ONLY the JSON document. No markdown fences, no commentary.`;
  fs.writeFileSync(path.join(runDir, "compose_prompt.txt"), prompt);
  let composed;
  if (composer === "claude") {
    log("compose", "calling claude -p ...");
    composed = execFileSync("claude", ["-p", prompt], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 300000 });
  } else {
    const model = process.env.COMPOSER_MODEL || "gpt-5.5";
    log("compose", `calling ${model} via Vercel AI SDK ...`);
    const envFile = path.join(HERE, ".env");
    if (!process.env.OPENAI_API_KEY && fs.existsSync(envFile)) {
      const m = fs.readFileSync(envFile, "utf8").match(/OPENAI_API_KEY=(\S+)/);
      if (m) process.env.OPENAI_API_KEY = m[1];
    }
    const { generateText } = await import("ai");
    const { openai } = await import("@ai-sdk/openai");
    const res = await generateText({ model: openai(model), prompt, maxRetries: 2, temperature: 0 });
    meterAI(res.usage);
    composed = res.text;
  }
  composed = composed.trim().replace(/^```(json)?/, "").replace(/```$/, "").trim();
  try { pagesOut = JSON.parse(composed); } catch (e) { die("compose returned invalid JSON:\n" + composed.slice(0, 500)); }
  // templates invent their own schema — the page array may live under any key
  const pageArr = pagesOut.pages || pagesOut.elements ||
    Object.values(pagesOut).find((v) => Array.isArray(v) && v.length && typeof v[0] === "object");
  if (!pageArr || !pageArr.length) die("compose returned no page array (keys: " + Object.keys(pagesOut).join(",") + ")");
  pagesOut.video = video; // measured facts are the harness's job, never the model's

  // conformance gate: check the composition against the style's own law; repair once
  if (tpl.profile) {
    const { generateText } = await import("ai");
    const { openai } = await import("@ai-sdk/openai");
    const model = process.env.COMPOSER_MODEL || "gpt-5.5";
    const auditPrompt = `You are a conformance auditor for a caption style.
THE STYLE'S LAW (profile):\n${profile}\n
THE COMPOSED PAGES:\n${JSON.stringify(pageArr)}\n
SCENE LUMINANCE IN THE CAPTION ZONE (measured, 0=black 255=white, per second):\n${sceneLuma || "(unavailable)"}\n
Check every page against the profile's composition section (words/lines per page,
standalone-word rule, emphasis rate/count/position, casing/punctuation policy,
page rhythm, the "never" list) and its speechCoupling law if present. Also check
scene contrast: a page using a dark color variant on a scene reading below 100
luma (or a light variant above 180 with no scrim) is a violation. Output ONLY
JSON: {"violations": ["page 3: ..."], "pass": true|false}. Empty violations = pass.`;
    const audit = await generateText({ model: openai(model), prompt: auditPrompt, maxRetries: 2, temperature: 0 });
    meterAI(audit.usage);
    let verdict = { pass: true, violations: [] };
    try { verdict = JSON.parse(audit.text.trim().replace(/^```(json)?/, "").replace(/```$/, "").trim()); } catch (eV) {}
    fs.writeFileSync(path.join(runDir, "conformance.json"), JSON.stringify(verdict, null, 2));
    if (!verdict.pass && verdict.violations?.length) {
      log("conform", `${verdict.violations.length} violations — repairing: ${verdict.violations[0]}`);
      const repair = await generateText({
        model: openai(model), maxRetries: 2, temperature: 0,
        prompt: prompt + `\n\nYour previous composition had these violations of the style's law:\n- ${verdict.violations.join("\n- ")}\nPrevious composition:\n${JSON.stringify(pagesOut)}\n
REPAIR SURGICALLY: edit ONLY the specific pages/fields named in the violations
(e.g. swap a master or fill, adjust one duration). Every page NOT named in a
violation must be copied through BYTE-IDENTICAL — same text, timing, masters,
positions, reveals. Do not re-compose, re-phrase, or re-time anything that was
not flagged. Output the corrected FULL JSON document only.`,
      });
      meterAI(repair.usage);
      try {
        const fixed = JSON.parse(repair.text.trim().replace(/^```(json)?/, "").replace(/```$/, "").trim());
        if (fixed.pages?.length) { pagesOut = fixed; pagesOut.video = video; log("conform", "repaired"); }
      } catch (eR) { log("conform", "repair unparseable — keeping original composition"); }
    } else log("conform", "composition conforms to the style's law");
  }

  fs.writeFileSync(path.join(runDir, "pages.json"), JSON.stringify(pagesOut, null, 2));
  fs.writeFileSync(R(tpl.pagesPath), JSON.stringify(pagesOut, null, 2));
  log("compose", `${pageArr.length} pages`);
}

// ---------- 4. assemble (AE) ----------
function ae(scriptPath) {
  return sh(`osascript -e 'with timeout of 600 seconds' -e 'tell application "${AE_APP}" to DoScriptFile "${scriptPath}"' -e 'end timeout'`);
}
// AI-generated templates read a params contract instead of hardcoded paths
if (inplace) {
  if (!tpl.aiTemplate) die("--inplace requires an AI template (has the inplace contract)");
  const ENGINE = path.resolve(HERE, "../engine");
  const ipParams = path.join(ENGINE, "inplace_params.json");
  const prepLog = path.join(runDir, "prep.log"), nestLog = path.join(runDir, "nest.log");
  fs.writeFileSync(ipParams, JSON.stringify({
    templateAep: tpl.preOpenAep, srcComp: tpl.srcComp, capsComp: "CE_CAPTIONS",
    w: tpl.compWidth, h: tpl.compHeight, fps: video.fps, dur: video.duration,
    targetComp, targetLayerIndex, layerStart, prepLog, nestLog,
  }, null, 2));
  ae(path.join(ENGINE, "inplace_prep.jsx"));
  const pl = fs.existsSync(prepLog) ? fs.readFileSync(prepLog, "utf8").replace(/\r/g, "\n") : "no prep log";
  if (!/\bOK\b/.test(pl)) die("inplace prep failed: " + pl);
  log("inplace", "captions comp ready in your open project");

  fs.writeFileSync(R(tpl.paramsPath), JSON.stringify({
    mode: "inplace", pagesPath: R(tpl.pagesPath), srcComp: tpl.srcComp, masterLayer: null,
    outComp: "CE_CAPTIONS", video, logPath: R(tpl.assemblerLog), saveAs: null,
  }, null, 2));
  fs.rmSync(R(tpl.assemblerLog), { force: true });
  ae(R(tpl.assembler));
  let ilog = "";
  for (let i = 0; i < 20; i++) {
    execSync("sleep 2");
    ilog = fs.existsSync(R(tpl.assemblerLog)) ? fs.readFileSync(R(tpl.assemblerLog), "utf8").replace(/\r/g, "\n") : "";
    if (/\bOK\b|ERROR/.test(ilog)) break;
  }
  if (!/\bOK\b/.test(ilog)) die("inplace assembly failed:\n" + ilog.split("\n").slice(-6).join("\n"));
  log("inplace", "captions built");

  ae(path.join(ENGINE, "inplace_nest.jsx"));
  const nlg = fs.existsSync(nestLog) ? fs.readFileSync(nestLog, "utf8").replace(/\r/g, "\n") : "no nest log";
  if (!/\bOK\b/.test(nlg)) die("nesting failed: " + nlg);
  const c1 = costReport();
  fs.writeFileSync(path.join(runDir, "cost.json"), JSON.stringify(c1, null, 2));
  console.log(`\nDONE (in-place)\n  captions are in comp "${targetComp}" as layer CAPTIONS — scrub and edit live.\n  run: ${runDir}\n  cost: ~$${c1.estUSD} (${c1.inTok} in / ${c1.outTok} out tok, ${Math.round(c1.scribeSec)}s ASR)`);
  process.exit(0);
}
if (tpl.aiTemplate) {
  fs.writeFileSync(R(tpl.paramsPath), JSON.stringify({
    mode: "video", pagesPath: R(tpl.pagesPath), srcComp: tpl.srcComp, masterLayer: null,
    outComp: tpl.mainComp, video, logPath: R(tpl.assemblerLog), saveAs: R(tpl.outAep),
  }, null, 2));
  fs.rmSync(R(tpl.assemblerLog), { force: true });
}
if (tpl.preOpenAep) {
  const opener = path.join(runDir, "open.jsx");
  fs.writeFileSync(opener,
    `try{app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);}catch(e){};app.beginSuppressDialogs();try{app.open(new File(${JSON.stringify(tpl.preOpenAep)}));}catch(e){};app.endSuppressDialogs(false);`);
  ae(opener);
  log("assemble", "template project opened");
}
ae(R(tpl.assembler));
// poll the assembler log for OK/ERROR (ExtendScript writes \r line endings)
let alog = "";
for (let i = 0; i < 30; i++) {
  execSync("sleep 2");
  alog = fs.existsSync(R(tpl.assemblerLog)) ? fs.readFileSync(R(tpl.assemblerLog), "utf8").replace(/\r/g, "\n") : "";
  if (/\bOK\b|ERROR/.test(alog)) break;
}
fs.writeFileSync(path.join(runDir, "assemble.log"), alog);
if (!/\bOK\b/.test(alog)) die("assembly failed:\n" + alog.split("\n").slice(-8).join("\n"));
log("assemble", alog.split("\n").filter(Boolean).length - 2 + " log lines, OK");

// ---------- 5. render ----------
if (noRender) {
  const c2 = costReport();
  fs.writeFileSync(path.join(runDir, "cost.json"), JSON.stringify(c2, null, 2));
  console.log(`\nDONE (no-render)\n  aep: ${R(tpl.outAep)}\n  run: ${runDir}\n  cost: ~$${c2.estUSD} (${c2.inTok} in / ${c2.outTok} out tok, ${Math.round(c2.scribeSec)}s ASR)`);
  process.exit(0);
}
const outMp4 = path.join(runDir, "output.mp4");
log("render", "aerender ...");
sh(`"${AERENDER}" -project "${R(tpl.outAep)}" -comp "${tpl.mainComp}" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" -output "${outMp4}"`, { maxBuffer: 64 * 1024 * 1024 });
if (!fs.existsSync(outMp4)) die("render produced no file");
const outProbe = JSON.parse(sh(`ffprobe -v error -print_format json -show_format "${outMp4}"`));
log("render", `${(fs.statSync(outMp4).size / 1e6).toFixed(1)} MB, ${parseFloat(outProbe.format.duration).toFixed(2)}s`);

// ---------- 6. verify ----------
const framesDir = path.join(runDir, "frames");
fs.mkdirSync(framesDir, { recursive: true });
const checks = [];
const durDelta = Math.abs(parseFloat(outProbe.format.duration) - video.duration);
checks.push(`duration match: ${durDelta < 0.5 ? "PASS" : "FAIL (" + durDelta.toFixed(2) + "s off)"}`);
const pages = pagesOut.pages || pagesOut.elements || Object.values(pagesOut).find((v) => Array.isArray(v) && v.length) || [];
const sampleTs = pages.filter((_, i) => i % Math.ceil(pages.length / 6) === 0)
  .map((p) => ((p.in ?? p.start ?? (p.t ? p.t[0] : 1)) + (p.out ?? p.end ?? (p.t ? p.t[1] : 2))) / 2)
  .filter((t) => isFinite(t));
for (const t of sampleTs) sh(`ffmpeg -y -v error -ss ${t.toFixed(2)} -i "${outMp4}" -frames:v 1 -vf scale=540:960 "${framesDir}/f_${t.toFixed(1)}.jpg"`);
checks.push(`sampled ${sampleTs.length} page-midpoint frames -> ${framesDir}`);
fs.writeFileSync(path.join(runDir, "verify.txt"), checks.join("\n"));
log("verify", checks.join(" | "));

const c3 = costReport();
fs.writeFileSync(path.join(runDir, "cost.json"), JSON.stringify(c3, null, 2));
console.log(`\nDONE\n  video: ${outMp4}\n  aep:   ${R(tpl.outAep)}\n  run:   ${runDir}\n  cost: ~$${c3.estUSD} (${c3.inTok} in / ${c3.outTok} out tok, ${Math.round(c3.scribeSec)}s ASR)`);
