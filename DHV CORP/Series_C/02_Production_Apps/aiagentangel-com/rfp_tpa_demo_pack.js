// rfp_tpa_demo_pack.js
// Exported metadata for the RFP demo pack
const metadata = {
  id: "RFP-CLAIMS-TPA-BUILD-AND-OUTREACH-01",
  priority: "P0",
  title: "Claims TPA & RMIS Build + Direct Market-Back Pack",
  description:
    "Build reusable Municipal & State TPA Claims Intake + Electronic Loss-Run & Reserve-Tracking demo pack.",
  version: "1.0.0",
  // list of target outreach packets (sample)
  packets: [
    "Modesto RFP-00121",
    "Chicago Dept. of Law 75387027-CHI",
    "Indiana MB-10583",
    "Hayward SB-HAY-WC",
    "Gloucester County SB-GC-TPA",
    "San Joaquin BID #26328",
    "NMPSIA NMPSIA-WC-26",
    "Frederick County RFP #27-186",
    "CDSS RFP #27-3001",
    "CTA RMIS #B26OP04192"
  ]
};

module.exports = metadata;

// ---------- Self‑test ----------
if (process.argv.includes("--self-test")) {
  const fs = require("fs");
  const path = require("path");
  const assert = require("assert");
  const vm = require("vm");

  (function runTests() {
    try {
      // 1. Verify file existence and non‑empty size
      const filePath = path.resolve(__filename);
      const stats = fs.statSync(filePath);
      assert.ok(stats.isFile(), "File does not exist");
      assert.ok(stats.size > 0, "File is empty");

      // 2. Verify syntactic validity
      const code = fs.readFileSync(filePath, "utf8");
      new vm.Script(code, { filename: filePath });

      // 3. Verify exported keys/values
      const exported = require(filePath);
      assert.strictEqual(
        exported.id,
        "RFP-CLAIMS-TPA-BUILD-AND-OUTREACH-01",
        "Incorrect id"
      );
      assert.strictEqual(exported.priority, "P0", "Incorrect priority");
      assert.ok(
        Array.isArray(exported.packets) && exported.packets.length === 10,
        "Packets array missing or incorrect length"
      );

      // 4. Verify that the script resides at the expected location pattern
      const expectedSegment = path.join(
        "DHV CORP",
        "Series_C",
        "02_Production_Apps",
        "aiagentangel-com",
        "rfp_tpa_demo_pack.js"
      );
      assert.ok(
        filePath.includes(expectedSegment),
        "File path does not match expected location"
      );

      // All tests passed
      process.exit(0);
    } catch (e) {
      console.error("Self‑test failed:", e.message);
      process.exit(1);
    }
  })();
}