import type { Bundle, Player } from "../types";
/**
 * Квесты, без выполнения которых не открылись бы активные/выполненные, — тоже выполнены.
 * Возвращает новое множество статусов и сколько квестов добавлено.
 */
export function inferCompleted(bundle: Bundle, tasks: Player["tasks"]): { tasks: Player["tasks"]; added: number } {
    const byId = new Map(bundle.tasks.map((t) => [t.id, t]));
    const out = { ...tasks };
    let added = 0;
    const stack = Object.keys(out).filter((id) => out[id]);
    const seen = new Set<string>();
    while (stack.length) {
        const id = stack.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const r of byId.get(id)?.requires ?? []) {
            if (!r.status.length || !byId.has(r.task) || r.orGroup != null || r.aliases?.length || !r.status.every((status) => status === "complete")) continue;
            if (out[r.task] === "active") continue;
            if (out[r.task] !== "done") {
                out[r.task] = "done";
                added++;
            }
            stack.push(r.task);
        }
    }
    return { tasks: out, added };
}
/** Распознанные активные квесты → статусы игрока (+ вывод выполненных). */
export function applyActiveList(bundle: Bundle, player: Player, activeIds: string[]): { player: Player; added: number; inferred: number } {
    const tasks = { ...player.tasks };
    let added = 0;
    for (const id of activeIds) {
        if (!tasks[id] && bundle.tasks.some(t => t.id === id)) {
            tasks[id] = "active";
            added++;
        }
    }
    // A screenshot only supplies evidence about the selected quests.
    const selected = Object.fromEntries(activeIds.filter(id => tasks[id] === "active").map(id => [id, "active" as const]));
    const inf = inferCompleted(bundle, selected);
    let inferred = 0;
    for (const [id, status] of Object.entries(inf.tasks)) {
        if (status === "done" && !tasks[id]) {
            tasks[id] = status;
            inferred++;
        }
    }
    return { player: { ...player, tasks }, added, inferred };
}
