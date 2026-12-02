// UserScript
// @name         GTO VI - Mod Helper Core Framework (API & Loader)
// @namespace    http://tampermonkey.net/
// @version      2.0.0
// @description  Enterprise-grade Mod Helper, Plugin Loader, Custom UI Builder, Keybind Registry & Config Manager for Grand Theft Otomatic VI (2D)
// @author       notlucas20
// @match        https://lucas6228.github.io/gta6ai/
// @match        https://lucas6228.github.io/gta6ai/index.html
// @grant        unsafeWindow
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @run-at       document-end
// /UserScript

(function () {
'use strict';

```
const CORE_VERSION = "2.0.0";
const CORE_AUTHOR = "notlucas20";

// Enforce strict 2D path guard
if (window.location.pathname.endsWith('3d.html')) {
    console.error("[GTO Mod Helper] ABORTED: 3D build detected. Modding is strictly restricted to the 2D version.");
    return;
}

const waitForBaseAPI = setInterval(() => {
    if (unsafeWindow.GameModAPI && unsafeWindow.GameModAPI.state && unsafeWindow.GameModAPI.state.player) {
        clearInterval(waitForBaseAPI);
        bootstrapModHelper(unsafeWindow.GameModAPI);
    }
}, 40);

function bootstrapModHelper(GameAPI) {
    if (unsafeWindow.GTOModHelper) {
        console.warn("[GTO Mod Helper] Framework already initialized.");
        return;
    }

    const Registry = {
        mods: new Map(),
        keybinds: new Map(),
        activeKeys: new Set(),
        uiSections: new Map(),
        customEvents: new Map(),
        scheduledTasks: [],
        lastPlayerState: { inCar: false, wanted: 0, busted: false, hp: 100 }
    };

    let taskIdCounter = 1;

    const EventBus = {
        on(eventName, callback) {
            if (!Registry.customEvents.has(eventName)) Registry.customEvents.set(eventName, new Set());
            Registry.customEvents.get(eventName).add(callback);
            return () => this.off(eventName, callback);
        },
        off(eventName, callback) {
            if (Registry.customEvents.has(eventName)) Registry.customEvents.get(eventName).delete(callback);
        },
        emit(eventName, payload) {
            if (Registry.customEvents.has(eventName)) {
                Registry.customEvents.get(eventName).forEach(fn => {
                    try { fn(payload); } catch (err) { Helper.error("EventBus", `Error in listener for '${eventName}':`, err); }
                });
            }
        }
    };

    window.addEventListener('keydown', (e) => {
        if (e.code === 'F2') {
            e.preventDefault();
            UI.toggleVisibility();
            return;
        }
        if (document.activeElement && document.activeElement.classList.contains('gto-mh-input')) return;

        const isFirstPress = !Registry.activeKeys.has(e.code);
        Registry.activeKeys.add(e.code);

        if (isFirstPress) {
            Registry.keybinds.forEach((kb) => {
                const mod = Registry.mods.get(kb.modId);
                if (mod && !mod.enabled) return;
                if (!kb.hold && kb.code === e.code) {
                    try { kb.callback(e); } catch (err) { Helper.error(kb.modId, `Keybind error:`, err); }
                }
            });
        }
    });

    window.addEventListener('keyup', (e) => { Registry.activeKeys.delete(e.code); });
    window.addEventListener('blur', () => { Registry.activeKeys.clear(); });

    const WorldTools = {
        CONSTANTS: { ROAD_WIDTH: 88, BLOCK_SIZE: 300, GRID_COUNT: 8, CELL_SIZE: 388, WORLD_SIZE: 3192 },
        getPlayerPos() {
            const p = GameAPI.state.player;
            if (!p) return { x: 0, y: 0, angle: 0, inCar: false };
            return p.car ? { x: p.car.x, y: p.car.y, angle: p.car.angle, inCar: true } : { x: p.x, y: p.y, angle: p.angle, inCar: false };
        },
        teleportPlayer(x, y) {
            const p = GameAPI.state.player;
            if (!p) return false;
            const cx = Math.max(30, Math.min(this.CONSTANTS.WORLD_SIZE - 30, x));
            const cy = Math.max(30, Math.min(this.CONSTANTS.WORLD_SIZE - 30, y));
            if (p.car) { p.car.x = cx; p.car.y = cy; }
            p.x = cx; p.y = cy;
            GameAPI.state.cam.x = cx; GameAPI.state.cam.y = cy;
            return true;
        },
        spawnCustomCop(x, y) {
            const p = this.getPlayerPos();
            const cop = { x, y, angle: Math.atan2(p.y - y, p.x - x), speed: 0, r: 16, flash: 0 };
            GameAPI.collections.cops.push(cop);
            EventBus.emit('entity:copSpawned', cop);
            return cop;
        },
        spawnCustomPed(x, y, options = {}) {
            const ped = {
                x, y,
                dir: options.dir ?? GameAPI.utils.rand(0, Math.PI * 2),
                timer: options.timer ?? 1.5,
                speed: options.speed ?? 50,
                walk: 0,
                skin: options.skin ?? '#e0b48c',
                shirt: options.shirt ?? '#38bdf8',
                dead: false
            };
            GameAPI.collections.peds.push(ped);
            EventBus.emit('entity:pedSpawned', ped);
            return ped;
        },
        getEntitiesInRadius(x, y, radius) {
            const r2 = radius * radius;
            const distSq = (ax, ay) => (ax - x) * (ax - x) + (ay - y) * (ay - y);
            return {
                peds: GameAPI.collections.peds.filter(p => !p.dead && distSq(p.x, p.y) <= r2),
                cops: GameAPI.collections.cops.filter(c => distSq(c.x, c.y) <= r2)
            };
        },
        clearAllCops() {
            GameAPI.state.wanted = 0;
            GameAPI.state.heat = 0;
            GameAPI.collections.cops.length = 0;
        }
    };

    GameAPI.on('update', (dt) => {
        const state = GameAPI.state;
        const player = state.player;

        Registry.keybinds.forEach((kb) => {
            if (!kb.hold) return;
            const mod = Registry.mods.get(kb.modId);
            if (mod && !mod.enabled) return;
            if (Registry.activeKeys.has(kb.code)) {
                try { kb.callback(dt); } catch (err) { Helper.error(kb.modId, `Hold keybind error:`, err); }
            }
        });

        for (let i = Registry.scheduledTasks.length - 1; i >= 0; i--) {
            const task = Registry.scheduledTasks[i];
            const mod = Registry.mods.get(task.modId);
            if (mod && !mod.enabled) continue;
            task.remaining -= dt;
            if (task.remaining <= 0) {
                try { task.callback(); } catch (err) { Helper.error(task.modId, `Task error:`, err); }
                if (task.repeat) task.remaining = task.interval;
                else Registry.scheduledTasks.splice(i, 1);
            }
        }

        if (player) {
            const inCar = Boolean(player.car);
            if (inCar && !Registry.lastPlayerState.inCar) EventBus.emit('player:enterCar', { car: player.car, player });
            else if (!inCar && Registry.lastPlayerState.inCar) EventBus.emit('player:exitCar', { player });
            Registry.lastPlayerState.inCar = inCar;

            if (state.wanted !== Registry.lastPlayerState.wanted) {
                EventBus.emit('wanted:changed', { oldLevel: Registry.lastPlayerState.wanted, newLevel: state.wanted });
                Registry.lastPlayerState.wanted = state.wanted;
            }
        }

        Registry.mods.forEach((mod, modId) => {
            if (mod.enabled && mod.tickCallbacks.length > 0) {
                for (let i = 0; i < mod.tickCallbacks.length; i++) {
                    try {
                        mod.tickCallbacks[i](dt);
                    } catch (err) {
                        Helper.error(modId, `Mod crashed in update loop! Disabling.`, err);
                        mod.enabled = false;
                        mod.status = 'CRASHED';
                        UI.renderModsTab();
                        break;
                    }
                }
            }
        });
    });

    const UI = {
        activeTab: 'mods',
        minimized: false,
        init() {
            const style = document.createElement('style');
            style.textContent = `
                #gto-mh-container { position: fixed; top: 18px; right: 205px; width: 350px; background: rgba(11, 15, 25, 0.96); border: 1.5px solid #8b5cf6; border-radius: 10px; color: #f1f5f9; font-family: ui-monospace, Consolas, monospace; z-index: 999999; box-shadow: 0 18px 40px rgba(0,0,0,0.75); backdrop-filter: blur(10px); user-select: none; font-size: 12px; }
                #gto-mh-header { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: rgba(139, 92, 246, 0.16); border-bottom: 1px solid #334155; border-radius: 8px 8px 0 0; cursor: move; }
                #gto-mh-tabs { display: flex; border-bottom: 1px solid #334155; background: #0f172a; }
                .gto-mh-tab { flex: 1; padding: 7px 4px; text-align: center; cursor: pointer; color: #94a3b8; font-weight: bold; font-size: 11px; border-bottom: 2px solid transparent; }
                .gto-mh-tab.active { color: #a78bfa; border-bottom-color: #8b5cf6; background: rgba(139, 92, 246, 0.1); }
                #gto-mh-content { padding: 12px; max-height: 440px; overflow-y: auto; }
                .gto-mh-card { background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 9px 10px; margin-bottom: 8px; }
                .gto-mh-btn { background: #7c3aed; color: #fff; border: none; border-radius: 5px; padding: 6px 10px; font-family: inherit; font-size: 11px; font-weight: bold; cursor: pointer; }
                .gto-mh-btn.secondary { background: #334155; }
                .gto-mh-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
                .gto-mh-input { background: #0f172a; border: 1px solid #475569; color: #f8fafc; border-radius: 4px; padding: 4px 6px; font-family: inherit; font-size: 11px; width: 110px; }
                .gto-mh-badge { padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: bold; }
            `;
            document.head.appendChild(style);

            const root = document.createElement('div');
            root.id = 'gto-mh-container';
            root.innerHTML = `
                <div id="gto-mh-header">
                    <div><span style="color:#a78bfa; font-weight:900;">🧩 GTO MOD HELPER</span> <span style="color:#64748b; font-size:10px;">v${CORE_VERSION}</span></div>
                    <div style="display:flex; gap:6px; align-items:center;"><span style="font-size:10px; color:#94a3b8;">[F2]</span><button id="gto-mh-min-btn" class="gto-mh-btn secondary" style="padding:2px 7px;">_</button></div>
                </div>
                <div id="gto-mh-body-wrap">
                    <div id="gto-mh-tabs">
                        <div class="gto-mh-tab active" data-tab="mods">MODS (<span id="gto-mh-modcount">0</span>)</div>
                        <div class="gto-mh-tab" data-tab="controls">CONTROLS</div>
                        <div class="gto-mh-tab" data-tab="keybinds">KEYS</div>
                        <div class="gto-mh-tab" data-tab="inspector">INSPECT</div>
                    </div>
                    <div id="gto-mh-content"></div>
                </div>
            `;
            document.body.appendChild(root);

            root.querySelectorAll('.gto-mh-tab').forEach(tab => {
                tab.addEventListener('click', () => {
                    root.querySelectorAll('.gto-mh-tab').forEach(t => t.classList.remove('active'));
                    tab.classList.add('active');
                    this.activeTab = tab.dataset.tab;
                    this.renderActiveTab();
                });
            });

            document.getElementById('gto-mh-min-btn').addEventListener('click', () => {
                this.minimized = !this.minimized;
                document.getElementById('gto-mh-body-wrap').style.display = this.minimized ? 'none' : 'block';
            });

            const header = document.getElementById('gto-mh-header');
            let dragging = false, offX = 0, offY = 0;
            header.addEventListener('mousedown', (e) => {
                if (e.target.tagName === 'BUTTON') return;
                dragging = true; offX = e.clientX - root.offsetLeft; offY = e.clientY - root.offsetTop;
            });
            window.addEventListener('mousemove', (e) => {
                if (!dragging) return;
                root.style.left = Math.max(0, Math.min(window.innerWidth - 100, e.clientX - offX)) + 'px';
                root.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - offY)) + 'px';
                root.style.right = 'auto';
            });
            window.addEventListener('mouseup', () => { dragging = false; });

            setInterval(() => {
                if (!this.minimized && this.activeTab === 'inspector') this.renderInspectorTab();
            }, 250);

            this.renderActiveTab();
        },
        toggleVisibility() {
            const el = document.getElementById('gto-mh-container');
            if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
        },
        renderActiveTab() {
            document.getElementById('gto-mh-modcount').innerText = Registry.mods.size;
            if (this.activeTab === 'mods') this.renderModsTab();
            else if (this.activeTab === 'controls') this.renderControlsTab();
            else if (this.activeTab === 'keybinds') this.renderKeybindsTab();
            else if (this.activeTab === 'inspector') this.renderInspectorTab();
        },
        renderModsTab() {
            const container = document.getElementById('gto-mh-content');
            if (!container) return;
            if (Registry.mods.size === 0) {
                container.innerHTML = `<div style="color:#64748b; text-align:center; padding:16px;">No mods registered yet.</div>`;
                return;
            }
            container.innerHTML = '';
            Registry.mods.forEach((mod, modId) => {
                const card = document.createElement('div');
                card.className = 'gto-mh-card';
                const badgeColor = mod.status === 'CRASHED' ? '#ef4444' : (mod.enabled ? '#22c55e' : '#64748b');
                card.innerHTML = `
                    <div class="gto-mh-row">
                        <div><strong>${mod.manifest.name}</strong> <span style="color:#94a3b8; font-size:10px;">v${mod.manifest.version || '1.0'}</span></div>
                        <span class="gto-mh-badge" style="background:${badgeColor}22; color:${badgeColor}; border:1px solid ${badgeColor};">${mod.status === 'CRASHED' ? 'CRASHED' : (mod.enabled ? 'ENABLED' : 'DISABLED')}</span>
                    </div>
                    <div style="color:#94a3b8; font-size:11px; margin-bottom:6px;">${mod.manifest.description || 'No description.'}</div>
                    <div class="gto-mh-row" style="margin-bottom:0;">
                        <span style="color:#64748b; font-size:10px;">Author: ${mod.manifest.author || 'Unknown'}</span>
                        <button class="gto-mh-btn ${mod.enabled ? 'secondary' : ''}" data-toggle-mod="${modId}" style="padding:3px 8px; font-size:10px;">${mod.enabled ? 'Disable' : 'Enable'}</button>
                    </div>
                `;
                card.querySelector(`[data-toggle-mod="${modId}"]`).addEventListener('click', () => {
                    mod.enabled = !mod.enabled;
                    if (mod.enabled && mod.status === 'CRASHED') mod.status = 'OK';
                    this.renderModsTab();
                });
                container.appendChild(card);
            });
        },
        renderControlsTab() {
            const container = document.getElementById('gto-mh-content');
            if (!container) return;
            if (Registry.uiSections.size === 0) {
                container.innerHTML = `<div style="color:#64748b; text-align:center; padding:16px;">No mod UI controls registered.</div>`;
                return;
            }
            container.innerHTML = '';
            Registry.uiSections.forEach((section) => {
                const mod = Registry.mods.get(section.modId);
                if (mod && !mod.enabled) return;
                const card = document.createElement('div');
                card.className = 'gto-mh-card';
                card.innerHTML = `<div style="color:#a78bfa; font-weight:bold; font-size:11px; margin-bottom:8px; border-bottom:1px solid #334155; padding-bottom:4px;">${section.title}</div>`;
                section.controls.forEach(ctrl => {
                    const row = document.createElement('div');
                    row.className = 'gto-mh-row';
                    if (ctrl.type === 'button') {
                        const btn = document.createElement('button');
                        btn.className = `gto-mh-btn ${ctrl.variant || ''}`; btn.style.width = '100%'; btn.textContent = ctrl.label;
                        btn.addEventListener('click', () => ctrl.onClick());
                        row.appendChild(btn);
                    } else if (ctrl.type === 'toggle') {
                        const lbl = document.createElement('span'); lbl.textContent = ctrl.label;
                        const chk = document.createElement('input'); chk.type = 'checkbox'; chk.checked = Boolean(ctrl.getValue()); chk.style.accentColor = '#8b5cf6';
                        chk.addEventListener('change', () => ctrl.onChange(chk.checked));
                        row.appendChild(lbl); row.appendChild(chk);
                    } else if (ctrl.type === 'slider') {
                        const lbl = document.createElement('span'); lbl.textContent = `${ctrl.label}: ${ctrl.getValue()}`;
                        const inp = document.createElement('input'); inp.type = 'range'; inp.min = ctrl.min; inp.max = ctrl.max; inp.step = ctrl.step || 1; inp.value = ctrl.getValue(); inp.style.width = '115px'; inp.style.accentColor = '#8b5cf6';
                        inp.addEventListener('input', () => { lbl.textContent = `${ctrl.label}: ${inp.value}`; ctrl.onChange(parseFloat(inp.value)); });
                        row.appendChild(lbl); row.appendChild(inp);
                    } else if (ctrl.type === 'input') {
                        const lbl = document.createElement('span'); lbl.textContent = ctrl.label;
                        const wrap = document.createElement('div'); wrap.style.display = 'flex'; wrap.style.gap = '4px';
                        const inp = document.createElement('input'); inp.className = 'gto-mh-input'; inp.value = ctrl.defaultValue ?? '';
                        const btn = document.createElement('button'); btn.className = 'gto-mh-btn'; btn.textContent = ctrl.buttonText || 'Set';
                        btn.addEventListener('click', () => ctrl.onSubmit(inp.value));
                        wrap.appendChild(inp); wrap.appendChild(btn);
                        row.appendChild(lbl); row.appendChild(wrap);
                    }
                    card.appendChild(row);
                });
                container.appendChild(card);
            });
        },
        renderKeybindsTab() {
            const container = document.getElementById('gto-mh-content');
            if (!container) return;
            let html = `<div class="gto-mh-card"><div class="gto-mh-row" style="margin-bottom:0;"><span>Toggle Mod Helper UI</span><span class="gto-mh-badge" style="background:#334155; color:#f8fafc;">F2</span></div></div>`;
            Registry.keybinds.forEach((kb) => {
                html += `<div class="gto-mh-card"><div class="gto-mh-row" style="margin-bottom:2px;"><span>${kb.label} ${kb.hold ? '<em style="color:#a78bfa;">(Hold)</em>' : ''}</span><span class="gto-mh-badge" style="background:#7c3aed33; color:#c4b5fd; border:1px solid #7c3aed;">${kb.code}</span></div></div>`;
            });
            container.innerHTML = html;
        },
        renderInspectorTab() {
            const container = document.getElementById('gto-mh-content');
            if (!container) return;
            const p = GameAPI.state.player;
            const pos = WorldTools.getPlayerPos();
            const speed = p && p.car ? Math.round(Math.abs(p.car.speed) * 0.55) : 0;
            container.innerHTML = `
                <div class="gto-mh-card">
                    <div style="color:#a78bfa; font-weight:bold; margin-bottom:6px;">PLAYER TELEMETRY</div>
                    <div class="gto-mh-row"><span>Coordinates:</span><span>X: ${Math.round(pos.x)} | Y: ${Math.round(pos.y)}</span></div>
                    <div class="gto-mh-row"><span>Health (HP):</span><span>${p ? p.hp.toFixed(1) : 0} / 100</span></div>
                    <div class="gto-mh-row"><span>Mode:</span><span>${pos.inCar ? 'Driving' : 'On Foot'}</span></div>
                    <div class="gto-mh-row" style="margin-bottom:0;"><span>Speed:</span><span>${speed} KM/H</span></div>
                </div>
            `;
        }
    };

    const Helper = {
        version: CORE_VERSION,
        author: CORE_AUTHOR,
        game: GameAPI,
        events: EventBus,
        world: WorldTools,
        log(source, ...args) { console.log(`%c[GTO-MH | ${source}]`, 'color:#a78bfa; font-weight:bold;', ...args); },
        error(source, ...args) { console.error(`%c[GTO-MH | ${source}]`, 'color:#ef4444; font-weight:bold;', ...args); },
        notify(title, message, durationMs = 1800) {
            GameAPI.state.msg = title ? `[${title}] ${message}` : message;
            GameAPI.state.msgT = durationMs / 1000;
        },
        register(manifest, setupFn) {
            if (!manifest || !manifest.id || !manifest.name) {
                this.error("Core", "Mod registration failed: missing manifest id/name.");
                return false;
            }
            const modRecord = { manifest, enabled: true, status: 'OK', tickCallbacks: [] };
            Registry.mods.set(manifest.id, modRecord);

            const context = {
                api: GameAPI,
                helper: Helper,
                events: EventBus,
                world: WorldTools,
                onUpdate(fn) { modRecord.tickCallbacks.push(fn); },
                config: {
                    get(key, fallback) { return GM_getValue(`gtomh_${manifest.id}_${key}`, fallback); },
                    set(key, value) { GM_setValue(`gtomh_${manifest.id}_${key}`, value); }
                },
                keybinds: {
                    register(id, code, label, callback, options = {}) {
                        Registry.keybinds.set(`${manifest.id}:${id}`, { modId: manifest.id, code, label, callback, hold: Boolean(options.hold) });
                    }
                },
                ui: {
                    createSection(sectionId, title) {
                        const section = { modId: manifest.id, title, controls: [] };
                        Registry.uiSections.set(`${manifest.id}:${sectionId}`, section);
                        return {
                            addButton(label, onClick, variant = '') { section.controls.push({ type: 'button', label, onClick, variant }); return this; },
                            addToggle(label, getValue, onChange) { section.controls.push({ type: 'toggle', label, getValue, onChange }); return this; },
                            addSlider(label, min, max, step, getValue, onChange) { section.controls.push({ type: 'slider', label, min, max, step, getValue, onChange }); return this; },
                            addInput(label, placeholder, buttonText, onSubmit, defaultValue = '') { section.controls.push({ type: 'input', label, placeholder, buttonText, onSubmit, defaultValue }); return this; }
                        };
                    }
                }
            };

            try {
                setupFn(context);
                this.log("Core", `Loaded plugin: ${manifest.name}`);
            } catch (err) {
                modRecord.enabled = false;
                modRecord.status = 'CRASHED';
                this.error(manifest.id, "Initialization error:", err);
            }
            UI.renderActiveTab();
            return true;
        }
    };

    UI.init();
    unsafeWindow.GTOModHelper = Helper;

    // Built-in Dev Tools Plugin
    Helper.register({
        id: 'core_sandbox_tools',
        name: 'Core Sandbox & Dev Tools',
        version: CORE_VERSION,
        author: CORE_AUTHOR,
        description: 'Built-in cheats, teleports, and world tools.'
    }, ({ api, helper, config, ui, keybinds, world }) => {
        let godMode = config.get('godMode', false);
        let nitroMultiplier = config.get('nitroMultiplier', 650);

        Registry.mods.get('core_sandbox_tools').tickCallbacks.push(() => {
            if (godMode && api.state.player) api.state.player.hp = 100;
        });

        keybinds.register('nitro_boost', 'Space', 'Nitro Boost', () => {
            const p = api.state.player;
            if (p && p.car) {
                p.car.speed = nitroMultiplier;
                api.utils.burst(p.car.x - Math.cos(p.car.angle) * 22, p.car.y - Math.sin(p.car.angle) * 22, '#a78bfa', 2, 95);
            }
        }, { hold: true });

        ui.createSection('sandbox', 'Sandbox Tools')
            .addToggle('God Mode', () => godMode, (v) => { godMode = v; config.set('godMode', v); })
            .addButton('Spawn Cop', () => { const pos = world.getPlayerPos(); world.spawnCustomCop(pos.x + 150, pos.y + 150); helper.notify('Tools', 'Cop spawned'); })
            .addButton('Clear Cops', () => { world.clearAllCops(); helper.notify('Tools', 'Cops cleared'); }, 'secondary');
    });
}

```

})();
