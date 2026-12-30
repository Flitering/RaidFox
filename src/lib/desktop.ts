type Unsub = () => void;
export interface UpdateState {
    status: "disabled" | "idle" | "checking" | "none" | "available" | "downloading" | "ready" | "error";
    current: string;
    version?: string;
    progress?: number;
    error?: string;
}
export interface AppPrefs {
    language?: "ru" | "en";
    /** Крестик прячет окно в трей, а не закрывает приложение. */
    closeToTray: boolean;
}

export interface RaidFoxApi {
    plugins: { action(name: "install" | "enable" | "disable" | "remove" | "status", english?: boolean): Promise<string> };
    platform: string;
    win: { minimize(): Promise<void>; toggleMaximize(): Promise<void>; close(): Promise<void>; isMaximized(): Promise<boolean>; onState(cb: (s: { maximized: boolean }) => void): Unsub };
    app: {
        info(): Promise<{ version: string; userData: string; content: string; dev: boolean }>;
        openExternal(url: string): Promise<void>;
        showFolder(p: string): Promise<void>;
        prefs(): Promise<AppPrefs>;
        setPrefs(patch: Partial<AppPrefs>): Promise<AppPrefs>;
    };
    store: { load(): Promise<string | null>; save(json: string): Promise<void> };
    update: {
        get(): Promise<UpdateState>;
        check(): Promise<UpdateState>;
        download(): Promise<void>;
        install(): Promise<void>;
        onState(cb: (s: UpdateState) => void): Unsub;
    };
    data: { sync(modes?: string[]): Promise<number>; info(): Promise<{ lastSync: number | null; hasUserData: boolean }>; onProgress(cb: (m: string) => void): Unsub };
}
export const desktop: RaidFoxApi | undefined = (window as unknown as { sherpa?: RaidFoxApi }).sherpa;
export const dataUrl = (p: string) => (desktop ? `app://app/${p}` : import.meta.env.BASE_URL + p);
