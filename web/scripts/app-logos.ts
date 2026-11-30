// Rebuild bundled, flat app marks from the pinned upstream SVGs. No runtime icon requests.
import sharp from "sharp";
import sources from "../lib/app-logo-sources.json";
for (const [id, file] of Object.entries(sources.logos)) {
  const response = await fetch(
    `https://raw.githubusercontent.com/gilbarbara/logos/${sources.revision}/logos/${file}`,
  );
  if (!response.ok) throw Error(`${file}: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  await sharp(data, { density: 192 })
    .resize(56, 56, { fit: "inside" })
    .extend({ top: 4, bottom: 4, left: 4, right: 4, background: "transparent" })
    .resize(64, 64, { fit: "contain", background: "transparent" })
    .png()
    .toFile(new URL(`../public/app-icons/${id}.png`, import.meta.url).pathname);
}
