import { useEffect, useState } from "react";
import { desktop } from "../lib/desktop";
import { isEnglish } from "../lib/i18n";

export default function PluginPanel() {
    const api = desktop?.plugins;
    const [status, setStatus] = useState<string>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const t = (ru: string, en: string) => isEnglish() ? en : ru;
    useEffect(() => {
        api?.action("status").then(setStatus).catch(() => setError(true));
    }, [api]);
    if (!api) return null;
    const run = async (action: "install" | "enable" | "disable" | "remove") => {
        setBusy(true);
        setError(false);
        try { setStatus(await api.action(action, isEnglish())); }
        catch { setError(true); }
        finally { setBusy(false); }
    };
    return <section className="plugin-panel" aria-busy={busy}>
        <div className="panel-title"><span>{t("Плагины", "Plugins")}</span></div>
        <div className="row">
            <strong>Raid</strong>
            <span className="badge" role="status">{status === "active" ? t("Включён","Enabled")
                : status === "installed" ? t("Выключен","Disabled")
                : status === "invalid" ? t("Несовместимый пакет","Incompatible package")
                : status === "missing" ? t("Не установлен","Not installed") : "…"}</span>
        </div>
        <p className="hint">{t("Выберите файл .raidfox. Установка не включает модуль. Переключение перезапустит RaidFox. Прогресс останется в профиле.",
            "Select a .raidfox file. Installed disabled. Switching modes restarts RaidFox and keeps your progress.")}</p>
        {status === "installed" && <p className="hint warn">{t("Raid получает доступ к экрану и файлам игры. Использование может повлечь блокировку аккаунта.",
            "Raid can access your screen and game files. Use may result in an account suspension.")}</p>}
        <div className="row">
            {(status === "missing" || status === "invalid") && <button disabled={busy} onClick={() => run("install")}>{t("Установить из файла","Install from file")}</button>}
            {status === "installed" && <button disabled={busy} onClick={() => run("install")}>{t("Обновить из файла","Update from file")}</button>}
            {status === "installed" && <button disabled={busy} className="primary" onClick={() => run("enable")}>{t("Включить Raid","Enable Raid")}</button>}
            {status === "active" && <button disabled={busy} onClick={() => run("disable")}>{t("Отключить Raid","Disable Raid")}</button>}
            {(status === "installed" || status === "invalid") && <button disabled={busy} onClick={() => run("remove")}>{t("Удалить плагин","Uninstall plugin")}</button>}
        </div>
        {error && <p role="alert" className="hint warn">{t("Операция не выполнена. Проверьте файл Raid, его совместимость и права доступа к профилю.",
            "Operation failed. Check the Raid package, compatibility and profile permissions.")}</p>}
    </section>;
}
