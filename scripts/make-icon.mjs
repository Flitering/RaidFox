// Рисует иконку приложения из SVG и собирает .ico (16…256) и .png.
// Запуск: npx electron scripts/make-icon.mjs
import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "electron", "assets");

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect x="4" y="4" width="248" height="248" rx="58" fill="#10232a" stroke="#395059" stroke-width="5"/>
  <path fill="#ff842d" d="M26 34 94 73Q128 65 162 73L230 34 214 118 236 154 128 226 20 154 42 118Z"/>
  <path fill="#ffad42" d="M26 34 94 73 42 118ZM230 34 162 73 214 118Z"/>
  <path fill="#4d2521" d="M48 63 79 82 55 101ZM208 63 177 82 201 101Z"/>
  <path fill="#fff0ce" d="M20 154Q81 126 128 204Q175 126 236 154L128 226Z"/>
  <path fill="#10232a" d="M60 117 109 137Q81 151 60 117ZM196 117 147 137Q175 151 196 117ZM107 189Q128 183 149 189L128 212Z"/>
</svg>`;
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

app.whenReady().then(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    // SVG рисуется в canvas нужного размера прямо в странице
    const w = new BrowserWindow({ width: 300, height: 300, show: false });
    await w.loadURL("about:blank");
    const urls = await w.webContents.executeJavaScript(`(async () => {
        const img = new Image();
        img.src = "data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}";
        await img.decode();
        return ${JSON.stringify(SIZES)}.map((s) => {
            const c = document.createElement("canvas");
            c.width = c.height = s;
            const g = c.getContext("2d");
            g.imageSmoothingQuality = "high";
            g.drawImage(img, 0, 0, s, s);
            return c.toDataURL("image/png");
        });
    })()`);
    w.destroy();
    const pngs = urls.map((u) => Buffer.from(u.split(",")[1], "base64"));
    // ICO с PNG внутри (Windows Vista+)
    const header = Buffer.alloc(6 + 16 * pngs.length);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(pngs.length, 4);
    let offset = header.length;
    pngs.forEach((p, i) => {
        const s = SIZES[i];
        const e = 6 + 16 * i;
        header.writeUInt8(s >= 256 ? 0 : s, e);
        header.writeUInt8(s >= 256 ? 0 : s, e + 1);
        header.writeUInt8(0, e + 2);
        header.writeUInt8(0, e + 3);
        header.writeUInt16LE(1, e + 4);
        header.writeUInt16LE(32, e + 6);
        header.writeUInt32LE(p.length, e + 8);
        header.writeUInt32LE(offset, e + 12);
        offset += p.length;
    });
    fs.writeFileSync(path.join(OUT, "icon.ico"), Buffer.concat([header, ...pngs]));
    fs.writeFileSync(path.join(OUT, "icon.png"), pngs[SIZES.indexOf(256)]);
    fs.writeFileSync(path.join(OUT, "icon.svg"), SVG);
    console.log("icons →", OUT);
    app.quit();
});
