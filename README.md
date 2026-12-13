# Vortex game extensions

Community translations and source code for Mitaywalle’s Vortex extensions.

## Download an extension

Choose your game and download its ZIP. Open **Extensions** in Vortex, drop the ZIP into the installer and restart when prompted. **WIP** means the extension is still in development.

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

Each [release](https://github.com/mitay-walle/vortex-extensions/releases) mirrors one published Nexus file. Use the named ZIP under **Assets**. GitHub’s automatic source archives contain the whole repository and cannot be installed in Vortex.

## Contribute

- [Add a translation](TRANSLATING.md#games) in the GitHub editor. No JavaScript or build tools are required.
- [Create a game extension](CONTRIBUTING.md) with a working example and a verification checklist.

For a correction to a single phrase, [open an issue](https://github.com/mitay-walle/vortex-extensions/issues/new) with the game, locale, original wording and suggested translation. Please omit personal paths, save files and account information.

## Development builds

Source and published builds can differ. For example, the Mafia II project here builds 0.0.1, while the published extension is 0.0.5. Merging a pull request does not publish a Nexus Mods release.

Watch Dogs 2, Max Payne and XCOM have game-specific save adapters. Other games currently offer folder access only. Some installer errors and technical messages still appear in English.

## How we test extensions in Vortex

We test the ZIP a player would install. Our maintainers use a Vortex MCP connection to repeat the steps below. Contributors can use the equivalent Vortex controls. Report automated checks, live Vortex checks and observed gameplay separately.

1. **Record the starting state.** Run `get_status` before making changes. Record the game edition, executable, active profile, staging and download folders, deployment method and pending changes. Use a clean test installation and a disposable profile. Protect existing saves and loose files. See [Nexus Mods’ guidance on isolated testing](https://github.com/Nexus-Mods/Vortex/blob/master/RELEASES.md#for-extension-developers).
2. **Map the supported layouts.** Check discovery and manual folder selection for each store and edition. Read mod authors’ instructions and inspect real archives, including dependencies, optional files and mixed layouts. For each mod type, record a sample URL, version, file ID, expected destination and visible effect in game. Document unsupported cases. See [Developing a game extension](https://github.com/Nexus-Mods/Vortex/wiki/How-to-develop-a-game-extension).
3. **Build and verify the ZIP.** Run the [build and tests](#build-from-source), then [verify the extracted package](CONTRIBUTING.md#verify-the-package). Our build adds localization and Save Games to the extension. Running GDL alone skips that step. Check that `index.js` and `info.json` sit at the archive root. See [Packaging a game extension](https://github.com/Nexus-Mods/Vortex/wiki/How-to-package-a-game-extension).
4. **Install in Vortex.** Drop the ZIP into Extensions, restart when idle and reconnect with `get_status`. Confirm discovery and the active profile. Check English and Russian labels, errors and cancellation. Verify that Save Games appears only for the target game. Where supported, test backups, imports and restores on disposable copies and check that previews follow the selected save.
5. **Deploy real mods.** Install a sample and its dependencies for each distinct layout. Wait for installation, enable the test set, resolve conflicts and run `deploy_mods`. Compare staged files with the paths and contents on disk. Test incompatible variants separately. Remove synthetic fixtures before launching. See [Testing a game extension](https://github.com/Nexus-Mods/Vortex/wiki/How-to-test-a-game-extension).
6. **Check gameplay and logs.** Record the time, run `launch_game`, load into gameplay and confirm each expected effect. After every run, inspect fresh game, loader and Vortex logs, crash reports and Windows events. Record missing logs. If a check fails, compare with a clean run and isolate the mod or dependency.
7. **Restore and report.** Switch back to the original profile, restore its deployment and verify the resulting files. Report results by edition and mod type. Mark anything blocked or unobserved, including gameplay if only the launch request succeeded. Redact personal paths and account details.

For releases, follow the [Nexus Mods upload guide](https://github.com/Nexus-Mods/Vortex/wiki/How-to-upload-an-extension-to-nexus). We mirror each published ZIP in a separate GitHub release after checking its version and SHA-256 against the Nexus file report.

## Build from source

Use Node.js 22.20 or newer, pnpm and Git. ZIP packaging uses Windows PowerShell. Run these commands from the repository root. Spore, Galactic Adventures, Bloodborne and Max Payne can skip the GDL setup.

~~~powershell
pnpm install --frozen-lockfile
git clone https://github.com/Nexus-Mods/game-description-language.git gdl
git -C gdl checkout 9e6981d903a160d05199c7646ecf5633ec460e61
pnpm --dir gdl install --frozen-lockfile
pnpm --dir gdl build
node tools/build.mjs watchdogs2 --package
~~~

Replace watchdogs2 with the folder name under games. The build regenerates that game's dist directory. The ZIP goes into its out directory.

To run all tests, build every game first. The full suite requires GDL.

~~~powershell
Get-ChildItem games -Directory | ForEach-Object { node tools/build.mjs $_.Name }
pnpm test
~~~

The tests use a simulated Vortex host. Test the packaged ZIP in Vortex before a release.
