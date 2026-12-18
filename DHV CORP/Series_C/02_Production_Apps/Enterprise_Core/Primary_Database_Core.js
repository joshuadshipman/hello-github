// [Compliance Anchor]: file:///WORKSPACE_ROOT
const path = require('path');
const fs = require('fs');

/**
 * PRIMARY DATABASE CORE (v1.2) - ASYNCHRONOUS FAULT TOLERANT EDITION
 * =========================================================================
 * Implements the "Stateless Memory Mandate" from MASTER_SOT.md.
 * Replaces concurrent-unsafe JSON files with a persistent SQL store.
 * Automatically fails over to a persistent JSON-file store if native
 * sqlite3 C++ binary bindings are missing or compile-broken on the host.
 *
 * DB FAILOVER ARCHITECTURE MACHINE:
 * ```mermaid
 * graph TD
 *   Init[Start Database] --> TrySqlite{Try Native SQLite3}
 *   TrySqlite -->|Success| SQLite[(SQLite3 Active)]
 *   TrySqlite -->|Failure/Error| FallbackJSON[(JSON Fallback Active)]
 *   SQLite -->|Uncaught Runtime Crash| FallbackJSON
 *   FallbackJSON -->|Asynchronous Writes| FileDB[primary_memory_fallback.json]
 *   SQLite -->|SQL Statements| FileDB2[primary_memory.db]
 * ```
 */

// Programmatic warning suppression for experimental SQLite built-in module
process.on('warning', (warning) => {
    if (warning.name === 'ExperimentalWarning' && warning.message.includes('SQLite')) {
        return;
    }
    // Print other warnings as usual (standard Node.js warning output)
    console.warn(`${warning.name}: ${warning.message}`);
});

let sqlite3 = null;
let useFallback = false;
let fallbackDb = { session_memory: {}, metrics: [], agent_ledger: [] };
let isBuiltInSqlite = false;
let isInitialized = false;
const queryQueue = [];

const MAX_QUEUE_SIZE = 1000;
const INIT_TIMEOUT_MS = 10000;
let initTimeoutTimer = null;
let initOutcomeDecided = false;

// Helper to queue or execute DB operations
function executeQuery(operation) {
    if (isInitialized) {
        return operation();
    }
    
    // Safety check: if queue size exceeds ceiling, reject early to prevent memory exhaustion
    if (queryQueue.length >= MAX_QUEUE_SIZE) {
        console.error("🛑 [DB FATAL] Database query queue capacity exceeded limit. Rejecting operation.");
        return Promise.reject(new Error("Database initialization queue is full. Request dropped to protect memory footprint."));
    }

    return new Promise((resolve, reject) => {
        queryQueue.push(() => {
            try {
                resolve(operation());
            } catch (e) {
                reject(e);
            }
        });
    });
}

const FALLBACK_FILE = process.env.PRIMARY_MEMORY_FALLBACK_PATH || path.join(__dirname, '../data/primary_memory_fallback.json');

function getCachedShimStatement(rawDb, sql) {
    rawDb.stmtCache = rawDb.stmtCache || {};
    if (rawDb.stmtCache[sql]) return rawDb.stmtCache[sql];
    const stmt = rawDb.prepare(sql);
    rawDb.stmtCache[sql] = stmt;
    return stmt;
}

// Attempt load hierarchy: 1. sqlite3 (npm package, async) -> 2. node:sqlite (built-in, fallback sync) -> 3. JSON fallback
try {
    sqlite3 = require('sqlite3').verbose();
    isBuiltInSqlite = false;
} catch (npmErr) {
    console.warn("⚠️ [DB WARN] Failed to load native sqlite3 bindings. Attempting built-in node:sqlite fallback:", npmErr.message);
    try {
        const { DatabaseSync } = require('node:sqlite');
        isBuiltInSqlite = true;

        // Shim helpers to support both named parameter objects and positional parameter arrays
        const runStmt = (stmt, params) => Array.isArray(params) ? stmt.run(...params) : stmt.run(params || {});
        const getStmt = (stmt, params) => Array.isArray(params) ? stmt.get(...params) : stmt.get(params || {});
        const allStmt = (stmt, params) => Array.isArray(params) ? stmt.all(...params) : stmt.all(params || {});
        const iterateStmt = (stmt, params) => Array.isArray(params) ? stmt.iterate(...params) : stmt.iterate(params || {});

        sqlite3 = {
            Database: function(dbPath, cb) {
                try {
                    const rawDb = new DatabaseSync(dbPath);
                    try {
                        rawDb.exec('PRAGMA journal_mode = WAL;');
                        rawDb.exec('PRAGMA busy_timeout = 5000;');
                        rawDb.exec('PRAGMA synchronous = NORMAL;');
                    } catch (pragmaErr) {
                        console.warn("⚠️ [DB WARN] Failed to apply WAL/timeout pragmas in node:sqlite:", pragmaErr.message);
                    }
                    
                    // Shim/wrapper to match sqlite3 interface used in this app.
                    // Uses setImmediate to prevent synchronous database calls from blocking VoIP webhook routing in the event loop phase.
                    const shimDb = {
                        serialize: function(callback) {
                            callback();
                        },
                        run: function(sql, params, callback) {
                            if (typeof params === 'function') {
                                callback = params;
                                params = {};
                            }
                            setImmediate(() => {
                                try {
                                    const stmt = getCachedShimStatement(rawDb, sql);
                                    runStmt(stmt, params);
                                    if (callback) callback(null);
                                } catch (err) {
                                    if (callback) callback(err);
                                    else console.error("🛑 [DB ERROR] SQL run failed:", err.message);
                                }
                            });
                        },
                        get: function(sql, params, callback) {
                            if (typeof params === 'function') {
                                callback = params;
                                params = {};
                            }
                            setImmediate(() => {
                                try {
                                    const stmt = getCachedShimStatement(rawDb, sql);
                                    const row = getStmt(stmt, params);
                                    if (callback) callback(null, row);
                                } catch (err) {
                                    if (callback) callback(err, null);
                                    else console.error("🛑 [DB ERROR] SQL get failed:", err.message);
                                }
                            });
                        },
                        all: function(sql, params, callback) {
                            if (typeof params === 'function') {
                                callback = params;
                                params = {};
                            }
                            setImmediate(() => {
                                try {
                                    const stmt = getCachedShimStatement(rawDb, sql);
                                    const rows = allStmt(stmt, params);
                                    if (callback) callback(null, rows);
                                } catch (err) {
                                    if (callback) callback(err, null);
                                    else console.error("🛑 [DB ERROR] SQL all failed:", err.message);
                                }
                            });
                        },
                        each: function(sql, params, rowCallback, completeCallback) {
                            if (typeof params === 'function') {
                                completeCallback = rowCallback;
                                rowCallback = params;
                                params = {};
                            }
                            setImmediate(() => {
                                try {
                                    const stmt = getCachedShimStatement(rawDb, sql);
                                    const iterator = iterateStmt(stmt, params);
                                    let count = 0;
                                    for (const row of iterator) {
                                        count++;
                                        if (rowCallback) {
                                            try { rowCallback(null, row); } catch (e) {}
                                        }
                                    }
                                    if (completeCallback) completeCallback(null, count);
                                } catch (err) {
                                    if (completeCallback) completeCallback(err, 0);
                                    else console.error("🛑 [DB ERROR] SQL each failed:", err.message);
                                }
                            });
                        },
                        prepare: function(sql) {
                            try {
                                const stmt = getCachedShimStatement(rawDb, sql);
                                return {
                                    run: function(params, callback) {
                                        if (typeof params === 'function') {
                                            callback = params;
                                            params = {};
                                        }
                                        setImmediate(() => {
                                            try {
                                                runStmt(stmt, params);
                                                if (callback) callback(null);
                                            } catch (err) {
                                                if (callback) callback(err);
                                                else console.error("🛑 [DB ERROR] Stmt run failed:", err.message);
                                            }
                                        });
                                    },
                                    all: function(params, callback) {
                                        if (typeof params === 'function') {
                                            callback = params;
                                            params = {};
                                        }
                                        setImmediate(() => {
                                            try {
                                                const rows = allStmt(stmt, params);
                                                if (callback) callback(null, rows);
                                            } catch (err) {
                                                if (callback) callback(err);
                                                else console.error("🛑 [DB ERROR] Stmt all failed:", err.message);
                                            }
                                        });
                                    },
                                    finalize: function(callback) {
                                        if (callback) callback(null);
                                    }
                                };
                            } catch (err) {
                                console.error("🛑 [DB ERROR] Prepare statement failed:", err.message);
                                return {
                                    run: function(params, callback) {
                                        if (typeof params === 'function') callback = params;
                                        if (callback) callback(err);
                                    },
                                    all: function(params, callback) {
                                        if (typeof params === 'function') callback = params;
                                        if (callback) callback(err);
                                    },
                                    finalize: function(callback) {
                                        if (callback) callback(err);
                                    }
                                };
                            }
                        },
                        close: function() {
                            try {
                                rawDb.close();
                            } catch (e) {}
                        }
                    };

                    if (cb) {
                        // Defer callback execution to simulate async connection callback
                        process.nextTick(() => cb(null));
                    }
                    return shimDb;
                } catch (err) {
                    if (cb) {
                        process.nextTick(() => cb(err));
                    }
                    throw err;
                }
            }
        };
    } catch (builtInErr) {
        console.warn("⚠️ [DB WARN] Built-in node:sqlite is not available. Activating JSON file database fallback:", builtInErr.message);
        useFallback = true;
    }
}

// Persistent pathing allowing custom environment variable override for volume mounts
let DB_PATH = process.env.DB_PATH || path.join(__dirname, '../data/primary_memory.db');

// Complete mock database implementation to prevent downstream runtime TypeErrors during JSON fallback operations
const FALLBACK_DB_MOCK = {
    serialize: (cb) => cb(),
    run: (sql, params, cb) => { if (typeof params === 'function') params(null); else if (cb) cb(null); },
    get: (sql, params, cb) => { if (typeof params === 'function') params(null, null); else if (cb) cb(null, null); },
    all: (sql, params, cb) => { if (typeof params === 'function') params(null, []); else if (cb) cb(null, []); },
    prepare: (sql) => ({
        run: (...args) => {
            const cb = args.find(a => typeof a === 'function');
            if (cb) cb(null);
        },
        finalize: (cb) => { if (cb) cb(null); }
    }),
    close: (cb) => { if (cb) cb(null); }
};

let nativeDbConnection = null;

// Dynamic wrapper that delegates database calls dynamically to nativeDbConnection or FALLBACK_DB_MOCK
const db = {
    serialize: function(cb) {
        const op = () => {
            if (useFallback || !nativeDbConnection) {
                FALLBACK_DB_MOCK.serialize(cb);
            } else {
                nativeDbConnection.serialize(cb);
            }
        };
        if (isInitialized) {
            op();
        } else {
            queryQueue.push(op);
        }
    },
    run: function(sql, params, cb) {
        if (typeof params === 'function') {
            cb = params;
            params = [];
        }
        const op = () => {
            if (useFallback || !nativeDbConnection) {
                FALLBACK_DB_MOCK.run(sql, params, cb);
            } else {
                nativeDbConnection.run(sql, params, cb);
            }
        };
        if (isInitialized) {
            op();
        } else {
            queryQueue.push(op);
        }
    },
    get: function(sql, params, cb) {
        if (typeof params === 'function') {
            cb = params;
            params = [];
        }
        const op = () => {
            if (useFallback || !nativeDbConnection) {
                FALLBACK_DB_MOCK.get(sql, params, cb);
            } else {
                nativeDbConnection.get(sql, params, cb);
            }
        };
        if (isInitialized) {
            op();
        } else {
            queryQueue.push(op);
        }
    },
    all: function(sql, params, cb) {
        if (typeof params === 'function') {
            cb = params;
            params = [];
        }
        const op = () => {
            if (useFallback || !nativeDbConnection) {
                FALLBACK_DB_MOCK.all(sql, params, cb);
            } else {
                nativeDbConnection.all(sql, params, cb);
            }
        };
        if (isInitialized) {
            op();
        } else {
            queryQueue.push(op);
        }
    },
    prepare: function(sql) {
        if (useFallback || !nativeDbConnection) {
            return FALLBACK_DB_MOCK.prepare(sql);
        } else {
            return nativeDbConnection.prepare(sql);
        }
    },
    close: function(cb) {
        const op = () => {
            if (useFallback || !nativeDbConnection) {
                FALLBACK_DB_MOCK.close(cb);
            } else {
                nativeDbConnection.close(cb);
            }
        };
        if (isInitialized) {
            op();
        } else {
            queryQueue.push(op);
        }
    }
};

// Asynchronously create the database directory and initialize schema/fallbacks
function initializeDbAsync() {
    // Start safety timeout to prevent deadlocks and flush the queue to fallback database
    initTimeoutTimer = setTimeout(() => {
        if (!initOutcomeDecided) {
            console.warn(`⚠️ [DB WARN] Database initialization timed out after ${INIT_TIMEOUT_MS}ms. Forcing fallback JSON database to prevent deadlock hanging.`);
            initOutcomeDecided = true;
            useFallback = true;
            setupFallbackDbAsync();
        }
    }, INIT_TIMEOUT_MS);

    const dbDir = path.dirname(DB_PATH);
    fs.mkdir(dbDir, { recursive: true }, (dbDirErr) => {
        if (dbDirErr) {
            console.error("🛑 [DB ERROR] Failed to create database directory:", dbDirErr.message);
        }
        
        // Setup fallback DB asynchronously if fallback is needed
        if (useFallback) {
            setupFallbackDbAsync();
        }

        // Initialize Database Connection
        try {
            if (!useFallback) {
                nativeDbConnection = new sqlite3.Database(DB_PATH, (err) => {
                    if (initOutcomeDecided) {
                        // Late callback after timeout fallback has already taken ownership.
                        // Close native connection cleanly if it opened successfully to prevent race conditions.
                        if (!err && nativeDbConnection) {
                            try { nativeDbConnection.close(); } catch (closeErr) {}
                        }
                        return;
                    }

                    if (err) {
                        console.error('🛑 [DB ERROR] Failed to connect to Primary Memory:', err.message);
                        initOutcomeDecided = true;
                        useFallback = true;
                        setupFallbackDbAsync();
                    } else {
                        initOutcomeDecided = true;
                        const dbType = isBuiltInSqlite ? "node:sqlite (built-in)" : "sqlite3 (npm package)";
                        console.log(`🏛️ [DB] Connected to Primary Memory (SQLite via ${dbType}) at: ${DB_PATH}`);
                        
                        // Enable WAL and busy_timeout to resolve lock contention (SQLITE_BUSY)
                        if (!isBuiltInSqlite) {
                            nativeDbConnection.run('PRAGMA journal_mode = WAL', (pErr) => {
                                if (pErr) console.warn("⚠️ [DB WARN] Failed to set WAL mode:", pErr.message);
                            });
                            nativeDbConnection.run('PRAGMA busy_timeout = 5000', (pErr) => {
                                if (pErr) console.warn("⚠️ [DB WARN] Failed to set busy_timeout:", pErr.message);
                            });
                            nativeDbConnection.run('PRAGMA synchronous = NORMAL', (pErr) => {
                                if (pErr) console.warn("⚠️ [DB WARN] Failed to set synchronous mode:", pErr.message);
                            });
                        }
                        
                        initSchema();
                    }
                });
            }
        } catch (e) {
            if (initOutcomeDecided) return;
            console.error("🛑 [DB ERROR] Uncaught SQLite connection crash. Forcing fallback mode.", e.message);
            initOutcomeDecided = true;
            useFallback = true;
            setupFallbackDbAsync();
        }
    });
}

// Separate helper for async fallback setup
function setupFallbackDbAsync() {
    initOutcomeDecided = true;
    const fallbackDir = path.dirname(FALLBACK_FILE);
    fs.mkdir(fallbackDir, { recursive: true }, (fallbackDirErr) => {
        if (fallbackDirErr) {
            console.error("🛑 [DB ERROR] Failed to create fallback directory:", fallbackDirErr.message);
            flushQueue();
            return;
        }
        fs.readFile(FALLBACK_FILE, 'utf8', (readErr, fileData) => {
            if (readErr) {
                // File does not exist, create it asynchronously with default structure via serializer
                enqueueFallbackFileWrite(JSON.stringify(fallbackDb))
                    .then(() => flushQueue())
                    .catch((writeErr) => {
                        console.error("🛑 [DB FATAL] Failed to initialize fallback file:", writeErr.message);
                        flushQueue();
                    });
            } else {
                try {
                    const parsed = JSON.parse(fileData) || {};
                    fallbackDb.session_memory = parsed.session_memory || {};
                    fallbackDb.metrics = parsed.metrics || [];
                    fallbackDb.agent_ledger = parsed.agent_ledger || [];
                } catch (parseErr) {
                    console.warn("⚠️ [DB WARN] Fallback JSON parse failed, resetting file database:", parseErr.message);
                    enqueueFallbackFileWrite(JSON.stringify(fallbackDb)).catch(() => {});
                }
                flushQueue();
            }
        });
    });
}

// Flush the boot-phase query buffer queue
function flushQueue() {
    if (initTimeoutTimer) {
        clearTimeout(initTimeoutTimer);
        initTimeoutTimer = null;
    }
    isInitialized = true;
    console.log(`🏛️ [DB] Database boot initialization completed. Flushing ${queryQueue.length} queued queries.`);
    while (queryQueue.length > 0) {
        const op = queryQueue.shift();
        if (typeof op === 'function') {
            try {
                op();
            } catch (e) {
                console.error("🛑 [DB ERROR] Error executing queued DB operation:", e.message);
            }
        }
    }
}

/**
 * Bootstraps the schema for sessions, metrics, and agent memory.
 */
function initSchema() {
    if (useFallback || !nativeDbConnection) {
        flushQueue();
        return;
    }
    nativeDbConnection.serialize(() => {
        nativeDbConnection.run(`CREATE TABLE IF NOT EXISTS session_memory (
            call_sid TEXT PRIMARY KEY,
            from_number TEXT,
            to_number TEXT,
            persona TEXT,
            history TEXT, 
            metadata TEXT, 
            last_active DATETIME DEFAULT CURRENT_TIMESTAMP
        )`, (err) => {
            if (err) console.error("🛑 [DB ERROR] Failed to create session_memory table:", err.message);
        });

        nativeDbConnection.run(`CREATE TABLE IF NOT EXISTS metrics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            metric_key TEXT,
            metric_value REAL,
            category TEXT,
            tags TEXT
        )`, (err) => {
            if (err) console.error("🛑 [DB ERROR] Failed to create metrics table:", err.message);
        });

        nativeDbConnection.run(`CREATE TABLE IF NOT EXISTS agent_ledger (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            agent_name TEXT,
            agent_action TEXT,
            timestamp_iso TEXT
        )`, (err) => {
            if (err) console.error("🛑 [DB ERROR] Failed to create agent_ledger table:", err.message);
            
            // --- 90-DAY DATA RETENTION PRUNING POLICY ---
            // Implements Architecture Systemic Resilience Objective III.1
            nativeDbConnection.run(`DELETE FROM agent_ledger WHERE timestamp <= datetime('now', '-90 days');`, (err) => {
                if (err) console.error("⚠️ [DB WARN] Failed to execute 90-day retention prune on agent_ledger:", err.message);
            });
            nativeDbConnection.run(`DELETE FROM metrics WHERE timestamp <= datetime('now', '-90 days');`, (err) => {
                if (err) console.error("⚠️ [DB WARN] Failed to execute 90-day retention prune on metrics:", err.message);
            });
            
            // Flush database queuing after schema creation completes
            flushQueue();
        });
    });
}


let fallbackWriteTimer = null;
let fallbackWritePending = false;
let isWritingFallbackFile = false;
const fallbackWriteQueue = [];

// Helper to serialize physical JSON file writes and avoid write race conditions
function enqueueFallbackFileWrite(dataString) {
    return new Promise((resolve, reject) => {
        fallbackWriteQueue.push({ dataString, resolve, reject });
        triggerNextFallbackWrite();
    });
}

function triggerNextFallbackWrite() {
    if (isWritingFallbackFile || fallbackWriteQueue.length === 0) {
        return;
    }
    isWritingFallbackFile = true;
    const { dataString, resolve, reject } = fallbackWriteQueue.shift();
    
    fs.writeFile(FALLBACK_FILE, dataString, 'utf8', (err) => {
        isWritingFallbackFile = false;
        if (err) {
            console.error("🛑 [DB FALLBACK ERROR] Failed to persist JSON file:", err.message);
            reject(err);
        } else {
            resolve();
        }
        triggerNextFallbackWrite();
    });
}

// Helper to asynchronously write the fallback DB state
function persistFallbackDbAsync(forceImmediate = false) {
    fallbackWritePending = true;

    if (forceImmediate) {
        // If there's a pending debounced write, clear it since we are writing immediately
        if (fallbackWriteTimer) {
            clearTimeout(fallbackWriteTimer);
            fallbackWriteTimer = null;
        }
        fallbackWritePending = false;
        
        const serialized = JSON.stringify(fallbackDb);
        enqueueFallbackFileWrite(serialized).catch(() => {});
        return;
    }

    if (fallbackWriteTimer) return;

    fallbackWriteTimer = setTimeout(() => {
        fallbackWriteTimer = null;
        fallbackWritePending = false;

        const serialized = JSON.stringify(fallbackDb);
        enqueueFallbackFileWrite(serialized).then(() => {
            if (fallbackWritePending) {
                persistFallbackDbAsync(false);
            }
        }).catch(() => {});
    }, 1000); // Max once per second to prevent event loop starvation
}

// Synchronous flush for fallback DB on process exit/SIGTERM to prevent data loss
function flushFallbackDbSync() {
    if (fallbackWritePending) {
        try {
            const serialized = JSON.stringify(fallbackDb);
            fs.writeFileSync(FALLBACK_FILE, serialized, 'utf8');
            console.log("💾 [DB] Flushed pending fallback database changes synchronously on exit.");
            fallbackWritePending = false;
        } catch (err) {
            console.error("🛑 [DB ERROR] Failed to flush fallback database synchronously on exit:", err.message);
        }
    }
}

process.on('exit', flushFallbackDbSync);
process.on('SIGTERM', () => {
    flushFallbackDbSync();
    process.exit(0);
});
process.on('SIGINT', () => {
    flushFallbackDbSync();
    process.exit(0);
});

// Session Helpers
const MAX_FALLBACK_SESSIONS = 500;

function evictOldestFallbackSession() {
    let keys = Object.keys(fallbackDb.session_memory);
    while (keys.length > MAX_FALLBACK_SESSIONS) {
        let oldestKey = null;
        let oldestTime = Infinity;
        for (const key of keys) {
            const time = new Date(fallbackDb.session_memory[key].last_active).getTime();
            if (time < oldestTime) {
                oldestTime = time;
                oldestKey = key;
            }
        }
        if (oldestKey) {
            delete fallbackDb.session_memory[oldestKey];
            console.log(`🧹 [DB FALLBACK] Bounded session count reached. Evicted oldest fallback session ${oldestKey} to limit memory footprint.`);
        } else {
            break;
        }
        keys = Object.keys(fallbackDb.session_memory);
    }
}

function saveSession(callSid, data) {
    return executeQuery(() => {
        if (!data || typeof data !== 'object') {
            console.error("🛑 [DB ERROR] saveSession failed: data payload is null or invalid.");
            return Promise.resolve();
        }

        // Fold bookingRequest { preferredSchedule, tier, vertical, capturedAt } into metadata
        let meta = data.metadata ? (typeof data.metadata === 'string' ? JSON.parse(data.metadata) : structuredClone(data.metadata)) : {};
        if (data.bookingRequest || data.preferredSchedule || meta.preferredSchedule) {
            const br = data.bookingRequest || {};
            const preferredSchedule = data.preferredSchedule || br.preferredSchedule || meta.preferredSchedule || null;
            meta.bookingRequest = {
                preferredSchedule,
                tier: data.tier || br.tier || meta.tier || null,
                vertical: data.vertical || br.vertical || meta.vertical || null,
                capturedAt: br.capturedAt || new Date().toISOString()
            };
        }

        if (useFallback) {
            const { from, to, persona, history } = data;
            fallbackDb.session_memory[callSid] = {
                call_sid: callSid,
                from_number: from || null,
                to_number: to || null,
                persona: persona || null,
                history: history ? structuredClone(history) : [],
                metadata: meta,
                last_active: new Date().toISOString()
            };
            evictOldestFallbackSession();
            persistFallbackDbAsync(true); // Force immediate write to prevent data loss on SIGKILL
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            try {
                const { from, to, persona, history } = data;
                const stmt = db.prepare(`INSERT OR REPLACE INTO session_memory (call_sid, from_number, to_number, persona, history, metadata, last_active) VALUES ($call_sid, $from_number, $to_number, $persona, $history, $metadata, CURRENT_TIMESTAMP)`);
                stmt.run({
                    $call_sid: callSid,
                    $from_number: from || null,
                    $to_number: to || null,
                    $persona: persona || null,
                    $history: JSON.stringify(history || []),
                    $metadata: JSON.stringify(meta)
                }, (runErr) => {
                    if (runErr) {
                        console.error("🛑 [DB ERROR] saveSession SQL execution failed:", runErr.message);
                        reject(runErr);
                    } else {
                        resolve();
                    }
                });
                stmt.finalize((finErr) => {
                    if (finErr) console.error("🛑 [DB ERROR] saveSession SQL finalize failed:", finErr.message);
                });
            } catch (e) {
                console.error("🛑 [DB ERROR] saveSession prepare statement failed:", e.message);
                reject(e);
            }
        });
    });
}

function getSession(callSid) {
    return executeQuery(() => {
        if (useFallback) {
            const row = fallbackDb.session_memory[callSid];
            if (!row) return null;
            return {
                ...row,
                history: row.history || [],
                metadata: row.metadata || {}
            };
        }

        return new Promise((resolve, reject) => {
            try {
                db.get(`SELECT * FROM session_memory WHERE call_sid = $call_sid`, { $call_sid: callSid }, (err, row) => {
                    if (err) {
                        console.error("🛑 [DB ERROR] getSession SQL query failed:", err.message);
                        return reject(err);
                    }
                    if (!row) return resolve(null);
                    try {
                        resolve({
                            ...row,
                            history: JSON.parse(row.history || '[]'),
                            metadata: JSON.parse(row.metadata || '{}')
                        });
                    } catch (parseErr) {
                        console.error("🛑 [DB ERROR] Failed to parse session json columns:", parseErr.message);
                        resolve({
                            ...row,
                            history: [],
                            metadata: {}
                        });
                    }
                });
            } catch (e) {
                reject(e);
            }
        });
    });
}

// Metric Helpers (For Cockpit)
function logMetric(key, value, category, tags = {}) {
    return executeQuery(() => {
        const safeTags = tags && typeof tags === 'object' ? tags : {};
        if (useFallback) {
            fallbackDb.metrics.push({
                timestamp: new Date().toISOString(),
                metric_key: key,
                metric_value: value,
                category: category,
                tags: safeTags
            });
            persistFallbackDbAsync();
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            try {
                const stmt = db.prepare(`INSERT INTO metrics (metric_key, metric_value, category, tags) VALUES ($key, $value, $category, $tags)`);
                stmt.run({
                    $key: key,
                    $value: value,
                    $category: category,
                    $tags: JSON.stringify(safeTags)
                }, (runErr) => {
                    if (runErr) {
                        console.error("🛑 [DB ERROR] logMetric SQL execution failed:", runErr.message);
                        reject(runErr);
                    } else {
                        resolve();
                    }
                });
                stmt.finalize((finErr) => {
                    if (finErr) console.error("🛑 [DB ERROR] logMetric SQL finalize failed:", finErr.message);
                });
            } catch (e) {
                console.error("🛑 [DB ERROR] logMetric prepare statement failed:", e.message);
                reject(e);
            }
        });
    });
}

// Agent Action Ledger Helper
function logAgentAction(agentName, action) {
    return executeQuery(() => {
        const timestampIso = new Date().toISOString();
        if (useFallback) {
            fallbackDb.agent_ledger.push({
                timestamp: new Date().toISOString(),
                agent_name: agentName || "UnknownAgent",
                agent_action: action || "UnknownAction",
                timestamp_iso: timestampIso
            });
            persistFallbackDbAsync();
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            try {
                const stmt = db.prepare(`INSERT INTO agent_ledger (agent_name, agent_action, timestamp_iso) VALUES ($agent_name, $agent_action, $timestamp_iso)`);
                stmt.run({
                    $agent_name: agentName || "UnknownAgent",
                    $agent_action: action || "UnknownAction",
                    $timestamp_iso: timestampIso
                }, (runErr) => {
                    if (runErr) {
                        console.error("🛑 [DB ERROR] logAgentAction SQL execution failed:", runErr.message);
                        reject(runErr);
                    } else {
                        resolve();
                    }
                });
                stmt.finalize((finErr) => {
                    if (finErr) console.error("🛑 [DB ERROR] logAgentAction SQL finalize failed:", finErr.message);
                });
            } catch (e) {
                console.error("🛑 [DB ERROR] logAgentAction prepare statement failed:", e.message);
                reject(e);
            }
        });
    });
}

// Nightly Pruning Routine (runs every 24 hours)
function runNightlyPruning() {
    executeQuery(() => {
        const retentionDays = 90;
        if (useFallback) {
            const cutoff = new Date();
            cutoff.setDate(cutoff.getDate() - retentionDays);
            
            if (Array.isArray(fallbackDb.metrics)) {
                fallbackDb.metrics = fallbackDb.metrics.filter(m => new Date(m.timestamp) >= cutoff);
            }
            if (Array.isArray(fallbackDb.agent_ledger)) {
                fallbackDb.agent_ledger = fallbackDb.agent_ledger.filter(a => new Date(a.timestamp) >= cutoff);
            }
            persistFallbackDbAsync();
            console.log("💾 [DB FALLBACK] Nightly pruning of metrics and agent_ledger arrays completed.");
            return Promise.resolve();
        }
        
        return new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run(`DELETE FROM metrics WHERE timestamp < datetime('now', '-90 days')`, (err) => {
                    if (err) console.error("🛑 [DB ERROR] Failed to prune old metrics:", err.message);
                });
                db.run(`DELETE FROM agent_ledger WHERE timestamp < datetime('now', '-90 days')`, (err) => {
                    if (err) {
                        console.error("🛑 [DB ERROR] Failed to prune old agent_ledger:", err.message);
                        reject(err);
                    } else {
                        console.log("🏛️ [DB] Nightly pruning of metrics and agent_ledger tables completed.");
                        resolve();
                    }
                });
            });
        });
    }).catch(err => {
        console.error("🛑 [DB ERROR] Nightly pruning failed:", err.message);
    });
}

// Schedule nightly pruning (every 24 hours)
setInterval(runNightlyPruning, 24 * 60 * 60 * 1000);
// Also run once 1 minute after database startup
setTimeout(runNightlyPruning, 60 * 1000);

// Trigger asynchronous non-blocking boot-up phase database initialization
initializeDbAsync();

module.exports = { db, initSchema, saveSession, getSession, logMetric, logAgentAction };
