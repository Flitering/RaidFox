import { ui } from "../lib/i18n";
import { useEffect, useState } from "react";
import { desktop, type AppPrefs, type UpdateState } from "../lib/desktop";
import TermsModal from "./TermsModal";

export function useUpdate(): [UpdateState | undefined, () => void] {
    const [s, setS] = useState<UpdateState>();
    useEffect(() => {
        if (!desktop) return;
        desktop.update.get().then(setS);
        return desktop.update.onState(setS);
    }, []);
    const act = () => {
        if (!desktop || !s) return;
        if (s.status === "available") desktop.update.download();
        else if (s.status === "ready") desktop.update.install();
        else desktop.update.check();
    };
    return [s, act];
}

/** Кнопка в шапке: появляется, только когда есть что обновлять. */
export function UpdateBadge() {
    const [s, act] = useUpdate();
    if (!s || !["available", "downloading", "ready"].includes(s.status)) return null;
    return (
        <button className={"upd-badge " + s.status} onClick={act} disabled={s.status === "downloading"} title={ui("Обновление RaidFox")}>
            {s.status === "available" && <>{ui("⬇ Обновление")} {s.version}</>}
            {s.status === "downloading" && <>⏳ {s.progress ?? 0}%</>}
            {s.status === "ready" && <>{ui("⟳ Перезапустить и обновить")}</>}
        </button>
    );
}

const UPDATE_TEXT: Record<UpdateState["status"], string> = {
    disabled: "обновления работают в установленной версии",
    idle: "",
    checking: "проверяю…",
    none: "у тебя последняя версия",
    available: "есть новая версия",
    downloading: "скачиваю…",
    ready: "скачано — перезапусти, чтобы установить",
    error: "не удалось проверить",
};

export function AppPanel() {
    const [s, act] = useUpdate();
    const [prefs, setPrefs] = useState<AppPrefs>();
    const [terms, setTerms] = useState(false);
    const [dir, setDir] = useState<string>();
    useEffect(() => {
        desktop?.app.prefs().then(setPrefs);
        desktop?.app.info().then((i) => setDir(i.userData));
    }, []);
    if (!desktop || !s) return null;
    return (
        <>
            <div className="panel-title">
                <span>{ui("Приложение")}</span>
                <small>{ui("версия")} {s.current}</small>
            </div>
            <div className="row">
                <button className={s.status === "available" || s.status === "ready" ? "primary" : ""} onClick={act} disabled={s.status === "checking" || s.status === "downloading" || s.status === "disabled"}>
                    {s.status === "available" ? ui`⬇ Скачать ${s.version}` : s.status === "ready" ? ui("⟳ Перезапустить и обновить") : s.status === "downloading" ? `⏳ ${s.progress ?? 0}%` : ui("Проверить обновления")}
                </button>
                <span className="hint">
                    {ui(UPDATE_TEXT[s.status])}
                    {s.error ? ` (${s.error})` : ""}
                </span>
            </div>
            <p className="hint">{ui("Скачиваются только изменившиеся части, приложение ставится в ту же папку, настройки и прогресс сохраняются.")}</p>
            {prefs && (
                <label className="check">
                    <input type="checkbox" checked={prefs.closeToTray} onChange={async (e) => setPrefs(await desktop!.app.setPrefs({ closeToTray: e.target.checked }))} /> {ui("Крестик сворачивает в трей (RaidFox продолжает ловить рейды и цены)")}
                </label>
            )}
            {dir && (
                <p className="hint">
                    {ui("Прогресс и настройки хранятся в")} <code>{dir}</code> {ui("(плюс копии за 7 дней в папке backups). Обновление и переустановка их не удаляют.")}
                </p>
            )}
            <div className="row">
                {dir && <button onClick={() => desktop!.app.showFolder(dir)}>{ui("Открыть папку данных")}</button>}
                <button onClick={() => setTerms(true)}>{ui("Условия использования")}</button>
            </div>
            {terms && <TermsModal onClose={() => setTerms(false)} />}
        </>
    );
}
