import { app, BrowserWindow, dialog } from "electron";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";

const digest = "657b4d8f58e9c7b8a074d9b49a8ef29f79720410535a1c2e6b75de403f124ff5";
const dir = path.join(app.getPath("userData"), "plugins");
const file = path.join(dir, "raid.sherpa");
const enabled = path.join(dir, "raid.enabled");
const loading = path.join(dir, "raid.starting");
const limit = 48 * 1024 * 1024;
let active = false;
let pending = false;
let runtime;

function verify(filename) {
    const stat = fs.lstatSync(filename);
    if (!stat.isFile() || stat.size > limit) throw Error("Invalid plugin file");
    const payload = fs.readFileSync(filename);
    if (createHash("sha256").update(payload).digest("hex") !== digest) throw Error("Unsupported Raid package");
    return payload;
}
function state() {
    if (active) return "active";
    if (!fs.existsSync(file)) return "missing";
    try { verify(file); return "installed"; }
    catch { return "invalid"; }
}
function clearFlag(flag) {
    fs.rmSync(flag, { force: true });
}
function writeAtomic(target, bytes) {
    fs.mkdirSync(dir, {recursive:true});
    const tmp = fs.mkdtempSync(path.join(dir, "install-"));
    try {
        const staged = path.join(tmp, "package");
        fs.writeFileSync(staged, bytes, {flag:"wx"});
        fs.renameSync(staged, target);
    } finally { fs.rmSync(tmp, {recursive:true,force:true}); }
}

// Only the pinned archive can reach decompression. Never execute a file selected by the renderer.
function cleanInterruptedSessions() {
    // The single-instance lock is held. Only remove our own marked, direct children.
    if (!fs.existsSync(dir) || fs.lstatSync(dir).isSymbolicLink()) return;
    for (const item of fs.readdirSync(dir, {withFileTypes:true})) {
        if (!item.isDirectory() || !/^session-[a-zA-Z0-9]{6}$/.test(item.name)) continue;
        const folder = path.join(dir, item.name);
        try {
            const marker = path.join(folder, ".sherpa-session");
            if (fs.lstatSync(folder).isSymbolicLink() || !fs.lstatSync(marker).isFile()) continue;
            if (fs.readFileSync(marker, "utf8") !== item.name) continue;
            fs.rmSync(folder, {recursive:true, force:true, maxRetries:2});
        } catch (e) {
            if (e.code !== "ENOENT") console.warn("Plugin session cleanup failed");
        }
    }
}

export function prepareRaid() {
    try { cleanInterruptedSessions(); } catch { console.warn("Plugin directory unavailable"); }
    if (!fs.existsSync(enabled)) return;
    if (process.argv.includes("--safe-mode") || fs.existsSync(loading)) {
        clearFlag(enabled);
        clearFlag(loading);
        return;
    }
    try {
        const files = JSON.parse(gunzipSync(verify(file), {maxOutputLength: 96 * 1024 * 1024}));
        writeAtomic(loading, "1");
        runtime = fs.mkdtempSync(path.join(dir, "session-"));
        fs.writeFileSync(path.join(runtime, ".sherpa-session"), path.basename(runtime), {flag:"wx"});
        app.once("quit", () => {
            try { fs.rmSync(runtime, {recursive:true,force:true,maxRetries:2}); }
            catch { console.warn("Could not clean up the plugin session directory"); }
        });
        for (const [rel, content] of Object.entries(files)) {
            const out = path.resolve(runtime, rel);
            if (!out.startsWith(runtime + path.sep) || rel.includes(":")) throw Error("Invalid plugin path");
            fs.mkdirSync(path.dirname(out), {recursive:true});
            fs.writeFileSync(out, Buffer.from(content, "base64"), {flag:"wx"});
        }
        app.once("sherpa:ready", () => clearFlag(loading));
        active = true;
        return path.join(runtime, "electron", "main.mjs");
    } catch {
        clearFlag(enabled);
        clearFlag(loading);
        console.warn("Raid disabled. Starting the standard planner.");
    }
}
export function registerPlugins(handle, main) {
    handle("plugins:action", main, async (event, action, english) => {
        if (action === "status") {

            return state();
        }
        if (pending) throw Error("Busy");
        pending = true;
        const win = BrowserWindow.fromWebContents(event.sender);
        const t = (ru, en) => english === true ? en : ru;
        try {
            if (action === "install" && !active) {
                const selection = await dialog.showOpenDialog(win, {
                    title: t("Выберите пакет Raid", "Select Raid package"),
                    properties:["openFile"], filters:[{name:"RaidFox",extensions:["sherpa"]}]
                });
                if (!selection.canceled) {
                    const payload = verify(selection.filePaths[0]);
                    clearFlag(enabled);
                    writeAtomic(file, payload);
                }
                return state();
            }
            const enable = action === "enable" && state() === "installed";
            const remove = action === "remove" && !active;
            if (!enable && !remove && !(action === "disable" && active)) throw Error("Invalid plugin operation");
            const result = await dialog.showMessageBox(win, {
                title:"RaidFox | Raid", type:enable ? "warning" : "question",
                message:remove ? t("Удалить пакет Raid из профиля?", "Remove Raid from this profile?")
                    : enable ? t("Включить Raid и перезапустить RaidFox?", "Enable Raid and restart RaidFox?")
                    : t("Отключить Raid и перезапустить RaidFox?", "Disable Raid and restart RaidFox?"),
                detail:enable ? t("Модуль выполняется с правами приложения, может читать журналы, настройки и снимки игры, захватывать экран и показывать подсказки. Разрешение BSG не подтверждено. Возможна блокировка аккаунта. Если правила запрещают эти функции, отмените запуск. Авторам RatScanner не известны доказанные блокировки из-за их сканера. Это не гарантия для Raid.",
                    "Raid runs with the app’s privileges. It can read logs, settings and screenshots, capture the display and show overlays. BSG approval is unconfirmed. Account suspension is possible. Cancel if prohibited. RatScanner reports no proven bans caused by its scanner. This does not establish safety for Raid.")
                    + "\nhttps://github.com/RatScanner/RatScanner#can-i-get-banned-for-using-rat-scanner"
                    : t("Прогресс и настройки останутся в профиле.", "Progress and settings will remain in this profile."),
                buttons:[t("Отмена","Cancel"), remove ? t("Удалить","Remove") : t("Перезапустить","Restart")],
                cancelId:0, defaultId:0, noLink:true
            });
            if (result.response !== 1) return state();
            clearFlag(loading);
            if (remove) { clearFlag(enabled); clearFlag(file); return state(); }
            if (enable) writeAtomic(enabled, "1");
            else clearFlag(enabled);
            app.relaunch({args:process.argv.slice(1).filter(a => a !== "--safe-mode")});
            app.quit();
            return state();
        } finally { pending = false; }
    });
}
