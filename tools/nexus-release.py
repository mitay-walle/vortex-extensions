"""Verify an existing release without extracting or running extension code."""
import hashlib
import json
import os
import re
import subprocess
import urllib.request
import zipfile
from pathlib import Path

# Nexus site mod ID, v3 file group ID, display name.
TARGETS = {
    "americanmcgeesalice": (2621, 8409759, "American McGee's Alice Game Extension"),
    "heavymetalfakk2": (2620, 8409597, "Heavy Metal Fakk 2 Game Extension"),
    "mafia2": (2619, 8409309, "Mafia 2 Game Extension"),
    "spore": (2423, 8093397, "Spore Game Extension"),
    "sporegalacticadventures": (2424, 8095596, "Spore Galactic Adventures Vortex Game Extension"),
    "watchdogs2": (2622, 8409771, "Watch Dogs 2 Game Extension"),
}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def main():
    tag = os.environ["TAG"]
    game, _, version = tag.partition("-v")
    require(game in TARGETS and re.fullmatch(r"\d+\.\d+\.\d+", version), "Unknown game or invalid tag")
    mod, group, title = TARGETS[game]
    repo = os.environ["GITHUB_REPOSITORY"]
    release = json.loads(subprocess.check_output(["gh", "api", f"repos/{repo}/releases/tags/{tag}"]))
    assets = [a for a in release["assets"] if a["name"].endswith(".zip")]
    require(len(assets) == 1, "Attach exactly one extension ZIP")
    asset = assets[0]
    filename = asset["name"]
    require(re.fullmatch(r"[a-zA-Z0-9._-]+\.zip", filename), "Unexpected ZIP filename")
    path = Path(filename)
    with path.open("xb") as out:
        subprocess.run(["gh", "api", "-H", "Accept: application/octet-stream",
                        f"repos/{repo}/releases/assets/{asset['id']}"], stdout=out, check=True)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    require(asset.get("digest") == "sha256:" + digest, "GitHub checksum mismatch")
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        require(len(names) == len(set(names)) and {"index.js", "info.json"} <= set(names),
                "Duplicate files or missing extension entry point")
        require(archive.testzip() is None, "Damaged ZIP")
        info = json.loads(archive.read("info.json"))
        require(info["version"] == version, "Tag and ZIP versions differ")
        if game in ("spore", "sporegalacticadventures"):
            # Original Spore packages store the ID in game.js.
            source = archive.read("game.js").decode("utf-8-sig")
            require(re.search(rf"^\s*id:\s*['\"]{game}['\"]", source, re.M), "Wrong Spore edition")
        else:
            require(info.get("id") == game, "Wrong game ID")

    query = f"{{modFiles(gameId:2295,modId:{mod}){{groupId version}}}}"
    request = urllib.request.Request("https://api.nexusmods.com/v2/graphql",
                                     data=json.dumps({"query": query}).encode(),
                                     headers={"Content-Type": "application/json",
                                              "User-Agent": "mitay-walle/vortex-extensions release verifier/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        files = json.load(response)["data"]["modFiles"]
    versions = [f["version"] for f in files if f["groupId"] == group]
    require(versions, "No matching Nexus file group")
    latest = max(tuple(map(int, v.split("."))) for v in versions)
    newer = tuple(map(int, version.split("."))) > latest
    print(f"{tag} -> https://www.nexusmods.com/site/mods/{mod} (file group {group})")
    print(f"{filename} SHA-256 {digest}")
    print("Latest Nexus version:", ".".join(map(str, latest)))
    if os.environ.get("PUBLISH") != "true":
        print("Dry run only.", "New version." if newer else "Already published or older.")
        return
    require(newer, "Refusing to upload an existing or older version")
    with open(os.environ["GITHUB_OUTPUT"], "a") as out:
        print(f"group={group}\nfilename={filename}\nversion={version}\ntitle={title}\nready=true", file=out)


if __name__ == "__main__":
    main()
