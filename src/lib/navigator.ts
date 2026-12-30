import type { Vec3 } from "../types";

export interface PlayerFix {
    position: Vec3;
    /** Направление взгляда: градусы по часовой от +z к +x в координатах игры. */
    heading?: number;
    /** Единичный вектор взгляда в плоскости x/z. */
    forward?: { x: number; z: number };
    /** Время получения (мс). */
    time: number;
    file: string;
}
/** Угол от направления взгляда до цели: + — повернуть направо, − — налево (градусы). */
export function relativeBearing(fix: PlayerFix, target: Vec3): number | undefined {
    if (fix.heading === undefined) return undefined;
    const bearing = (Math.atan2(target.x - fix.position.x, target.z - fix.position.z) * 180) / Math.PI;
    let d = bearing - fix.heading;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
}
