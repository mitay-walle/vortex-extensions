# Translating a Vortex extension

Each game has its own English template and translations in **games/<game>/src/locales/**. The language follows Vortex. Translations affect the extension interface, leaving the game and mods unchanged.

## Games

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

## Submit through GitHub

1. Choose a [game](#games). Open **en.json** and copy the raw file contents.
2. Return to the locales directory and choose **Add file → Create new file**. Name the file with a language tag such as **fr.json**, **pt-BR.json** or **zh-Hans.json**. To improve an existing translation, open that file and click the pencil.
3. Paste the English template. Translate the values on the right. Keep all keys on the left exactly as written, including punctuation and spaces. Use UTF-8 JSON with double quotes, no comments and no trailing commas.
4. Save the change on a branch or personal fork. Open a pull request against **main**. Mention the game, locale and any wording you would like reviewed. The translation check runs automatically.

For example, the Watch Dogs 2 template includes this entry.

~~~json
{
  "{{count}} missions": "{{count}} missions"
}
~~~

The Spanish translation could read as follows.

~~~json
{
  "{{count}} missions": "Misiones completadas: {{count}}"
}
~~~

Keep every placeholder exactly once for each occurrence in the original. You can move placeholders to fit the sentence. Keep product names, filenames and folder names recognizable. Make confirmation buttons distinct from Cancel. Use the English value for any phrase you cannot translate yet.

## Check your work

With Node.js 22, run this from the repository root. No package installation is required.

~~~sh
node tools/check-locales.mjs
~~~

The validator reports missing or unknown keys, invalid JSON, empty values, invalid language tags and placeholder mismatches. To preview changes, put the JSON file in the installed extension’s **locales** directory next to **en.json**, restart Vortex and select the language in Vortex. Keep a separate copy because extension updates can replace local files. A catalog alone does not add a new language to Vortex’s language selector.

A regional locale falls back to its parent and then English. Invalid translation files are skipped at runtime. Builds require complete catalogs. To report a problem without editing files, [open an issue](https://github.com/mitay-walle/vortex-extensions/issues/new).
