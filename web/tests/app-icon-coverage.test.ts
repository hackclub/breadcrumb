import { test } from "node:test";
import assert from "node:assert/strict";
import { iconGaps } from "../lib/app-icon-coverage";
import { appSeed } from "../lib/apps";

test("icon review distinguishes unknown app identifiers from known apps needing artwork", () => {
  const gaps = iconGaps(
    [
      { name: "Telegram", id: "org.telegram.desktop", seconds: 30 },
      { name: "New Editor", id: "example.editor.exe", seconds: 50 },
      { name: "Helium", id: "net.imput.helium", seconds: 70 },
    ],
    appSeed,
  );
  assert.deepEqual(
    gaps.map(({ name, catalogId, reason }) => ({ name, catalogId, reason })),
    [
      { name: "New Editor", catalogId: null, reason: "Not in catalog" },
      { name: "Helium", catalogId: "helium", reason: "Needs flat artwork" },
    ],
  );
});
