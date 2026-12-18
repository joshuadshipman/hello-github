const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3011;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf'
};

const ASSET_PATHS = {
    'ELITE_HEADSET_V2.png': path.resolve(__dirname, '../../03_Marketing_Assets/01_Brand_Identity/ISOLATED_ASSETS/V2_ELITE/ELITE_HEADSET_V2.png'),
    'PRIMARY_HEADSET_V2.png': path.resolve(__dirname, '../../03_Marketing_Assets/01_Brand_Identity/ISOLATED_ASSETS/V2_PRIMARY/PRIMARY_HEADSET_V2.png'),
    'MASTER_HEADSET_SYMMETRICAL.png': path.resolve(__dirname, '../../03_Marketing_Assets/01_Brand_Identity/Master_Base_Images/MASTER_HEADSET_SYMMETRICAL.png'),
    'headset_v1_COMMAND_CENTER.png': path.resolve(__dirname, '../../03_Marketing_Assets/01_Brand_Identity/ISOLATED_ASSETS/headset_v1_COMMAND_CENTER.png'),
    'headset_v1_STEALTH_PLATINUM.png': path.resolve(__dirname, '../../03_Marketing_Assets/01_Brand_Identity/ISOLATED_ASSETS/headset_v1_STEALTH_PLATINUM.png'),
    '3_ISOLATED_HEADSET.png': path.resolve(__dirname, '../Brand_Final_Scaffolding/3_ISOLATED_HEADSET.png'),
    'AA_HERO_HEADSET.png': path.resolve(__dirname, '../Claims_Specialist_Portal/assets/AgentAngel_Flagship_Headset.png')
};

// Handoff-seam guard: the activation transaction below mutates multiple
// downstream files (Series C site + Claims portal + marketing assets). A
// second overlapping request while one transaction is mid-flight would
// interleave backups/rollbacks across those cross-file seams, so only one
// activation handoff may be in flight at a time.
let activationInProgress = false;

const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
    let decodedPath = decodeURIComponent(parsedUrl.pathname);

    // API: Activate a specific asset as our Flagship Headset
    if (decodedPath.startsWith('/api/activate')) {
        // Webhook-style payload contract: this endpoint performs a stateful,
        // filesystem-mutating handoff, so it must not be reachable via GET
        // (link prefetch, crawlers, <img> tags) which would trigger writes
        // as a side effect of navigation.
        if (req.method !== 'POST') {
            res.writeHead(405, { 'Content-Type': 'application/json', Allow: 'POST' });
            res.end(JSON.stringify({ status: 'error', message: 'Method Not Allowed: use POST.' }));
            return;
        }

        if (activationInProgress) {
            res.writeHead(409, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'error', message: 'Another activation is already in progress. Retry shortly.' }));
            return;
        }

        const filename = parsedUrl.searchParams.get('file');
        const targetSrc = filename && Object.prototype.hasOwnProperty.call(ASSET_PATHS, filename)
            ? ASSET_PATHS[filename]
            : undefined;

        if (targetSrc && fs.existsSync(targetSrc)) {
            activationInProgress = true;
            const dests = [
                path.resolve(__dirname, '../../03_Marketing_Assets/AgentAngel_Flagship_Headset.png'),
                path.resolve(__dirname, '../../03_Marketing_Assets/01_Brand_Identity/AgentAngel_Flagship_Headset.png'),
                path.resolve(__dirname, '../../03_Marketing_Assets/01_Brand_Identity/Brand_Assets/AgentAngel_Flagship_Headset.png'),
                path.resolve(__dirname, '../AgentAngel_Web/AgentAngel_Flagship_Headset.png'),
                path.resolve(__dirname, '../AgentAngel_Web/assets/images/AgentAngel_Flagship_Headset.png')
            ];

            const backups = [];
            let transactionSuccess = true;

            try {
                dests.forEach((dest) => {
                    if (fs.existsSync(dest)) {
                        const backupPath = `${dest}.bak`;
                        fs.copyFileSync(dest, backupPath);
                        backups.push({ original: dest, backup: backupPath });
                    }
                });

                dests.forEach(dest => {
                    const dir = path.dirname(dest);
                    if (!fs.existsSync(dir)) {
                        fs.mkdirSync(dir, { recursive: true });
                    }
                    fs.copyFileSync(targetSrc, dest);
                });

                backups.forEach(b => {
                    fs.unlinkSync(b.backup);
                });

            } catch (err) {
                transactionSuccess = false;
                console.error('❌ Transaction failed, rolling back files...', err);
                
                backups.forEach(b => {
                    try {
                        fs.copyFileSync(b.backup, b.original);
                        fs.unlinkSync(b.backup);
                    } catch (rollbackErr) {
                        console.error('❌ Critical Rollback Error:', rollbackErr);
                    }
                });

                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ status: 'error', message: 'Deployment failed. All changes rolled back safely.' }));
                activationInProgress = false;
                return;
            }

            if (transactionSuccess) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ status: 'success', message: `Activated ${filename} as the Flagship Headset across all paths!` }));
                console.log(`✅ Activated: ${filename}`);
            }
            activationInProgress = false;
        } else {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'error', message: 'Asset file not found on disk.' }));
        }
        return;
    }

    // Headsets preview dashboard route
    if (decodedPath === '/headsets') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        let gridHtml = '';
        for (const name of Object.keys(ASSET_PATHS)) {
            const size = fs.existsSync(ASSET_PATHS[name]) ? `${(fs.statSync(ASSET_PATHS[name]).size / 1024).toFixed(1)} KB` : 'N/A';
            gridHtml += `
            <div class="card">
                <h3>${name}</h3>
                <div class="meta">Size: ${size}</div>
                <img src="/${name}" alt="${name}">
                <button onclick="activateAsset('${name}')">Deploy Asset</button>
            </div>
            `;
        }
        res.end(`<!DOCTYPE html><html><head><title>Headsets</title></head><body><div class="grid">${gridHtml}</div></body></html>`);
        return;
    }

    // Default route -> serve index.html (Series C Flagship Landing Page)
    if (decodedPath === '/' || decodedPath === '') {
        decodedPath = '/index.html';
    }

    // Direct resolution of path inside agentangel-io folder
    let targetFilePath = path.join(__dirname, decodedPath);

    // Handoff seam guard: the URL->filesystem boundary must not allow traversal
    // (e.g. "/..%2f..%2fsecret") to escape the served root.
    const servedRoot = __dirname;
    const isWithinServedRoot = (candidate) =>
        candidate === servedRoot || candidate.startsWith(servedRoot + path.sep);

    // If path has no extension and file doesn't exist, try appending .html
    if (!path.extname(targetFilePath) && !fs.existsSync(targetFilePath)) {
        if (fs.existsSync(`${targetFilePath}.html`)) {
            targetFilePath = `${targetFilePath}.html`;
        }
    }

    // Also check for named brand assets mapped in ASSET_PATHS
    for (const [name, fullPath] of Object.entries(ASSET_PATHS)) {
        if (decodedPath.endsWith(name) && fs.existsSync(fullPath)) {
            targetFilePath = fullPath;
            break;
        }
    }

    // ASSET_PATHS targets intentionally resolve outside servedRoot; only
    // enforce the containment check for paths resolved directly from the URL.
    const resolvedFromAsset = Object.values(ASSET_PATHS).includes(targetFilePath);
    if (!resolvedFromAsset && !isWithinServedRoot(path.resolve(targetFilePath))) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('403 Forbidden');
        return;
    }

    if (fs.existsSync(targetFilePath) && fs.statSync(targetFilePath).isFile()) {
        const ext = path.extname(targetFilePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';

        fs.readFile(targetFilePath, (err, data) => {
            if (err) {
                res.writeHead(500, { 'Content-Type': 'text/plain' });
                res.end('Server Error');
            } else {
                res.writeHead(200, { 'Content-Type': contentType });
                res.end(data);
            }
        });
        return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end(`404 Not Found: ${decodedPath}`);
});

server.listen(PORT, () => {
    console.log(`Local dev & preview server running at http://localhost:${PORT}`);
});
