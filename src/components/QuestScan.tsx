import { ui, isEnglish } from "../lib/i18n";
import { useState } from "react";
import { useSticky } from "../lib/sticky";
import type { Bundle, Player } from "../types";
import { matchTasks, recognize, type TaskMatch } from "../lib/ocr";
import { applyActiveList } from "../lib/progressSync";

interface Props {
    bundle: Bundle;
    players: Player[];
    activePlayer: string;
    onApply: (playerId: string, taskIds: string[]) => string;
}

/** Распознавание списка заданий со скриншота: найденные — активные, их предшественники — выполнены. */
export default function QuestScan({ bundle, players, activePlayer, onApply }: Props) {
    const [open, setOpen] = useSticky("scan.open", false);
    const [busy, setBusy] = useState<string>();
    const [matches, setMatches] = useState<TaskMatch[]>();
    const [checked, setChecked] = useState<Set<string>>(new Set());
    const [player, setPlayer] = useState(activePlayer);
    const [note, setNote] = useState<string>();
    const [raw, setRaw] = useState("");

    const run = async (files: File[]) => {
        if (busy || !files.length) return;
        setNote(undefined);
        try {
            setBusy(ui("получаю изображение…"));
            const img = files[0];
            if (!img) {
                setBusy(undefined);
                setNote(ui("Изображение не найдено."));
                return;
            }
            const pages: string[] = [];
            for (const [index, file] of files.entries()) {
                pages.push(await recognize(file, p => setBusy((index + 1) + "/" + files.length + " " + p)));
            }
            const text = pages.join("\n");
            setRaw(text);
            const m = matchTasks(bundle, text);
            // длинный список не влезает в один экран — найденное на следующих скриншотах добавляется к прежнему
            const prev = matches ?? [];
            const fresh = m.filter((x) => !prev.some((p) => p.taskId === x.taskId));
            setMatches([...prev, ...fresh]);
            setChecked((c) => new Set([...c, ...fresh.filter(x => x.score >= 0.94 && !m.some(y => y.taskId !== x.taskId && y.line === x.line)).map(x => x.taskId)]));
            if (!m.length) setNote(ui("Названия заданий не найдены. Сделай скриншот вкладки «Задачи» крупнее, без перекрытий."));
            else if (prev.length) setNote(ui`Добавлено с этого снимка: ${fresh.length}. Список длиннее экрана — прокрути его в игре и распознай ещё раз.`);
        } catch (e) {
            if ((e as Error).name !== "NotAllowedError") setNote(ui("Ошибка: ") + (e as Error).message);
        } finally {
            setBusy(undefined);
        }
    };

    const preview = (() => {
        if (!matches?.length) return 0;
        const p = players.find((x) => x.id === player);
        if (!p) return 0;
        return applyActiveList(bundle, p, [...checked]).inferred;
    })();

    if (!open) {
        return (
            <button className="wide" onClick={() => setOpen(true)}>
                {ui("📷 Распознать задания со скриншота")}
            </button>
        );
    }
    return (
        <section className="scan">
            <div className="panel-title">
                <span>{ui("Распознать задания")}</span>
                <button className="link" onClick={() => setOpen(false)}>
                    {ui("свернуть")}
                </button>
            </div>
            <p className="hint">
                {isEnglish() ? "Select screenshots of active quests only. OCR runs locally. Check uncertain matches. Existing progress is preserved. Game rules may restrict screenshot analysis." : "Выберите один или несколько снимков только активных заданий. Распознавание выполняется локально. Проверьте спорные совпадения. Существующий прогресс сохранится. Правила игры могут ограничивать анализ снимков."}
            </p>
            <div className="row">
                <label className="button">
                    {ui("📂 Файл")}
                    <input type="file" accept="image/*" multiple hidden disabled={!!busy} onChange={e => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = "";
                        void run(files);
                    }} />
                </label>
            </div>
            <div
                className="drop"
                tabIndex={0}
                onPaste={(e) => {
                    const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
                    if (f) run([f]);
                }}
            >
                {ui("или вставь картинку сюда (Ctrl+V)")}
            </div>
            {busy && <div className="hint">⏳ {busy}</div>}
            {note && <div className="hint warn">{note}</div>}
            {matches && matches.length > 0 && (
                <>
                    <details className="hint">
                        <summary>{isEnglish() ? "Quest chains and prerequisites" : "Цепочки заданий и условия открытия"}</summary>
                        {[...checked].map(id => <QuestChain key={id} id={id} bundle={bundle} path={[]} />)}
                    </details>
                    <div className="scan-list">
                        {matches.map((m) => (
                            <label key={m.taskId} className="check">
                                <input
                                    type="checkbox"
                                    checked={checked.has(m.taskId)}
                                    onChange={() => {
                                        const s = new Set(checked);
                                        if (s.has(m.taskId)) s.delete(m.taskId);
                                        else s.add(m.taskId);
                                        setChecked(s);
                                    }}
                                />
                                {m.name} <small className="muted">{Math.round(m.score * 100)}%</small>
                            </label>
                        ))}
                    </div>
                    <div className="row">
                        <button
                            className="link"
                            onClick={() => {
                                setMatches(undefined);
                                setChecked(new Set());
                            }}
                        >
                            {ui("очистить")}
                        </button>
                        <select value={player} onChange={(e) => setPlayer(e.target.value)}>
                            {players.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                        <button
                            className="primary"
                            disabled={!checked.size || !!busy}
                            onClick={() => {
                                setNote(onApply(player, [...checked]));
                                setMatches(undefined);
                                setChecked(new Set());
                            }}
                        >
                            {ui("Отметить:")} {checked.size} {ui("активных, +")}{preview} {ui("выполненных")}
                        </button>
                    </div>
                </>
            )}
            {raw && (
                <details className="hint">
                    <summary>{ui("распознанный текст")}</summary>
                    <pre className="raw">{raw}</pre>
                </details>
            )}
        </section>
    );
}

function QuestChain({ id, bundle, path }: { id: string; bundle: Bundle; path: string[] }) {
    const [expanded, setExpanded] = useState(false);
    const task = bundle.tasks.find(t => t.id === id);
    if (!task || path.includes(id)) return null;
    if (!task.requires.length) return <div>{task.name}</div>;
    return <details style={{ marginLeft: 12 }} onToggle={e => setExpanded(e.currentTarget.open)}>
        <summary>{task.name}</summary>
        {expanded && task.requires.map((r, i) => <div key={i}>
            {r.orGroup != null || r.aliases?.length || r.status.length !== 1 || r.status[0] !== "complete"
                ? <span>{isEnglish() ? "Check condition: " : "Проверить условие: "}{bundle.tasks.find(t => t.id === r.task)?.name ?? r.task}</span>
                : <QuestChain id={r.task} bundle={bundle} path={[...path, id]} />}
        </div>)}
    </details>;
}
