#!/bin/zsh
# R1 — rescan every template with the CURRENT scanner, so all six scans share
# one provenance. Retries once: a scan issued while AE is still closing the
# previous project comes back empty (observed on swiggy_zomato), and an empty
# scan that is not retried looks exactly like a template with nothing in it.
T=/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth
JSX="$T/scan2.jsx"
scan1(){
python3 - "$T/scan2_params.json" "$2" "$3" "$T/out/$1.scan2.json" <<'PY'
import json,sys
json.dump({"aep":sys.argv[2],"comp":sys.argv[3],"out":sys.argv[4],
           "samplesPerSpan":60,"maxSamplesPerProp":3000},open(sys.argv[1],"w"))
PY
rm -f "$T/out/$1.scan2.json" "$T/out/$1.scan2.trace.txt"
osascript -e 'with timeout of 3000 seconds' \
  -e "tell application \"Adobe After Effects 2026\" to DoScript \"\$.evalFile(\\\"$JSX\\\");\"" \
  -e 'end timeout' >/dev/null 2>&1
python3 -c "import json,sys;json.load(open('$T/out/$1.scan2.json'));sys.exit(0)" 2>/dev/null
}
run(){
  echo "=== $1 $(date +%T)"
  if ! scan1 "$@"; then echo "    retry (first attempt produced no valid scan)"; sleep 5; scan1 "$@"; fi
  if python3 -c "import json;d=json.load(open('$T/out/$1.scan2.json'));print('    OK',d['status'],len(d['layers']),'layers, failed',d.get('streamFailedLayers'))" 2>/dev/null; then :; else echo "    FAILED"; fi
}
run akarshana_ai "/Users/mugilansakthivel/Downloads/Akarshana testimonial 02.aep" "subtitles - akarshana"
run ephaphra_ai  "/Users/mugilansakthivel/Downloads/EPHAPHRA STYLE/ephaphra.aep" "TEXT GLOW + INVERT + ANIMATION"
run viral_new    "/Users/mugilansakthivel/Downloads/Newest Viral Editing Style.aep" "NEWEST viral editing style Linked Comp 01"
run swiggy_zomato "/Users/mugilansakthivel/Downloads/project file/swiggy and zomato.aep" "face"
run attention    "/Users/mugilansakthivel/Downloads/Attention Edit Personal.aep" "Comp 1"
run viral_bj     "/Users/mugilansakthivel/Downloads/After Effect Viral Edit.aep" "Viral 2026 Short Linked Comp 01"
echo "=== DONE $(date +%T)"; ls -la $T/out/*.scan2.json; df -h /Users/mugilansakthivel|tail -1
