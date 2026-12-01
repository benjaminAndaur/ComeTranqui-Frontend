import type { UserProfile } from "./auth";

/**
 * Versión de la app según el grupo de Cognito (examen EFT):
 * - v1 — sin grupo o `user1`: solo login con Google (EP1).
 * - v2 — `user2`: además ofertas, mapa y notificaciones del scraper (EP2).
 * - v3 — `admin`: todo, más el dashboard en tiempo real y el panel de ingeniería.
 *
 * Es solo presentación: el backend vuelve a validar el rol en cada endpoint.
 */
export type Version = 1 | 2 | 3;

export const tieneGrupo = (perfil: UserProfile | null, grupo: string) =>
  perfil?.grupos.includes(grupo) ?? false;

export function versionDe(perfil: UserProfile | null): Version {
  if (tieneGrupo(perfil, "admin")) return 3;
  if (tieneGrupo(perfil, "user2")) return 2;
  return 1;
}

export const NOMBRE_VERSION: Record<Version, string> = {
  1: "v1 · Autenticación",
  2: "v2 · Scraper",
  3: "v3 · Streaming y administración",
};
