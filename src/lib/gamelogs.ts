export type TaskEventStatus = "started" | "failed" | "finished";

export interface TaskEvent {
    taskId: string;
    status: TaskEventStatus;
    /** Время события по логу (мс). */
    time: number;
    /** Режим профиля в момент события: regular (PvP) / pve. */
    mode?: string;
}

export interface LogState {
    /** nameId карты из последней строки создания рейда, например «TarkovStreets». */
    mapNameId?: string;
    /** Время начала рейда по логу (мс): начало поиска матча. */
    raidStart?: number;
    /** Карта загрузилась (строка создания рейда). До этого — только поиск матча, его могут отменить. */
    raidConfirmed?: boolean;
    /** Время последнего выхода из рейда (UserMatchOver), мс. */
    raidEnd?: number;
    /** Короткий id рейда из строки создания рейда. */
    raidId?: string;
    /** Режим последней сессии игры: regular / pve. */
    sessionMode?: string;
    /** События квестов текущей сессии игры. */
    taskEvents: TaskEvent[];
    logFile?: string;
}
