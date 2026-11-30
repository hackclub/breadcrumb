import { test } from "node:test";
import assert from "node:assert/strict";
import { iconGaps } from "../lib/app-icon-coverage";
import { appSeed, findApp } from "../lib/apps";

test("icon review distinguishes unknown app identifiers from known apps needing artwork", () => {
  const gaps = iconGaps(
    [
      { name: "Telegram", id: "org.telegram.desktop", seconds: 30 },
      { name: "New Editor", id: "example.editor.exe", seconds: 50 },
      { name: "Finder", id: "com.apple.finder", seconds: 70 },
    ],
    appSeed,
  );
  assert.deepEqual(
    gaps.map(({ name, catalogId, reason }) => ({ name, catalogId, reason })),
    [
      { name: "New Editor", catalogId: null, reason: "Not in catalog" },
      { name: "Finder", catalogId: "finder", reason: "Needs artwork review" },
    ],
  );
});

test("official and default Apple artwork resolves captured bundle IDs without review gaps", () => {
  const apps = [
    ["Helium", "net.imput.helium", "helium"],
    ["Slick", "dev.slick.Slick", "slick"],
    ["Ghostty", "com.mitchellh.ghostty", "ghostty"],
    ["Vesktop", "dev.vencord.vesktop", "vesktop"],
    ["Spotifast", "rocks.spotifast.Spotifast", "spotifast"],
    ["Ladybird", "org.ladybird.Ladybird", "ladybird"],
    ["Nightly", "org.mozilla.nightlyunofficial", "firefox-nightly"],
    ["Google Chrome for Testing", "com.google.chrome.for.testing", "chrome-for-testing"],
    ["Electron", "com.github.Electron", "electron"],
    ["Activity Monitor", "com.apple.ActivityMonitor", "activity-monitor"],
    ["Mail", "com.apple.mail", "mail"],
    ["Preview", "com.apple.Preview", "preview"],
    ["System Settings", "com.apple.systempreferences", "settings"],
    ["Notion Calendar", "notion-calendar", "notion-calendar"],
    ["Mullvad VPN", "net.mullvad.vpn", "mullvad"],
    ["Modrinth App", "ModrinthApp", "modrinth"],
    ["CleanShot X", "pl.maketheweb.cleanshotx", "cleanshot"],
    ["T3 Code (Alpha)", "com.t3tools.t3code", "t3-code"],
  ];
  for (const [name, id, catalogId] of apps) assert.equal(findApp(appSeed, name, id)?.id, catalogId);
  assert.deepEqual(
    iconGaps(
      apps.map(([name, id]) => ({ name, id, seconds: 30 })),
      appSeed,
    ),
    [],
  );
});
