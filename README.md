# Vortex game extensions

Game support extensions for the Vortex mod manager.

## Download an extension

Drop the downloaded ZIP into **Extensions** in Vortex and restart when prompted. **WIP** means work in progress.

| Game | Nexus Mods | Vortex ZIP |
| --- | --- | --- |
| American McGee’s Alice | [Nexus Mods](https://www.nexusmods.com/site/mods/2621) | [Download 0.0.1](https://github.com/mitay-walle/vortex-extensions/releases/download/americanmcgeesalice-v0.0.1/americanmcgeesalice-vortex-v0.0.1.zip) |
| Bloodborne (Supermedo Windows) | WIP | — |
| Heavy Metal F.A.K.K. 2 | [Nexus Mods](https://www.nexusmods.com/site/mods/2620) | [Download 0.0.2](https://github.com/mitay-walle/vortex-extensions/releases/download/heavymetalfakk2-v0.0.2/heavymetalfakk2-vortex-v0.0.2.zip) |
| Mafia II (Classic) | [Nexus Mods](https://www.nexusmods.com/site/mods/2619) | [Download 0.0.5](https://github.com/mitay-walle/vortex-extensions/releases/download/mafia2-v0.0.5/mafia2-vortex-v0.0.5.zip) |
| Max Payne | WIP | — |
| Spore | [Nexus Mods](https://www.nexusmods.com/site/mods/2423) | [Download 0.1.3](https://github.com/mitay-walle/vortex-extensions/releases/download/spore-v0.1.3/game-spore-0.1.3.zip) |
| Spore Galactic Adventures | [Nexus Mods](https://www.nexusmods.com/site/mods/2424) | [Download 0.1.4](https://github.com/mitay-walle/vortex-extensions/releases/download/sporegalacticadventures-v0.1.4/game-sporegalacticadventures-0.1.4.zip) |
| Watch Dogs 2 | [Nexus Mods](https://www.nexusmods.com/site/mods/2622) | [Download 0.1.0](https://github.com/mitay-walle/vortex-extensions/releases/download/watchdogs2-v0.1.0/watchdogs2-vortex-v0.1.0.zip) |
| XCOM Enemy Unknown / Enemy Within | WIP | — |
| ZanZarah | WIP | — |

## Test a local extension in Vortex

Use this method instead of installing through **Extensions**.

1. Close Vortex. Press **Win + R**, open `%APPDATA%\Vortex\Plugins` and create a folder for the extension, such as `game-spore`.
2. Extract the ZIP or copy the **contents** of `games/spore/dist/` into that folder. You should see `game-spore\index.js` and `game-spore\info.json` directly inside it.
3. Start Vortex. Check **Extensions**, then open **Games** and select **Manage** for your game.
4. In **Mods**, install and enable a test mod. Click **Deploy Mods**, launch the game and check that the mod works.

[Official Vortex testing guide](https://github.com/Nexus-Mods/Vortex/wiki/How-to-test-a-game-extension) · [VS Code setup](https://github.com/Nexus-Mods/vortex-api/issues/35) · [Build an extension](CONTRIBUTING.md#build-from-source)
