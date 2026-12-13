# Vortex game extensions

Community translations and source code for Mitaywalle’s Vortex extensions.

## Contribute a translation

Choose a game below, copy its **en.json** into a new language file such as **es.json**, translate the values and open a pull request. You can do this in the GitHub browser editor. No JavaScript or build tools are needed. See [the translation guide](TRANSLATING.md) for examples, language codes and testing.

| Game | Translation files |
| --- | --- |
| American McGee’s Alice | [locales](games/americanmcgeesalice/src/locales) |
| Bloodborne (Supermedo Windows) | [locales](games/bloodborne/src/locales) |
| Heavy Metal F.A.K.K. 2 | [locales](games/heavymetalfakk2/src/locales) |
| Mafia II (Classic) | [locales](games/mafia2/src/locales) |
| Max Payne | [locales](games/maxpayne/src/locales) |
| Spore | [locales](games/spore/src/locales) |
| Spore Galactic Adventures | [locales](games/sporegalacticadventures/src/locales) |
| Watch Dogs 2 | [locales](games/watchdogs2/src/locales) |
| XCOM Enemy Unknown / Enemy Within | [locales](games/xcom/src/locales) |
| ZanZarah | [locales](games/zanzarahthehiddenportal/src/locales) |

For a correction to a single phrase, [open an issue](https://github.com/mitay-walle/vortex-extensions/issues/new) with the game, locale, original wording and suggested translation. Please omit personal paths, save files and account information.

## Using the extensions

Use a packaged extension ZIP in Vortex. GitHub’s source archive contains multiple projects and cannot be installed as one extension. Merging a pull request does not automatically publish a Nexus Mods release.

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

To run all tests, build all ten games first.

~~~powershell
Get-ChildItem games -Directory | ForEach-Object { node tools/build.mjs $_.Name }
pnpm test
~~~

The tests use a simulated Vortex host. Test the packaged ZIP in Vortex before a release.
