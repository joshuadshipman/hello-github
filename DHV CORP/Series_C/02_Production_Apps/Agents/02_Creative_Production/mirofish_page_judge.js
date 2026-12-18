// Proxy to canonical _Shared/scripts/mirofish_page_judge.js
const target = require('../../../../_Shared/scripts/mirofish_page_judge.js');
module.exports = target;
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    target.selfTest();
  } else {
    const pageIdx = args.indexOf('--page');
    if (pageIdx !== -1 && args[pageIdx + 1]) {
      const result = target.judgePage(args[pageIdx + 1]);
      console.log(JSON.stringify(result, null, 2));
      process.exit(result.pass ? 0 : 1);
    } else {
      console.log("Usage: node mirofish_page_judge.js --page <file> | --self-test");
      process.exit(2);
    }
  }
}
