// Run after npm run build. Optionally pass a locally approved package for the full cycle.
import { _electron } from "playwright-core";
import { raidPayload } from "../electron/plugin-package.mjs";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const profile = await mkdtemp(join(tmpdir(), "sherpa-plugin-test-"));
const bad = join(profile,"bad.sherpa");
const pack = process.argv[2] && resolve(process.argv[2]);
const dir = join(profile,"plugins");
await writeFile(bad,"invalid");
await mkdir(join(profile,"empty"));
await writeFile(join(profile,"settings.json"), JSON.stringify({
    paths:{logs:join(profile,"empty"), screenshots:join(profile,"empty")}, price:{enabled:false}
}));
let app, page;
async function launch(expected, extra = []) {
    app = await _electron.launch({ args:[".",...extra], timeout:18000,
        env:{...process.env, SHERPA_USER_DIR:profile, SHERPA_TEST:"1"} });
    page = await app.firstWindow({timeout:12000});
    page.setDefaultTimeout(8000);
    await page.waitForSelector("#root > *");
    assert.equal(await page.evaluate(() => window.sherpa.plugins.action("status")), expected);
    assert.equal(await page.evaluate(() => !!window.sherpa.paths), expected === "active");
    await page.locator("button.tab-icon").first().click({force:true});
    await page.locator(".plugin-panel").waitFor();
    console.log("Verified",expected);
}
async function dialogs(file, response) {
    await app.evaluate(({ dialog, app }, {file,response}) => {
        dialog.showOpenDialog = async () => ({ canceled:false, filePaths:[file] });
        dialog.showMessageBox = async () => ({ response });
        app.relaunch = () => { globalThis.restartRequested = true; };
        app.quit = () => {};
    }, {file,response});
}
async function close() {
    if (app) await app.evaluate(({app}) => app.exit(0)).catch(()=>{});
    if (app) await app.close().catch(()=>{});
    app = undefined;
}
const action = name => page.evaluate(n => window.sherpa.plugins.action(n),name);
try {
    await mkdir(join(dir,"session-ABC123"), {recursive:true});
    await mkdir(join(dir,"session-XYZ987"));
    await writeFile(join(dir,"session-XYZ987",".sherpa-session"), "session-XYZ987");
    await writeFile(join(dir,"session-ABC123","keep"), "keep");
    for (const input of ["RaidFox/Raid/v2", "RaidFox/Raid/v1"]) {
        const fake = Buffer.concat([Buffer.from(input + "\n"), Buffer.alloc(128)]);
        assert.throws(() => raidPayload(fake), /Unsupported Raid API|Invalid Raid signature/);
    }
    await launch("missing");
    assert.equal(await readFile(join(dir,"session-ABC123","keep"),"utf8"),"keep");
    await assert.rejects(readFile(join(dir,"session-XYZ987",".sherpa-session")), {code:"ENOENT"});
    await dialogs(bad,1);
    await assert.rejects(action("install"));
    assert.equal(await action("status"),"missing");
    if (pack) {
        await dialogs(pack,0);
        await page.locator(".plugin-panel button").first().click();
        await page.locator(".plugin-panel .primary").waitFor();
        await dialogs(bad,1);
        await assert.rejects(action("install"));
        assert.equal(await action("status"),"installed");
        await dialogs(pack,1);
        assert.equal(await action("install"),"installed");
        assert.equal(await action("enable"),"installed");
        await dialogs(pack,1);
        await action("enable");
        assert.ok(await app.evaluate(() => globalThis.restartRequested));
        await close();
        await launch("active");
        await dialogs(pack,1);
        await action("disable");
        assert.ok(await app.evaluate(() => globalThis.restartRequested));
        await close();
        await launch("installed");
        await dialogs(pack,1);
        await action("enable");
        await close();
        await launch("installed",["--safe-mode"]);
        await dialogs(pack,1);
        await action("enable");
        await close();
        await writeFile(join(dir,"raid.raidfox"), "tampered");
        await launch("invalid");
        await dialogs(pack,1);
        assert.equal(await action("remove"),"missing");
        await assert.rejects(readFile(join(dir,"raid.raidfox")), {code:"ENOENT"});
    }
} finally { await close(); }
