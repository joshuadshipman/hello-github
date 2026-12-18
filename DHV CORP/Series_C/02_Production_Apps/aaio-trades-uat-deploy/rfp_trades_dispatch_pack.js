// rfp_trades_dispatch_pack.js
// Exported metadata for the HVAC trades dispatch pack
module.exports = {
    name: "RFP Trades Dispatch Pack",
    version: "1.0.0",
    description: "Multi‑Site Municipal Trades Dispatch & 24/7 AI Voice Intake demo pack",
    author: "DHV CORP"
};

// Self‑test mode
if (process.argv.includes("--self-test")) {
    const fs = require("fs");
    const path = require("path");
    const assert = require("assert");
    const vm = require("vm");

    // 1. Verify the file exists
    const filePath = path.resolve(__filename);
    assert.ok(fs.existsSync(filePath), "File does not exist");

    // 2. Verify non‑empty size
    const stats = fs.statSync(filePath);
    assert.ok(stats.isFile(), "Path is not a file");
    assert.ok(stats.size > 0, "File is empty");

    // 3. Verify valid JavaScript syntax
    const code = fs.readFileSync(filePath, "utf8");
    try {
        new vm.Script(code, { filename: filePath });
    } catch (e) {
        assert.fail(`Syntax error in ${filePath}: ${e.message}`);
    }

    // 4. Verify exported keys/values
    const exported = require(filePath);
    const expected = {
        name: "RFP Trades Dispatch Pack",
        version: "1.0.0",
        description: "Multi‑Site Municipal Trades Dispatch & 24/7 AI Voice Intake demo pack",
        author: "DHV CORP"
    };
    for (const [key, val] of Object.entries(expected)) {
        assert.ok(Object.prototype.hasOwnProperty.call(exported, key), `Missing export: ${key}`);
        assert.strictEqual(exported[key], val, `Export ${key} has unexpected value`);
    }

    // All checks passed
    process.exit(0);
}