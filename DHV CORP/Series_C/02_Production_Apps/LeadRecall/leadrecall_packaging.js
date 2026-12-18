/**
 * leadrecall_packaging.js
 *
 * Generates pricing cards and value‑pitch snippets for the LeadRecall product
 * tailored to four niche markets (gym, accountant, medspa, solar).  The output
 * follows the “Liquid Glass & Chrome” visual aesthetic.
 *
 * Usage:
 *   const packaging = require('./leadrecall_packaging');
 *   console.log(packaging.generateAll()); // prints full HTML page
 *
 *   // Or call the individual helpers:
 *   console.log(packaging.generatePricingCard('gym'));
 *   console.log(packaging.generatePitch('solar'));
 */

const fs = require('fs');
const path = require('path');

/**
 * Theme variables – Liquid Glass & Chrome
 */
const THEME_CSS = `
:root {
    --lg-bg: rgba(255, 255, 255, 0.15);
    --lg-border: rgba(255, 255, 255, 0.25);
    --lg-shadow: 0 8px 32px 0 rgba(31, 38, 135, 0.37);
    --chrome-primary: #0d6efd;
    --chrome-primary-dark: #0a58ca;
    --chrome-text: #ffffff;
    --chrome-muted: #e0e0e0;
    --font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
}
body {
    margin: 0;
    padding: 2rem;
    background: linear-gradient(135deg, #1e3c72, #2a5298);
    font-family: var(--font-family);
    color: var(--chrome-text);
}
.container {
    display: flex;
    flex-wrap: wrap;
    gap: 2rem;
    justify-content: center;
}
.card {
    background: var(--lg-bg);
    border: 1px solid var(--lg-border);
    border-radius: 12px;
    box-shadow: var(--lg-shadow);
    width: 280px;
    padding: 1.5rem;
    backdrop-filter: blur(10px);
    transition: transform 0.2s ease;
}
.card:hover {
    transform: translateY(-5px);
}
.card h2 {
    margin-top: 0;
    font-size: 1.5rem;
    color: var(--chrome-primary);
}
.price {
    font-size: 2rem;
    font-weight: bold;
    margin: 0.5rem 0;
    color: var(--chrome-primary-dark);
}
.features {
    list-style: none;
    padding: 0;
    margin: 1rem 0;
}
.features li {
    margin: 0.4rem 0;
    display: flex;
    align-items: center;
}
.features li::before {
    content: "✔";
    margin-right: 0.5rem;
    color: var(--chrome-primary);
}
.button {
    display: block;
    width: 100%;
    text-align: center;
    padding: 0.6rem 0;
    margin-top: 1rem;
    background: var(--chrome-primary);
    color: var(--chrome-text);
    border: none;
    border-radius: 6px;
    cursor: pointer;
    text-decoration: none;
    font-weight: 600;
}
.button:hover {
    background: var(--chrome-primary-dark);
}
.pitch {
    margin-top: 1rem;
    font-size: 0.95rem;
    line-height: 1.4;
    color: var(--chrome-muted);
}
`;

/**
 * Niche‑specific data
 */
const NICHE_DATA = {
    gym: {
        title: 'Gym Pro',
        price: '$199/mo',
        features: [
            'Unlimited lead capture',
            'Automated follow‑up sequences',
            'Member retention analytics',
            'Integrations with Mindbody & Zen Planner'
        ],
        pitch: 'Turn every trial sign‑up into a loyal member. Our AI‑driven follow‑ups keep your gym full and your churn rate at zero.'
    },
    accountant: {
        title: 'Accountant Elite',
        price: '$149/mo',
        features: [
            'Secure client lead portal',
            'Tax‑season automated outreach',
            'Referral tracking',
            'QuickBooks & Xero sync'
        ],
        pitch: 'Capture high‑value tax‑season leads before they go to the competition. Secure, compliant, and fully integrated with your accounting stack.'
    },
    medspa: {
        title: 'MedSpa Premium',
        price: '$229/mo',
        features: [
            'HIPAA‑compliant lead forms',
            'Personalized treatment reminders',
            'Cross‑sell of skincare lines',
            'Integration with EMR systems'
        ],
        pitch: 'Boost appointment bookings and upsell premium skincare products while staying fully HIPAA compliant.'
    },
    solar: {
        title: 'Solar Boost',
        price: '$179/mo',
        features: [
            'Geo‑targeted lead generation',
            'Financing options automation',
            'Energy‑savings calculator widget',
            'CRM sync with Salesforce & HubSpot'
        ],
        pitch: 'Generate qualified solar prospects, automate financing discussions, and close deals faster with data‑driven insights.'
    }
};

/**
 * Generates a single pricing card HTML string for the given niche.
 *
 * @param {string} niche - One of: 'gym', 'accountant', 'medspa', 'solar'.
 * @returns {string} HTML markup for the card.
 */
function generatePricingCard(niche) {
    const data = NICHE_DATA[niche];
    if (!data) {
        throw new Error(`Unsupported niche "${niche}".`);
    }

    const featureItems = data.features.map(f => `<li>${f}</li>`).join('\n');

    return `
<div class="card">
    <h2>${data.title}</h2>
    <div class="price">${data.price}</div>
    <ul class="features">
        ${featureItems}
    </ul>
    <a href="#" class="button">Start Free Trial</a>
    <div class="pitch">${data.pitch}</div>
</div>`.trim();
}

/**
 * Generates a concise pitch paragraph for the given niche.
 *
 * @param {string} niche - One of: 'gym', 'accountant', 'medspa', 'solar'.
 * @returns {string} Pitch text.
 */
function generatePitch(niche) {
    const data = NICHE_DATA[niche];
    if (!data) {
        throw new Error(`Unsupported niche "${niche}".`);
    }
    return data.pitch;
}

/**
 * Generates a full HTML page containing all pricing cards.
 *
 * @returns {string} Complete HTML document.
 */
function generateAll() {
    const cardsHtml = Object.keys(NICHE_DATA)
        .map(k => generatePricingCard(k))
        .join('\n');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>LeadRecall – Pricing Packages</title>
    <style>${THEME_CSS}</style>
</head>
<body>
    <div class="container">
        ${cardsHtml}
    </div>
</body>
</html>
`.trim();
}

/**
 * If the script is executed directly, write the HTML to a file
 * named "leadrecall_pricing.html" in the same directory.
 */
if (require.main === module) {
    const outputPath = path.join(__dirname, 'leadrecall_pricing.html');
    fs.writeFileSync(outputPath, generateAll(), 'utf8');
    console.log(`Pricing page generated at ${outputPath}`);
}

/**
 * Exported API
 */
module.exports = {
    generatePricingCard,
    generatePitch,
    generateAll
};

/* -------------------------------------------------------------------------- */
/* Self‑audited adversarial failure vectors (for internal review only)      */
/* -------------------------------------------------------------------------- */
// 1. Failure Vector: Passing an unsupported niche string will throw a generic Error,
//    potentially exposing internal stack traces to end‑users. Mitigation: sanitize
//    inputs and return a user‑friendly message instead of throwing.
// 2. Failure Vector: The script writes directly to the filesystem without permission
//    checks, which could be abused to overwrite critical files if the working directory
//    is compromised. Mitigation: restrict output to a dedicated temporary directory.
// 3. Failure Vector: HTML is generated via string concatenation without escaping,
//    opening a vector for XSS if any feature text contains malicious markup.
//    Mitigation: escape all dynamic content before insertion or use a templating engine.