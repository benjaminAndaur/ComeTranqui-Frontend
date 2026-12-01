// Registro de actividad del sitio para el dashboard en tiempo real. Los eventos se juntan en memoria y se envían
// en lotes cada 3 s a POST /public/actividad; el backend los publica en Kinesis (ct-actividad).
// Nunca debe romper la página: cualquier error se ignora.
import { getAccessToken } from "./auth";

export type TipoActividad = "PAGE_VIEW" | "BUSQUEDA" | "FILTRO" | "CLICK_OFERTA" | "VER_MAPA" | "LOGIN" | "LOGOUT" | "NOTIF_LEIDA";

type Evento = {
  tipo: TipoActividad;
  sesion: string;
  restriccion?: string;
  comuna?: string;
  datos?: Record<string, string>;
  ocurridoEn: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const CLAVE_SESION = "cometranqui_sesion";
const MAX_LOTE = 50;

const cola: Evento[] = [];
let temporizador: ReturnType<typeof setTimeout> | null = null;
let escuchandoSalida = false;

/** Id aleatorio por pestaña: agrupa la navegación anónima y reparte a los anónimos entre shards. */
function sesion(): string {
  try {
    let id = sessionStorage.getItem(CLAVE_SESION);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(CLAVE_SESION, id);
    }
    return id;
  } catch {
    return "sin-sesion";
  }
}

export function registrar(
  tipo: TipoActividad,
  extra: { restriccion?: string; comuna?: string; datos?: Record<string, string> } = {}
) {
  if (typeof window === "undefined" || !API_URL) return;
  cola.push({
    tipo,
    sesion: sesion(),
    restriccion: extra.restriccion || undefined,
    comuna: extra.comuna || undefined,
    datos: extra.datos,
    ocurridoEn: new Date().toISOString(),
  });
  if (!escuchandoSalida) {
    escuchandoSalida = true;
    window.addEventListener("pagehide", () => enviar());
  }
  if (cola.length >= MAX_LOTE) {
    enviar();
  } else if (!temporizador) {
    temporizador = setTimeout(enviar, 3000);
  }
}

/** Envía de inmediato lo pendiente (por ejemplo, antes de cerrar sesión, mientras aún hay token). */
export function enviar() {
  if (temporizador) {
    clearTimeout(temporizador);
    temporizador = null;
  }
  while (cola.length > 0) {
    const lote = cola.splice(0, MAX_LOTE);
    const cuerpo = JSON.stringify({ eventos: lote });
    const token = getAccessToken();
    const peticion = (conToken: boolean) =>
      fetch(`${API_URL}/public/actividad`, {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          ...(conToken && token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: cuerpo,
      });
    peticion(true)
      // Token vencido: se registra igual, como anónimo
      .then((r) => (r.status === 401 && token ? peticion(false) : r))
      .catch(() => {});
  }
}
