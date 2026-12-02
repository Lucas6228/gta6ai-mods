# 🧩 GTO VI Mod Helper Framework (Core Loader)

Welcome to the official **Mod Helper Framework** for *Grand Theft Otomatic VI* (`https://lucas6228.github.io/gta6ai/`). 

Modeled after core mod loaders like the Minecraft Fabric API, BTD6 Mod Helper, and MelonLoader, this framework provides a centralized event bus, shared UI registry, persistent configuration system, and plugin management API. It allows developers and modders to write modular sub-mods that hook into the game seamlessly without duplicating boilerplate or breaking the game engine.

---

## 🚀 Installation & Setup

1. Make sure you have **Tampermonkey** installed in your browser.
2. Create a new userscript and install the **Mod Helper Core Loader** (`gto_mod_helper.user.js`).
3. Ensure your Tampermonkey header matches the target 2D game URL strictly:
   ```javascript
   // @match https://lucas6228.github.io/gta6ai/
   // @match https://lucas6228.github.io/gta6ai/index.html
   ```
4. Open the game. Press **`F2`** to open or close the **Mod Helper Dashboard** at any time.

---

## 🔌 Writing a Sub-Mod (Plugin API)

Other scripts can register themselves to the Mod Helper framework using `window.GTOModHelper.register()`. Here is an example of a complete sub-mod:

```javascript
// ==UserScript==
// @name         GTO VI Sub-Mod: Infinite Ammo & Speed Boost
// @namespace    http://tampermonkey.net/
// @version      1.0
// @match        https://lucas6228.github.io/gta6ai/
// @match        https://lucas6228.github.io/gta6ai/index.html
// @grant        unsafeWindow
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    // Poll until the Core Mod Helper is loaded
    const waitForHelper = setInterval(() => {
        if (unsafeWindow.GTOModHelper) {
            clearInterval(waitForHelper);

            // Register your plugin with the Mod Helper framework
            unsafeWindow.GTOModHelper.register({
                id: 'my_custom_plugin',
                name: 'Super Speed & Ammo',
                version: '1.0.0',
                author: 'YourName'
            }, ({ api, helper, config }) => {
                
                helper.log('MyPlugin', 'Sub-mod initialized successfully!');

                // 1. Persistent Storage Example
                let boostEnabled = config.get('boost_active', true);

                // 2. Register a custom UI section into the F2 Mod Helper menu
                helper.registerUISection('my_plugin_ui', () => `
                    <div style="font-size: 11px; font-weight: bold; color: #38bdf8; margin: 6px 0;">MY PLUGIN CONTROLS</div>
                    <button id="plugin-boost-btn" style="background: #0284c7; color: white; border: none; padding: 6px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer; width: 100%;">
                        Toggle Speed Boost
                    </button>
                `);

                setTimeout(() => {
                    const btn = document.getElementById('plugin-boost-btn');
                    if (btn) {
                        btn.addEventListener('click', () => {
                            boostEnabled = !boostEnabled;
                            config.set('boost_active', boostEnabled);
                            helper.notify('Super Speed', `Boost is now ${boostEnabled ? 'ON' : 'OFF'}`);
                        });
                    }
                }, 400);

                // 3. Hook into the game loop via GameModAPI
                api.on('update', (dt) => {
                    if (boostEnabled && api.state.player && api.state.player.car) {
                        api.state.player.car.speed = 500;
                    }
                });
            });
        }
    }, 50);
})();
```

---

## 🛠️ Core Framework API Reference

The callback object passed to your registered plugin provides three main interfaces: `api`, `helper`, and `config`.

### 1. `api` (Direct Game Engine Access)
* `api.state` — Live game state variables (`player`, `wanted`, `heat`, `score`, `paused`, `shake`, `cam`).
* `api.collections` — Active live arrays (`cars`, `peds`, `cops`, `buildings`, `parks`, `particles`).
* `api.actions` — Built-in game triggers (`spawnCop()`, `respawnPlayer()`, `toggleCar()`, `shoot()`).
* `api.utils` — Physics and math helpers (`burst()`, `crime()`, `hitsBuilding()`, `rand()`, `randInt()`).
* `api.on('update', callback(dt))` — Hook into the main physics/frame update loop.

### 2. `helper` (Framework Utility Methods)
* `helper.log(modName, message)` — Prints a styled, prefixed console log.
* `helper.notify(title, message, durationMs)` — Triggers an in-game toast message on the HUD.
* `helper.registerUISection(sectionId, renderFn)` — Injects custom HTML elements into the main Mod Helper dashboard menu (`F2`).

### 3. `config` (Persistent Storage)
* `config.get(key, defaultValue)` — Retrieves a saved configuration value from Tampermonkey storage, scoped specifically to your mod's `id`.
* `config.set(key, value)` — Saves a configuration value permanently.

---

## ⌨️ Default Hotkeys
* **`F2`** — Toggle the Mod Helper master dashboard overlay.