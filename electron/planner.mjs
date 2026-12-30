// RaidFox: public planner, local progress, prices and application updates.
import { app, BrowserWindow, ipcMain, Menu, net, Notification, protocol, shell, Tray } from "electron";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { initUpdater } from "./updater.mjs";
import { CSP, hardenApp, openExternalSafe, originOf } from "./security.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
// dev-сервер — только при разработке: в собранном приложении переменная окружения не должна
// подменять интерфейс чужой страницей с доступом к мосту приложения
const DEV_URL = app.isPackaged ? undefined : process.env.SHERPA_DEV_URL; // npm run desktop:dev
const TEST = !app.isPackaged && !!process.env.SHERPA_TEST;
/** Откуда может быть интерфейс приложения. */
const TRUSTED_ORIGINS = [DEV_URL ? originOf(DEV_URL) : "app://app"];
const DIST = path.join(ROOT, "dist");
const PUBLIC = path.join(ROOT, "public");
// отдельный профиль (для автотестов и второй копии приложения)
if (process.env.SHERPA_USER_DIR) app.setPath("userData", process.env.SHERPA_USER_DIR);
const USER = app.getPath("userData");
const USER_DATA = path.join(USER, "content"); // свежие цены и кэш иконок
const SETTINGS_FILE = path.join(USER, "settings.json");

// Windows groups taskbar buttons with Start menu shortcuts by AppUserModelID.
// Keep developer and preview launches separate from the installed release.
const preview = app.isPackaged && JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).sherpaPreview;
const appId = !app.isPackaged ? "app.sherpa.tarkov.dev" : preview ? "app.sherpa.tarkov.preview" : "app.sherpa.tarkov";
app.setAppUserModelId(appId);

// окно цены почти всё время скрыто, а Chromium понижает приоритет скрытых окон и их потоков — тогда первое
// распознавание после паузы шло ~0,9 с вместо ~0,1 с (особенно пока игра занимает процессор)
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
// Windows 11 переводит фоновые процессы Chromium в «режим эффективности» (EcoQoS: медленные ядра, низкая частота)
app.commandLine.appendSwitch("disable-features", "UseEcoQoSForBackgroundProcess,IntensiveWakeUpThrottling,CalculateNativeWinOcclusion");

// одна копия приложения: повторный запуск просто показывает окно

app.on("second-instance", () => showMain());

const ICON = path.join(HERE, "assets", process.platform === "win32" ? "icon.ico" : "icon.png");
let quitting = false;
app.on("before-quit", () => (quitting = true));

// ---------------- настройки приложения ----------------

let previousSettings = {};
let settings = {
    main: { width: 1440, height: 900 },
    prefs: { closeToTray: true },
};
try {
    const saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
    previousSettings = saved;
    for (const k of ["main","prefs","lastSync","trayHintShown"]) if (Object.hasOwn(saved, k)) settings[k] = settings[k] && typeof settings[k] === "object" ? { ...settings[k], ...saved[k] } : saved[k];
} catch {
    /* первый запуск */
}
let saveTimer = null;
function saveSettings() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => fsp.mkdir(USER, { recursive: true }).then(() => fsp.writeFile(SETTINGS_FILE, JSON.stringify({ ...previousSettings, ...settings }, null, 2))).catch(() => {}), 400);
}

// ---------------- протокол app:// — интерфейс и данные ----------------

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ico": "image/x-icon",
    ".wasm": "application/wasm",
};

/** Безопасно: путь только внутри base. */
function inside(base, rel) {
    const p = path.resolve(base, rel);
    return p === base || p.startsWith(base + path.sep) ? p : null;
}

/**
 * Картинка предмета в клетках с tarkov.dev — для распознавания цены по иконке.
 * Сервер картинок не отдаёт CORS, и окно цены не смогло бы прочитать её пиксели, поэтому картинка
 * берётся здесь и один раз сохраняется на диск: дальше распознавание работает без сети.
 */
async function gridIcon(id) {
    const file = path.join(USER_DATA, "icons", `${id}.webp`);
    const headers = { "content-type": "image/webp", "cache-control": "max-age=604800", "x-content-type-options": "nosniff" };
    if (DEV_URL) headers["access-control-allow-origin"] = originOf(DEV_URL);
    try {
        return new Response(await fsp.readFile(file), { headers });
    } catch {
        /* ещё не скачана */
    }
    try {
        const r = await net.fetch(`https://assets.tarkov.dev/${id}-grid-image.webp`);
        if (!r.ok) return new Response("not found", { status: 404 });
        const buf = Buffer.from(await r.arrayBuffer());
        await fsp.mkdir(path.dirname(file), { recursive: true });
        await fsp.writeFile(file, buf);
        return new Response(buf, { headers });
    } catch {
        return new Response("offline", { status: 503 });
    }
}

function registerAppProtocol() {
    protocol.handle("app", async (req) => {
        const url = new URL(req.url);
        if (url.host !== "app") return new Response("not found", { status: 404 });
        let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
        const icon = /^icons\/([0-9a-f]{24})\.webp$/.exec(rel);
        if (icon) return gridIcon(icon[1]);
        // Цены из профиля имеют приоритет; встроенные карты всегда берём из сборки.
        const bases = rel.startsWith("data/") ? [USER_DATA, DIST, PUBLIC] : [DIST];
        for (const base of bases) {
            const file = inside(base, rel);
            if (!file) continue;
            try {
                const buf = await fsp.readFile(file);
                const ext = path.extname(file).toLowerCase();
                const headers = { "content-type": MIME[ext] ?? "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff" };
                if (ext === ".html") headers["content-security-policy"] = CSP;
                // данные читают и страницы dev-сервера (другой источник) — CORS только для них
                if (DEV_URL) headers["access-control-allow-origin"] = originOf(DEV_URL);
                return new Response(buf, { headers });
            } catch {
                /* следующий вариант */
            }
        }
        return new Response("not found", { status: 404 });
    });
}
const exists = (p) => !!p && fs.existsSync(p);
let mainWin = null;

const preload = path.join(HERE, "preload.cjs");
const pageUrl = (page) => (DEV_URL ? `${DEV_URL}/${page}` : `app://app/${page}`);

function createMain() {
    const b = settings.main;
    mainWin = new BrowserWindow({
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        minWidth: 1100,
        minHeight: 680,
        frame: false,
        backgroundColor: "#090a09",
        show: false,
        title: "RaidFox",
        icon: ICON,
        webPreferences: { preload, contextIsolation: true, sandbox: true },
    });
    if (process.platform === "win32") {
        mainWin.setAppDetails({
            appId,
            appIconPath: app.isPackaged ? process.execPath : ICON,
            relaunchCommand: app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`,
            relaunchDisplayName: "RaidFox",
        });
    }
    if (b.maximized) mainWin.maximize();
    mainWin.once("ready-to-show", () => { app.emit("sherpa:ready"); mainWin.show(); });
    mainWin.loadURL(pageUrl("index.html"));
    const remember = () => {
        if (!mainWin) return;
        settings.main = { ...mainWin.getNormalBounds(), maximized: mainWin.isMaximized() };
        saveSettings();
        mainWin.webContents.send("win:state", { maximized: mainWin.isMaximized() });
    };
    mainWin.on("resize", remember);
    mainWin.on("move", remember);
    mainWin.on("maximize", remember);
    mainWin.on("unmaximize", remember);
    mainWin.on("close", (e) => {
        if (quitting || !settings.prefs.closeToTray) return;
        // приложение остаётся в трее: работает до полного выхода
        e.preventDefault();
        mainWin.hide();
        if (!settings.trayHintShown && Notification.isSupported()) {
            settings.trayHintShown = true;
            saveSettings();
            new Notification({ title: localize("RaidFox работает в фоне", "RaidFox is running in the background"), body: localize("Значок — в скрытых значках у часов. Выход — правой кнопкой по значку.", "Right-click the RaidFox icon in the system tray to quit."), icon: ICON }).show();
        }
    });
    mainWin.on("closed", () => {
        mainWin = null;
        app.quit();
    });
}
function showMain() {
    if (!mainWin) return createMain();
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
}

// ---------------- трей ----------------

let tray = null;
let updater = null;

const localize = (ru, en) => settings.prefs.language === "en" ? en : ru;
function trayMenu() {
    const up = updater?.get();
    const upLabel =
        up?.status === "ready" ? localize(`Установить обновление ${up.version}`, `Install update ${up.version}`) : up?.status === "available" ? localize(`Скачать обновление ${up.version}`, `Download update ${up.version}`) : localize("Проверить обновления", "Check for updates");
    return Menu.buildFromTemplate([
        { label: localize("Открыть RaidFox", "Open RaidFox"), click: showMain },
        { type: "separator" },
        {
            label: upLabel,
            enabled: !!app.isPackaged && up?.status !== "checking" && up?.status !== "downloading",
            click: async () => {
                showMain();
                if (up?.status === "ready") updater?.install();
                else await updater?.check();
            },
        },
        { type: "separator" },
        {
            label: localize("Выход", "Quit"),
            click: () => {
                quitting = true;
                app.quit();
            },
        },
    ]);
}

function createTray() {
    tray = new Tray(ICON);
    tray.setToolTip(`RaidFox ${app.getVersion()}`);
    tray.on("click", showMain);
    tray.on("double-click", showMain);
    // меню собирается при каждом открытии — галочки и подписи всегда актуальны
    tray.on("right-click", () => tray.popUpContextMenu(trayMenu()));
}

function broadcast(channel, data) {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, data);
}

// ---------------- IPC ----------------

/**
 * Запрос принимается, только если он пришёл из верхнего фрейма окна RaidFox с интерфейсом приложения
 * и это окно имеет право на этот канал: главное окно, виджет или карточка цены.
 */
function senderOk(e, roles) {
    const frame = e.senderFrame;
    if (!frame || frame !== e.sender.mainFrame) return false;
    if (!TRUSTED_ORIGINS.includes(originOf(frame.url))) return false;
    const w = BrowserWindow.fromWebContents(e.sender);
    const role = w && w === mainWin ? "main" : null;
    return !!role && roles.includes(role);
}
const MAIN = ["main"];
const UI = ["main"];
function handle(channel, roles, fn) {
    ipcMain.handle(channel, (e, ...args) => {
        if (!senderOk(e, roles)) throw new Error("Запрос отклонён");
        return fn(e, ...args);
    });
}
function on(channel, roles, fn) {
    ipcMain.on(channel, (e, ...args) => {
        if (senderOk(e, roles)) fn(e, ...args);
    });
}
const bool = (v) => v === true;

function registerIpc() {
    // окно
    handle("win:minimize", UI, (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
    handle("win:toggleMaximize", UI, (e) => {
        const w = BrowserWindow.fromWebContents(e.sender);
        if (!w) return;
        if (w.isMaximized()) w.unmaximize();
        else w.maximize();
    });
    handle("win:close", UI, (e) => BrowserWindow.fromWebContents(e.sender)?.close());
    handle("win:isMaximized", UI, (e) => !!BrowserWindow.fromWebContents(e.sender)?.isMaximized());
    handle("app:info", UI, () => ({ version: app.getVersion(), userData: USER, content: USER_DATA, dev: !!DEV_URL }));
    // прогресс игроков: копия в файле (основное хранилище интерфейса — localStorage в этой же папке)
    const PROGRESS = path.join(USER, "progress.json");
    const BACKUPS = path.join(USER, "backups");
    handle("store:load", MAIN, async () => {
        for (const p of [PROGRESS, PROGRESS + ".tmp"]) {
            try {
                return await fsp.readFile(p, "utf8");
            } catch {
                /* следующий вариант */
            }
        }
        return null;
    });
    handle("store:save", MAIN, async (_e, json) => {
        if (typeof json !== "string" || json.length > 20_000_000) return;
        await fsp.mkdir(BACKUPS, { recursive: true });
        // запись через временный файл: прогресс не побьётся, если компьютер выключится посреди записи
        await fsp.writeFile(PROGRESS + ".tmp", json);
        await fsp.rename(PROGRESS + ".tmp", PROGRESS);
        // копия на каждый день, хранятся 7 последних
        const day = new Date().toISOString().slice(0, 10);
        await fsp.writeFile(path.join(BACKUPS, `progress-${day}.json`), json);
        const old = (await fsp.readdir(BACKUPS)).filter((n) => n.startsWith("progress-")).sort().slice(0, -7);
        for (const n of old) await fsp.rm(path.join(BACKUPS, n), { force: true });
    });
    handle("app:prefs", MAIN, () => settings.prefs);
    handle("app:setPrefs", MAIN, (_e, patch) => {
        if (patch?.language === "ru" || patch?.language === "en") settings.prefs.language = patch.language;
        if (typeof patch?.closeToTray === "boolean") settings.prefs = { ...settings.prefs, closeToTray: patch.closeToTray };
        saveSettings();
        return settings.prefs;
    });
    handle("shell:open", UI, (_e, url) => openExternalSafe(String(url)));
    handle("shell:showFolder", MAIN, (_e, dir) => dir === USER || dir === USER_DATA ? shell.openPath(dir) : null); // папка приложения — не файл (openPath запустил бы программу)
    let syncing = null;
    handle("data:sync", MAIN, async (e, modes) => {
        // одно обновление цен за раз; режимы — только известные
        if (syncing) return syncing;
        modes = Array.isArray(modes) ? modes.filter((m) => m === "regular" || m === "pve") : undefined;
        syncing = runSync(e, modes).finally(() => (syncing = null));
        return syncing;
    });
    async function runSync(e, modes) {
        const send = (m) => e.sender.send("data:progress", m);
        const { syncData } = await import(pathToFileURL(path.join(ROOT, "scripts", "sync-data.mjs")).href);
        await syncData({
            outData: path.join(USER_DATA, "data"),
            modes,
            fetch: (url, init) => net.fetch(url, init), // сеть Chromium — как в браузере
            log: send,
        });
        settings.lastSync = Date.now();
        saveSettings();
        return settings.lastSync;
    }
    handle("data:info", MAIN, () => ({ lastSync: settings.lastSync ?? null, hasUserData: exists(path.join(USER_DATA, "data", "regular-market.json")) }));
}
app.whenReady().then(async () => {
    hardenApp({ trustedOrigins: TRUSTED_ORIGINS });
    registerAppProtocol();
    registerIpc();
    app.emit("sherpa:plugins", handle, MAIN);
    createMain();
    createTray();
    updater = initUpdater({
        handle,
        broadcast,
        beforeInstall: () => {
            quitting = true;
        },
    });
});

app.on("window-all-closed", () => {
    if (quitting) app.quit();
});
