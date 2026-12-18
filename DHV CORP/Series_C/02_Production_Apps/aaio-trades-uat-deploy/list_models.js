const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../../../../.env') });

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error('❌ ERROR: No GEMINI_API_KEY found.');
  process.exit(1);
}

const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${API_KEY}`;

async function listModels() {
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (!data.models) {
      console.error('❌ Failed to retrieve models:', JSON.stringify(data));
      return;
    }
    console.log('✅ AUTHORIZED MODELS:');
    data.models.forEach(m => {
      console.log(`- ${m.name}`);
    });
  } catch (error) {
    console.error('❌ Failed listing models:', error);
  }
}

listModels();
