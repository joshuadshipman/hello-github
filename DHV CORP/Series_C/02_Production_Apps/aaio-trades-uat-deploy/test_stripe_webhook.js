const http = require('http');

const payload = JSON.stringify({
    type: 'checkout.session.completed',
    data: {
        object: {
            id: 'cs_test_a1b2c3d4e5f6',
            customer_details: {
                email: 'ceo@dhvcorp.com'
            },
            metadata: {
                specialistType: 'Legal (Personal Injury)',
                areaCode: '469',
                addons: 'sms_campaign,crm_sync'
            }
        }
    }
});

const options = {
    hostname: 'localhost',
    port: 3002, // Update to 3002 to match server.js default PORT
    path: '/webhook',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
    }
};

console.log("[TEST] Firing mock Stripe Webhook payload to AgentAngel server...");

const req = http.request(options, (res) => {
    console.log(`[TEST] Server Response Status: ${res.statusCode}`);
    if(res.statusCode === 200) {
        console.log("[TEST] Webhook accepted. Backend is successfully provisioning the agent!");
    } else {
        console.error("[TEST] Webhook failed.");
    }
});

req.on('error', (e) => {
    console.error(`[TEST] Connection problem: ${e.message}`);
});

req.write(payload);
req.end();
