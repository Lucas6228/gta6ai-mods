# 🧩 GTO VI Mod Helper API (Ultimate Core Loader v3.0)

Welcome to the official developer documentation for the **Headless Mod Helper API Framework** (`v3.0.0`) for *Grand Theft Otomatic VI* (`https://lucas6228.github.io/gta6ai/`).

Modeled after advanced core loaders like the Minecraft Fabric API and MelonLoader, this framework provides a clean, headless runtime environment. It supplies global plugin registration, a robust event bus, isolated persistent storage, and built-in entity query utilities without injecting unwanted UI bloat.

---

## 🚀 Installation & Setup

1. Make sure you have **Tampermonkey** installed in your browser.
2. Create a new userscript and install the **Mod Helper API Core Loader** (`gto_mod_helper.user.js`).
3. Ensure your Tampermonkey metadata header restricts execution strictly to the 2D game path:
   ```javascript
   // @match https://lucas6228.github.io/gta6ai/
   // @match https://lucas6228.github.io/gta6ai/index.html
   ```
4. Open the game. The headless core initializes automatically in the background, making `window.GTOModHelper` available for all downstream sub-mods.

---

## 🔌 Writing a Sub-Mod

Modular sub-mods register themselves to the core loader using `window.GTOModHelper.register()`. Here is an example of a complete sub-mod utilizing the v3.0 API features (event listeners, utility finders, and scoped config):

```javascript
// ==UserScript==
// @name         GTO VI Sub-Mod: Cop Radar & Auto-Heal
// @namespace    http://tampermonkey.net/
// @version      3.0
// @match        https://lucas6228.github.io/gta6ai/
// @match        https://lucas6228.github.io/gta6ai/index.html
// @grant        unsafeWindow
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    const waitForHelper = setInterval(() => {
        if (unsafeWindow.GTOModHelper) {
            clearInterval(waitForHelper);

            unsafeWindow.GTOModHelper.register({
                id: 'cop_radar_mod',
                name: 'Cop Radar & Auto-Heal',
                version: '1.0.0',
                author: 'YourName'
            }, ({ api, helper, config, events, utils }) => {
                
                helper.log('Radar', 'Sub-mod initialized successfully!');

                // 1. Persistent Storage Configuration
                let autoHealEnabled = config.get('auto_heal', true);

                // 2. Listen to custom framework events
                events.on('carJacked', (data) => {
                    helper.notify('Vehicle Jacked', `Speeding away in a ${data.car.color} car!`);
                });

                events.on('crimeCommitted', (data) => {
                    helper.log('Radar', `Crime detected! Wanted level increased to: ${data.wantedLevel}`);
                });

                // 3. Hook into the main frame update loop
                api.on('update', (dt) => {
                    const p = api.state.player;
                    if (!p) return;

                    // Auto-heal logic using config
                    if (autoHealEnabled) {
                        p.hp = Math.min(100, p.hp + 2 * dt);
                    }

                    // Utility check: find nearest cop to player
                    const nearestCop = utils.getNearestCop(p.x, p.y, 250);
                    if (nearestCop) {
                        // Custom mod logic when a cop is within 250px radius
                    }
                });
            });
        }
    }, 50);
})();
```

---

## 🛠️ API & Framework Reference

When your sub-mod registers via `GTOModHelper.register(manifest, callback)`, your callback receives an isolated context object containing the following tools:

### 1. `api` (Direct Game Engine Access)
* `api.state` — Live game state object (`player`, `wanted`, `heat`, `score`, `paused`, `shake`, `cam`).
* `api.collections` — Direct references to live arrays (`cars`, `peds`, `cops`, `buildings`, `parks`, `particles`).
* `api.actions` — Built-in game triggers (`spawnCop()`, `respawnPlayer()`, `toggleCar()`, `shoot()`).
* `api.utils` — Physics and math functions (`burst()`, `crime()`, `hitsBuilding()`, `rand()`, `randInt()`).
* `api.on('update', callback(dt))` — Hook into the core physics and frame update loop.

### 2. `helper` (Framework Utility Methods)
* `helper.log(modName, message)` — Prints a standardized, styled console log prefixed with your mod's name.
* `helper.notify(title, message, durationSec)` — Triggers an in-game toast banner notification on the HUD.

### 3. `config` (Scoped Persistent Storage)
* `config.get(key, defaultValue)` — Retrieves a saved configuration value from Tampermonkey storage, safely scoped to your mod's unique `id`.
* `config.set(key, value)` — Permanently saves a configuration value.
* `config.remove(key)` — Deletes a stored configuration key.

### 4. `events` (Custom Event Bus)
* `events.on(eventName, callback)` — Listen to core engine events dispatched by the framework. Supported event triggers include:
  * `'carJacked'` — Fired when the player enters or jacks a vehicle (`{ player, car }`).
  * `'crimeCommitted'` — Fired when the player's wanted level increases (`{ wantedLevel, delta }`).

### 5. `utils` (Advanced Entity Helpers)
* `utils.getNearestPed(x, y, maxDist)` — Returns the closest active pedestrian object within range, or `null`.
* `utils.getNearestCop(x, y, maxDist)` — Returns the closest active police cruiser within range, or `null`.
* `utils.spawnCustomPed(x, y, skin, shirt)` — Spawns a custom pedestrian entity at world coordinates `(x, y)` with custom color hex strings.
