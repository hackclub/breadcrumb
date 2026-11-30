// Rebuild bundled app marks from pinned upstream artwork. No runtime icon requests.
import sharp from "sharp";
import sources from "../lib/app-logo-sources.json";
const artwork: { id: string; url: string; svgGroup?: string }[] = [
  ...Object.entries(sources.logos).map(([id, file]) => ({
    id,
    url: `https://raw.githubusercontent.com/gilbarbara/logos/${sources.revision}/logos/${file}`,
  })),
  ...Object.entries(sources.official).map(([id, source]) => ({ id, ...source })),
];
for (const { id, url, svgGroup } of artwork) {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${id}: HTTP ${response.status}`);
  let data = Buffer.from(await response.arrayBuffer());
  // librsvg has no viewport media-query support. Select the upstream full-size variant.
  if (svgGroup)
    data = Buffer.from(
      data
        .toString()
        .replace(
          /<style>[\s\S]*?<\/style>/,
          `<style>.conditional{display:none}#${svgGroup}{display:block}</style>`,
        ),
    );
  await sharp(data, { density: 192 })
    .resize(56, 56, { fit: "inside" })
    .extend({ top: 4, bottom: 4, left: 4, right: 4, background: "transparent" })
    .resize(64, 64, { fit: "contain", background: "transparent" })
    .png()
    .toFile(new URL(`../public/app-icons/${id}.png`, import.meta.url).pathname);
}
