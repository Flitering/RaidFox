import test from "node:test";
import assert from "node:assert/strict";
import { applyActiveList } from "../src/lib/progressSync.ts";

const req = (task, extra = {}) => ({task, status: ["complete"], ...extra});
const task = (id, ...requires) => ({id, requires});
const bundle = {tasks: [
    task("a"), task("b", req("a")), task("next", req("b")),
    task("fork", req("a", {orGroup: 0}), req("b", {orGroup: 0})),
    task("mixed", req("b", {status:["complete","failed"]}), req("a", {aliases:["x"]})),
    task("cycle", req("cycle"))
]};
test("One import recovers mandatory predecessors and preserves progress", () => {
    const player = {tasks: {a:"done"}};
    const r = applyActiveList(bundle, player, ["next","next","a","unknown"]);
    assert.deepEqual(r.player.tasks, {a:"done",b:"done",next:"active"});
    assert.equal(r.inferred, 1);
    assert.equal(r.added, 1);
    assert.deepEqual(player.tasks, {a:"done"});
    assert.equal(applyActiveList(bundle, r.player, ["next"]).inferred, 0);
});
test("Alternatives, cycles and old records do not create false completions", () => {
    const r = applyActiveList(bundle, {tasks:{next:"active"}}, ["fork","mixed","cycle"]);
    assert.equal(r.inferred, 0);
    assert.equal(r.player.tasks.cycle, "active");
    assert.equal(applyActiveList(bundle, {tasks:{b:"active"}}, ["next"]).player.tasks.b, "active");
});
