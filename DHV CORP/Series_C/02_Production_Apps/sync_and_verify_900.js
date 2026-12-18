const fs = require('fs');
const path = require('path');
const mv900 = require('./multi_vertical_900_calls_engine');

const srcDir = __dirname;
const parentDir = path.join(__dirname, '..');

// 1. Write 3 x 300-Call JSON Databases to both angel-voice-server and 02_Production_Apps
const out1 = mv900.writeAll300CallJsonFilesToDisk(srcDir);
const out2 = mv900.writeAll300CallJsonFilesToDisk(parentDir);
console.log('JSON_DBS_WRITTEN:', JSON.stringify(out1));

// 2. Sync JS modules to 02_Production_Apps
const filesToSync = [
  'multi_vertical_900_calls_engine.js',
  'prezi_sales_tour_and_datasets_engine.js',
  'post_call_dashboard.js',
  'jd_executive_review_hub_engine.js',
  'test_new_directives.js'
];
for (const f of filesToSync) {
  fs.copyFileSync(path.join(srcDir, f), path.join(parentDir, f));
}
console.log('SYNCED_MODULES:', filesToSync.length);

// 3. Run test_new_directives.js
require('./test_new_directives');
