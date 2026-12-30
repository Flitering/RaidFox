import PluginPanel from "./PluginPanel";
import { LanguagePicker } from "./LanguagePicker";
import { ui } from "../lib/i18n";
import { useEffect, useState } from "react";
import { desktop } from "../lib/desktop";
import type { Player } from "../types";
import type { SimCfg, SimMode } from "../lib/sim";
import { SIM_MODES } from "../lib/sim";
import { AppPanel } from "./DesktopPanels";

interface Props {
    onDataUpdated: () => void;
    players: Player[];
    activePlayer: string;
    /** Сбросить статусы квестов и отметки целей игрока (или всех — null). */
    onResetProgress: (playerId: string | null) => void;
    /** Симулятор движения (отладка): прогон игрока, чтобы смотреть перестроение маршрута. */
    sim: {
        cfg: SimCfg;
        setCfg: (c: SimCfg) => void;
        /** прогон идёт прямо сейчас */
        on: boolean;
        /** есть незавершённый прогон (его можно продолжить шагами) */
        has: boolean;
        text?: string;
        onStart: () => void;
        onPause: () => void;
        onResume: () => void;
        onStep: () => void;
        onStop: () => void;
    };
}

export default function SettingsTab(p: Props) {
    return (
        <div className="tab">
            <LanguagePicker />
            {desktop && <PluginPanel />}
                    <div className="panel-title">
                        <span>{ui("Симулятор движения (отладка)")}</span>
                    </div>
                    <div className="row">
                        <label className="field">
                            {ui("Как идём")}
                            <select value={p.sim.cfg.mode} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, mode: e.target.value as SimMode })}>
                                {SIM_MODES.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {ui(m.name)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="field">
                            {ui("Скорость, м/с")}
                            <input type="number" min={0.5} max={30} step={0.5} value={p.sim.cfg.speed} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, speed: Math.max(0.5, Number(e.target.value) || 0.5) })} />
                        </label>
                        <label className="field">
                            {ui("Шаг каждый, с")}
                            <input type="number" min={0.2} max={10} step={0.2} value={p.sim.cfg.every} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, every: Math.max(0.2, Number(e.target.value) || 0.2) })} />
                        </label>
                        <label className="field">
                            {ui("Радиус кругов и блуждания, м (с нового прогона)")}
                            <input type="number" min={10} max={600} step={10} value={p.sim.cfg.radius} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, radius: Math.max(10, Number(e.target.value) || 10) })} />
                        </label>
                    </div>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.autoStart} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, autoStart: e.target.checked })} /> {ui("автостарт: после «Пуск» игрок сразу идёт; без галочки прогон сразу встаёт на паузу")}
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.loop} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, loop: e.target.checked })} /> {ui("повторять маршрут по кругу")}
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.eat} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, eat: e.target.checked })} /> {ui("отмечать цели взятыми при подходе (только в сессии, прогресс не сохраняется)")}
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.inRaid} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, inRaid: e.target.checked })} /> {ui("считать, что мы в рейде (стрелка HUD и перестроение остатка маршрута)")}
                    </label>
                    <div className="row">
                        {p.sim.cfg.mode === "manual" ? (
                            <button onClick={p.sim.onStart}>{p.sim.has ? ui("Вернуть в начало") : ui("Пуск")}</button>
                        ) : p.sim.on ? (
                            <button onClick={p.sim.onPause}>{ui("Пауза")}</button>
                        ) : p.sim.has ? (
                            <button onClick={p.sim.onResume}>{ui("Продолжить")}</button>
                        ) : (
                            <button onClick={p.sim.onStart}>{ui("Пуск")}</button>
                        )}
                        {p.sim.cfg.mode !== "manual" && !p.sim.on && p.sim.has && (
                            <button onClick={p.sim.onStart}>{ui("Заново")}</button>
                        )}
                        {p.sim.cfg.mode !== "manual" && (
                            <button onClick={p.sim.onStep} disabled={!p.sim.has || p.sim.on}>
                                {ui("▸ Шаг")}
                            </button>
                        )}
                        <button onClick={p.sim.onStop} disabled={!p.sim.has}>
                            {ui("Стоп")}
                        </button>
                    </div>
                    {p.sim.cfg.mode === "manual" && (
                        <p className="hint">
                            {ui("В ручном режиме игрок ходит только от вас: клик по свободному месту карты или перетаскивание синего маркера игрока. Перестроение маршрута при этом работает по обычным правилам — свои пороги «ушёл далеко» и пауза между перестроениями.")}
                        </p>
                    )}
                    {p.sim.text && <div className="fix">{p.sim.text}</div>}
            <ResetPanel players={p.players} activePlayer={p.activePlayer} onReset={p.onResetProgress} />


            {desktop && <DataPanel onUpdated={p.onDataUpdated} />}

            {desktop && <AppPanel />}
        </div>
    );
}

/** Сброс статусов квестов — чтобы заново загрузить их из логов или распознать со скриншота. */
function ResetPanel({ players, activePlayer, onReset }: { players: Player[]; activePlayer: string; onReset: (id: string | null) => void }) {
    const [who, setWho] = useState<string>(activePlayer);
    const [note, setNote] = useState<string>();
    const target = who === "all" ? null : players.find((x) => x.id === who) ?? null;
    const count = (target ? [target] : players).reduce((n, x) => n + Object.keys(x.tasks).length, 0);
    return (
        <>
            <div className="panel-title">
                <span>{ui("Прогресс квестов")}</span>
            </div>
            <p className="hint">
                {ui("Сброс удалит отметки заданий и целей выбранного игрока. Сначала экспортируйте прогресс.")}
            </p>
            <div className="row">
                <select value={who} onChange={(e) => setWho(e.target.value)}>
                    {players.map((x) => (
                        <option key={x.id} value={x.id}>
                            {x.name}
                        </option>
                    ))}
                    {players.length > 1 && <option value="all">{ui("все игроки")}</option>}
                </select>
                <button
                    className="danger"
                    disabled={!count}
                    onClick={() => {
                        const name = target ? ui`игрока «${target.name}»` : ui("всех игроков");
                        if (!window.confirm(ui`Сбросить статусы квестов ${name}? Отметок: ${count}. Отменить сброс нельзя.`)) return;
                        onReset(target ? target.id : null);
                        setNote(ui`Сброшено отметок: ${count}.`);
                    }}
                >
                    {ui("Сбросить статусы квестов")}
                </button>
            </div>
            {note && <div className="sync-note">{note}</div>}
        </>
    );
}

/** Обновление цен tarkov.dev прямо из приложения. */
function DataPanel({ onUpdated }: { onUpdated: () => void }) {
    const [info, setInfo] = useState<{ lastSync: number | null; hasUserData: boolean }>();
    const [busy, setBusy] = useState(false);
    const [log, setLog] = useState<string[]>([]);
    useEffect(() => {
        desktop!.data.info().then(setInfo);
        return desktop!.data.onProgress((m) => setLog((l) => [...l.slice(-6), m]));
    }, []);
    return (
        <>
            <div className="panel-title">
                <span>{ui("Цены tarkov.dev")}</span>
                <small>{info?.lastSync ? ui`обновлено ${new Date(info.lastSync).toLocaleString(document.documentElement.lang)}` : ui("нет обновлений")}</small>
            </div>
            <p className="hint">{ui("Карты и квесты входят в сборку RaidFox.")}</p>
            <button
                disabled={busy}
                onClick={async () => {
                    setBusy(true);
                    setLog([]);
                    try {
                        await desktop!.data.sync();
                        setInfo(await desktop!.data.info());
                        onUpdated();
                    } catch (e) {
                        setLog((l) => [...l, ui("Ошибка: ") + (e as Error).message]);
                    } finally {
                        setBusy(false);
                    }
                }}
            >
                {busy ? ui("⏳ Обновляю…") : ui("⟳ Обновить цены")}
            </button>
            {log.length > 0 && <pre className="raw">{log.join("\n")}</pre>}
        </>
    );
}
