// R3 resume probe — proves the ExtendScript engine EXECUTES, not just answers.
// Writes a side-effect file; a dead engine returns DoScript OK and writes nothing.
(function () {
  var out = new File("/Users/mugilansakthivel/Developer/learning/caption-engine/engine/truth/out/probe_r3.txt");
  var pref = -1;
  try {
    pref = app.preferences.getPrefAsLong("Main Pref Section v2", "Pref_SCRIPTING_FILE_NETWORK_SECURITY");
  } catch (e1) {
    try {
      pref = app.preferences.getPrefAsLong("Main Pref Section", "Pref_SCRIPTING_FILE_NETWORK_SECURITY");
    } catch (e2) { pref = -2; }
  }
  out.open("w");
  out.write("alive " + new Date().toString() + " ae=" + app.version + " scriptFileNetworkPref=" + pref);
  out.close();
})();
