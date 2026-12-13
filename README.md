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
