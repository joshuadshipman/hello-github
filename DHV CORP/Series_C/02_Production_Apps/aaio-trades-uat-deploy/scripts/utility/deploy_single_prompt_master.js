const fs = require('fs');
const path = require('path');

const brainDir = 'C:\\Users\\17549\\.gemini\\antigravity\\brain\\ada722f3-6beb-4d46-8a36-610730a3d8d1';
const appDir = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';
const approvedBrandDir = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\03_Marketing_Assets\\01_Brand_Identity\\Brand_Assets\\images';
const worktreeDir = 'C:\\Users\\17549\\worktrees\\foreman-claude\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';

const cand1 = path.join(brainDir, 'flagship_single_prompt_candidate_1_1786463131717.png');
const cand2 = path.join(brainDir, 'flagship_single_prompt_candidate_2_1786463141727.png');
const cand3 = path.join(brainDir, 'flagship_single_prompt_candidate_3_1786463151394.png');
const cand4 = path.join(brainDir, 'flagship_single_prompt_candidate_4_1786463160600.png');

// Deploy C1-C4 to r1.jpg - r4.jpg
const map = {
  'r1.jpg': cand1,
  'r2.jpg': cand2,
  'r3.jpg': cand3,
  'r4.jpg': cand4,
  'canonical_mark.jpg': cand1,
  'canonical_flagship.png': cand1,
  'canonical_composite_flagship.png': cand1
};

Object.entries(map).forEach(([t, src]) => {
  const destLocal = path.join(appDir, t);
  fs.copyFileSync(src, destLocal);
  console.log(`Deployed single-prompt candidate to app [${t}]`);

  if (fs.existsSync(worktreeDir)) {
    const destWorktree = path.join(worktreeDir, t);
    fs.copyFileSync(src, destWorktree);
    console.log(`Deployed single-prompt candidate to worktree [${t}]`);
  }
});

// Update approved SOT image in marketing assets
const brandApproved = path.join(approvedBrandDir, 'agentangel_flagship_hero_approved.png');
fs.copyFileSync(cand1, brandApproved);
console.log('Updated approved flagship hero in Brand_Assets:', brandApproved);
