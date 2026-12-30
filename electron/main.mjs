import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { pathToFileURL } from "node:url";
import { initUpdater } from "./updater.mjs";


if (process.env.SHERPA_USER_DIR) app.setPath("userData", process.env.SHERPA_USER_DIR);
// Continue using an existing profile, including its Chromium local storage.
else {
    const legacy = path.join(app.getPath("appData"), "Sherpa");
    if (fs.existsSync(legacy)) app.setPath("userData", legacy);
}
if (!app.requestSingleInstanceLock()) {
    app.quit();
    process.exit(0);
}
const { prepareRaid, registerPlugins } = await import("./plugins.mjs");
app.once("sherpa:plugins", registerPlugins);
const entry = prepareRaid();
if (entry) {
    app.sherpaUpdater = initUpdater;
    await import(pathToFileURL(entry).href);
} else {
    await import("./planner.mjs");
}
