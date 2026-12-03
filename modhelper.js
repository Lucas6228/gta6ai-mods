// ==UserScript==
// @name         GTO VI - Mod Helper API (Ultimate Core Loader)
// @namespace    http://tampermonkey.net/
// @version      3.0.0
// @description  Advanced headless core modding framework and API loader for Grand Theft Otomatic VI (2D)
// @author       notlucas20
// @match        https://lucas6228.github.io/gta6ai/
// @match        https://lucas6228.github.io/gta6ai/index.html
// @grant        unsafeWindow
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    // 1. Wait for base game GameModAPI to initialize
    const waitForGame = setInterval(() => {
        if (unsafeWindow.GameModAPI) {
            clearInterval(waitForGame);
            initModHelperCore(unsafeWindow.GameModAPI);
        }
    }, 50);

    function initModHelperCore(API) {
        console.log("[GTO Mod Helper API v3] Initializing ultimate backend framework...", API);

        // Internal event bus listeners registry
        const eventListeners = {
            'playerSpawn': [],
            'entitySpawn': [],
            'crimeCommitted': [],
            'bulletFired': [],
            'carJacked': []
        };

        // Hook into engine action loops to dispatch framework events safely
        // (For example, we track state changes like player car changes or crime triggers)
        let _lastCarState = API.state.player ? API.state.player.car : null;
        let _lastWanted = API.state.wanted;

        API.on('update', (dt) => {
            const p = API.state.player;
            if (!p) return;

            // Detect car jack / exit events
            if (p.car !== _lastCarState) {
                if (p.car && !_lastCarState) {
                    dispatch('carJacked', { player: p, car: p.car });
                }
                _lastCarState = p.car;
            }

            // Detect wanted level / crime changes
            if (API.state.wanted !== _lastWanted) {
                if (API.state.wanted > _lastWanted) {
                    dispatch('crimeCommitted', { wantedLevel: API.state.wanted, delta: API.state.wanted - _lastWanted });
                }
                _lastWanted = API.state.wanted;
            }
        });

        function dispatch(eventName, data) {
            if (eventListeners[eventName]) {
                eventListeners[eventName].forEach(fn => {
                    try { fn(data); } catch (e) { console.error(`[GTO Mod Helper] Error in event listener '${eventName}':`, e); }
                });
            }
        }

        // --- MASTER MOD HELPER API OBJECT ---
        const ModHelper = {
            version: "3.0.0",
            registry: {},

            // 1. Logging utility with colored prefix
            log(modName, message) {
                console.log(`%c[GTO Mod: ${modName}]%c ${message}`, 'color: #38bdf8; font-weight: bold;', 'color: inherit;');
            },

            // 2. Comprehensive Plugin Registration System
            register(manifest, initCallback) {
                if (!manifest || !manifest.id || !manifest.name) {
                    console.error("[GTO Mod Helper API] Registration failed: Missing mod manifest or ID.", manifest);
                    return;
                }
                if (this.registry[manifest.id]) {
                    console.warn(`[GTO Mod Helper API] Mod '${manifest.id}' is already registered.`);
                    return;
                }

                this.log("Core", `Loading plugin: ${manifest.name} v${manifest.version || '1.0.0'} by ${manifest.author || 'Unknown'}`);

                // Isolated Mod Context passed into the callback
                const modContext = {
                    api: API,
                    helper: this,
                    config: {
                        get: (key, defaultValue) => GM_getValue(`${manifest.id}_${key}`, defaultValue),
                        set: (key, value) => GM_setValue(`${manifest.id}_${key}`, value),
                        remove: (key) => GM_deleteValue(`${manifest.id}_${key}`)
                    },
                    events: {
                        on: (eventName, callback) => {
                            if (eventListeners[eventName]) {
                                eventListeners[eventName].push(callback);
                            } else {
                                console.warn(`[GTO Mod Helper] Unknown event type: '${eventName}'`);
                            }
                        }
                    },
                    utils: {
                        // Advanced entity and world helpers for modders
                        getNearestPed(x, y, maxDist = 100) {
                            let best = null, bd = maxDist * maxDist;
                            API.collections.peds.forEach(ped => {
                                if (ped.dead) return;
                                const d = (ped.x - x) * (ped.x - x) + (ped.y - y) * (ped.y - y);
                                if (d < bd) { bd = d; best = ped; }
                            });
                            return best;
                        },
                        getNearestCop(x, y, maxDist = 200) {
                            let best = null, bd = maxDist * maxDist;
                            API.collections.cops.forEach(cop => {
                                const d = (cop.x - x) * (cop.x - x) + (cop.y - y) * (cop.y - y);
                                if (d < bd) { bd = d; best = cop; }
                            });
                            return best;
                        },
                        spawnCustomPed(x, y, skin, shirt) {
                            const newPed = {
                                x: x, y: y,
                                dir: Math.random() * Math.PI * 2,
                                timer: 2,
                                speed: 50,
                                walk: 0,
                                skin: skin || '#e0b48c',
                                shirt: shirt || '#d94f4f',
                                dead: false
                            };
                            API.collections.peds.push(newPed);
                            return newPed;
                        }
                    }
                };

                try {
                    initCallback(modContext);
                    this.registry[manifest.id] = { manifest, active: true };
                } catch (err) {
                    console.error(`[GTO Mod Helper API] Error loading plugin '${manifest.id}':`, err);
                    this.registry[manifest.id] = { manifest, active: false, error: err.message };
                }
            },

            // 3. Global Notification Helper
            notify(title, message, durationSec = 2) {
                API.state.msg = `${title}: ${message}`;
                API.state.msgT = durationSec;
            }
        };

        // Expose globally for modular sub-mods
        unsafeWindow.GTOModHelper = ModHelper;
        console.log("[GTO Mod Helper API v3] Ready. Headless framework loaded successfully.");
    }
})();
