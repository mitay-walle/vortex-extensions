# Vortex game extensions

Game support extensions for the Vortex mod manager.

## Download an extension

Drop the downloaded ZIP into **Extensions** in Vortex and restart when prompted. **WIP** means work in progress.

| Game | Download |
| --- | --- |
| American McGee’s Alice | [Nexus Mods](https://www.nexusmods.com/site/mods/2621) |
| Bloodborne (Supermedo Windows) | [GitHub prerelease](https://github.com/mitay-walle/vortex-extensions/releases/tag/bloodborne-v0.1.0) |
| Guitar Hero World Tour | WIP |
| Heavy Metal F.A.K.K. 2 | [Nexus Mods](https://www.nexusmods.com/site/mods/2620) |
| Mafia II (Classic) | [Nexus Mods](https://www.nexusmods.com/site/mods/2619) |
| Max Payne | WIP |
| Spore | [Nexus Mods](https://www.nexusmods.com/site/mods/2423) |
| Spore Galactic Adventures | [Nexus Mods](https://www.nexusmods.com/site/mods/2424) |
| Watch Dogs 2 | [Nexus Mods](https://www.nexusmods.com/site/mods/2622) |
| XCOM Enemy Unknown / Enemy Within | WIP |
| ZanZarah | [Nexus Mods](https://www.nexusmods.com/site/mods/2745) |

## Test a local extension in Vortex

Use this method instead of installing through **Extensions**.

1. Close Vortex. Press **Win + R**, open `%APPDATA%\Vortex\Plugins` and create a folder for the extension, such as `game-spore`.
2. Extract the ZIP or copy the **contents** of `games/spore/dist/` into that folder. You should see `game-spore\index.js` and `game-spore\info.json` directly inside it.
3. Start Vortex. Check **Extensions**, then open **Games** and select **Manage** for your game.
4. In **Mods**, install and enable a test mod. Click **Deploy Mods**, launch the game and check that the mod works.

[Official Vortex testing guide](https://github.com/Nexus-Mods/Vortex/wiki/How-to-test-a-game-extension) · [VS Code setup](https://github.com/Nexus-Mods/vortex-api/issues/35) · [Build an extension](CONTRIBUTING.md#build-from-source)

### Save Games line endings

Keep JavaScript in `vortex-save-page/` in UTF-8 with LF line endings on every platform. The repository's `.gitattributes` pins LF on checkout. Packaging copies the shared modules byte for byte. A CRLF copy in an old build fails verification even if the code is identical.

If verification reports a mismatch, compare the affected file with the shared source. Preserve any code changes, save the shared source with LF and rebuild with `node tools/build.mjs <game-id> --package`. Extract the ZIP into an empty directory and run `node vortex-save-page/verify.js <extracted-directory>` from the repository root. Verify the extracted bytes unchanged.
