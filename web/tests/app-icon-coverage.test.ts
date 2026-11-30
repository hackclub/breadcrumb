import { test } from "node:test";
import assert from "node:assert/strict";
import { iconGaps } from "../lib/app-icon-coverage";
import { appSeed, findApp } from "../lib/apps";
import sources from "../lib/app-logo-sources.json";
import sharp from "sharp";

test("icon review distinguishes unknown app identifiers from known apps needing artwork", () => {
  const gaps = iconGaps(
    [
      { name: "Telegram", id: "org.telegram.desktop", seconds: 30 },
      { name: "New Editor", id: "example.editor.exe", seconds: 50 },
      { name: "Unreviewed Editor", id: "example.unreviewed", seconds: 70 },
    ],
    [
      ...appSeed,
      {
        id: "unreviewed-editor",
        name: "Unreviewed Editor",
        aliases: ["example.unreviewed"],
        icon: "/app-icons/unreviewed-editor.png",
        source: "https://example.com",
      },
    ],
  );
  assert.deepEqual(
    gaps.map(({ name, catalogId, reason }) => ({ name, catalogId, reason })),
    [
      { name: "New Editor", catalogId: null, reason: "Not in catalog" },
      { name: "Unreviewed Editor", catalogId: "unreviewed-editor", reason: "Needs artwork review" },
    ],
  );
});

test("catalog artwork is reviewed, decodable, visible, and matched by its identifiers", async () => {
  assert.equal(new Set(appSeed.map((app) => app.id)).size, appSeed.length);
  for (const app of appSeed) {
    assert.ok(
      app.id in sources.logos || app.id in sources.official || app.id in sources.bundled,
      app.id,
    );
    for (const alias of [app.id, app.name, ...app.aliases])
      assert.equal(findApp(appSeed, alias, alias)?.id, app.id, alias);
    const image = sharp(new URL(`../public${app.icon}`, import.meta.url).pathname);
    const metadata = await image.metadata();
    assert.equal(metadata.format, "png", app.id);
    assert.ok(metadata.width >= 64 && metadata.width <= 128, app.id);
    assert.ok(metadata.height >= 64 && metadata.height <= 128, app.id);
    const stats = await image.stats();
    if (metadata.hasAlpha) assert.ok(stats.channels[3].max > 0, `${app.id}: empty artwork`);
  }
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
