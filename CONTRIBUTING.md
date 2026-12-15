# Create a Vortex game extension

Run these commands in PowerShell from the repository root. See [Nexus Mods’ VS Code setup](https://github.com/Nexus-Mods/vortex-api/issues/35) for editor configuration.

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
node tools/game-ids.cjs | ForEach-Object { node tools/build.mjs $_ }
pnpm test
~~~

The tests use a simulated Vortex host. Test the packaged ZIP in Vortex before a release.

## Choose a layout

Each installable extension has a directory under [games](games) named after its stable Vortex game ID. The build discovers directories containing `game.yaml` or `info.json`. Run `node tools/game-ids.cjs` to list them.

- **GDL** is the default for a new ID. [Mafia II](games/mafia2/game.yaml) shows routing, tests and a TypeScript hook. The [GDL entry point](tools/gdl-entry.js) registers the folder-only Save Games page.
- **Native or hybrid extensions** need an explicit branch in [the build script](tools/build.mjs). A new src/index.js alone will be ignored. See [Max Payne](games/maxpayne/src/index.js) for native registration and [XCOM](games/xcom/src/index.js) for a native wrapper around GDL. Include each runtime dependency and asset. Exclude tests and research files.
- **Spore** and **Galactic Adventures** share [one entry point and icon](games/spore-base). Their [base game](games/spore) and [expansion](games/sporegalacticadventures) directories hold separate definitions, artwork, metadata and resources. Build both IDs after changing shared code.

## Try a minimal extension

This fictional example tests packaging and archive routing without a game install. Use a disposable checkout. Do not install or submit the example.

~~~powershell
New-Item -ItemType Directory games/doccheck/src/locales
Copy-Item games/zanzarahthehiddenportal/src/locales/*.json games/doccheck/src/locales
~~~

Create **games/doccheck/game.yaml** with the following content. The rule keeps Data and its contents, drops the outer folder and ignores the accompanying notes.

~~~yaml
gdl: 1
version: 0.0.1
game:
  id: doccheck
  name: Documentation Check
  executable: doccheck.exe
  requiredFiles: [doccheck.exe]
modTypes:
  - { id: root, name: Game Folder, path: "${installPath}" }
installers:
  - id: data
    priority: 20
    when: { hasFile: "**/Data/**" }
    route:
      - { match: "**/Data/**", anchor: "**/Data/", take: self, placeAt: "${installPath}", modType: root }
tests:
  corpus: off
  cases:
    - name: Strip the wrapper and keep Data
      archive: [Example/Data/sample.txt, Example/notes.txt]
      expect:
        matched: data
        modType: root
        plan: ["${installPath}/Data/sample.txt"]
~~~

~~~powershell
node tools/check-locales.mjs
node tools/build.mjs doccheck --package
pnpm exec vitest run games/doccheck
~~~

Expect a verified doccheck-savegames page, a ZIP under **games/doccheck/out/** and a passing test for the archive above. Check the test count because Vitest allows an empty suite. The example uses manual discovery. Discard the temporary checkout when done.

## Adapt the design to a real game

1. **Verify discovery.** Check each store, edition and standalone release. Record evidence for IDs, executables, required files, mod roots and save locations. Test manual selection. Leave unverified store IDs out. Keep the Nexus game domain distinct from the extension’s site mod ID.
2. **Design installers from real archives.** Read the authors’ instructions. Record a sample URL, version, file ID, archive tree, destination, dependencies, ordering and expected effect for each type. Include mixed layouts, alternatives, unsupported files and manual steps. Preserve existing mod type IDs on updates.
3. **Write the declaration.** Use the [pinned GDL reference](https://github.com/Nexus-Mods/game-description-language/blob/9e6981d903a160d05199c7646ecf5633ec460e61/README.md) for stores, routing and validators. Supply the actual logo file if declared. Add tests.cases for declarative routes and src/hooks.test.ts for custom hooks. Compare any corpus results with the actual mod count and report fetch failures.
4. **Integrate saves.** Register exactly one game-scoped [shared page](vortex-save-page/save-game-manager.js). The default GDL wrapper provides safe folder access. For verified formats, wire a game-specific [configuration and adapter](games/maxpayne/src/save-game-config.js) instead of the folder-only registration. Test live folders, backups, installed packs and restores on disposable copies. Check for embedded or companion screenshots and document the result. Verify the shared page supports the preview before promising it.
5. **Update the README.** Add a row to the [downloads table](README.md#download-an-extension). Mark unpublished games WIP. Keep private paths, credentials, game data and user saves out of the pull request.

## Find game logs and crash reports

For each new extension, try to find game logs and crash reports automatically. Check the game and executable folders, game-specific user data, engine log folders and Windows crash reports. Match files to the executable and test run timestamps. Resolve verified paths from the active installation and user profile.

Document what you found or where you looked. Missing logs should never block the game. Keep logs and dumps local.

## Verify the package

Replace doccheck with the real ID. Build every game before running the [full suite](#build-from-source). The full suite loads each built entry point.

~~~powershell
$id = 'doccheck'
node tools/build.mjs $id --package
if ($LASTEXITCODE) { throw 'Build failed' }
$version = (Get-Content "games/$id/dist/info.json" -Raw | ConvertFrom-Json).version
$zip = "games/$id/out/$id-vortex-v$version.zip"
$check = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
Expand-Archive -LiteralPath $zip -DestinationPath $check
node vortex-save-page/verify.js $check
Get-ChildItem $check
Get-ChildItem "$check/locales"
~~~

Verify index.js, info.json, localization.js and locales at the archive root. The verifier executes the extension with a simulated host. Run it only on trusted code. Remove the temporary verification directory after review.

For live testing, record the original Vortex profile, deployment method and pending changes. Install the ZIP, restart Vortex and use a disposable profile. Check discovery, language switching, Save Games visibility and real mods for each supported layout. In classic and modern Vortex, verify that save details expand by default on first selection and that users can collapse and reopen the pane. Compare staged and deployed files. Launch the game, confirm the expected effects and inspect fresh game, loader, Vortex and crash logs. Restore and verify the original deployment. Report untested editions and blocked checks separately.

## Publish an update

The [official Nexus upload action](https://github.com/Nexus-Mods/upload-action) updates an existing file. For a new game, upload the first version on Nexus and add its site mod ID and file group ID to [the verifier](tools/nexus-release.py).

1. Create a GitHub prerelease for one game with a tag such as **spore-v0.1.4**. Attach exactly one tested ZIP with the matching version.
2. Under **Actions → Upload extension to Nexus Mods → Run workflow**, select **main**, enter the tag and leave the upload box unchecked. Check the destination, version and SHA-256.
3. To publish, configure the repository secret `NEXUSMODS_API_KEY` and rerun with the box checked. The workflow requires a newer version and updates the primary download and mod version.
4. Verify the file on Nexus, add its link to the GitHub release and mark the release stable.
