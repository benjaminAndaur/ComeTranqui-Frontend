// Cliente de la API del panel de ingeniería (/api/admin/mensajeria, rol admin de Cognito): colas SQS, DLQ,
// streams de Kinesis, reglas de distribución y pruebas. Usa apiFetch (adjunta el token) y traduce las respuestas
// Problem Details (RFC 9457) a ErrorApi.
import { apiFetch } from "./api";

export type ErrorCampo = { campo: string; mensaje: string };

export class ErrorApi extends Error {
  constructor(
    public status: number,
    public titulo: string,
    public detalle: string,
    public errores: ErrorCampo[] = []
  ) {
    super(detalle || titulo);
  }

  /** Mensaje del campo indicado, para mostrarlo bajo el input. */
  campo(nombre: string) {
    return this.errores.find((e) => e.campo === nombre)?.mensaje;
  }
}

/** Petición a la API de administración con manejo uniforme de errores. */
export async function pedirAdmin<T>(ruta: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(`/admin${ruta}`, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ErrorApi(0, "Sin conexión", "No se pudo contactar al servidor. ¿Está encendido el backend?");
  }
  if (res.status === 204 || res.status === 202) {
    const texto = await res.text().catch(() => "");
    return (texto ? JSON.parse(texto) : undefined) as T;
  }
  const cuerpo = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) throw new ErrorApi(401, "Sesión expirada", "Vuelve a iniciar sesión.");
    if (res.status === 403) throw new ErrorApi(403, "Sin permisos", "Tu cuenta no pertenece al grupo admin.");
    throw new ErrorApi(res.status, cuerpo?.title ?? `Error ${res.status}`, cuerpo?.detail ?? "", cuerpo?.errores ?? []);
  }
  return cuerpo as T;
}

const pedir = <T>(ruta: string, init?: RequestInit) => pedirAdmin<T>(`/mensajeria${ruta}`, init);
export const json = (metodo: string, cuerpo: unknown): RequestInit => ({ method: metodo, body: JSON.stringify(cuerpo) });
const enc = encodeURIComponent;

// ── Tipos (espejo de los DTOs del backend) ─────────────────────────────────
export type ConsumoCola = {
  cola: string;
  procesados: number;
  reintentos: number;
  enviadosDlq: number;
  ultimaLatenciaMs: number;
  latenciaPromedioMs: number;
  ultimoProcesadoEn: string | null;
};

export type Cola = {
  nombre: string;
  url: string;
  descripcion: string | null;
  esDlq: boolean;
  protegida: boolean;
  visibles: number;
  enVuelo: number;
  retrasados: number;
  visibilityTimeout: number;
  retencionHoras: number;
  esperaRecepcion: number;
  dlq: string | null;
  maxRecepciones: number | null;
  consumo: ConsumoCola | null;
};

export type MensajeDlq = {
  id: string;
  cuerpo: string;
  error: string;
  colaOrigen: string | null;
  tipoFalla: string;
  recepciones: number;
  enviadoEn: string | null;
};

export type StreamKinesis = {
  nombre: string;
  estado: string;
  modo: string;
  shardsAbiertos: number;
  retencionHoras: number;
  protegido: boolean;
  arn: string;
};

export type Regla = {
  id: number;
  nombre: string;
  destinoOrigen: string;
  restriccion: string | null;
  restriccionEtiqueta: string | null;
  descuentoMinimo: number | null;
  tienda: string | null;
  canalDestino: string;
  activa: boolean;
  prioridad: number;
  actualizadaEn: string | null;
};

export type SolicitudRegla = Omit<Regla, "id" | "restriccionEtiqueta" | "actualizadaEn">;

export type Evaluacion = { regla: string; canalDestino: string; restriccion: string | null; coincide: boolean; motivo: string };
export type ResultadoPrueba = { eventoId: string; colaOrigen: string; evaluaciones: Evaluacion[]; canalesEsperados: string[] };
export type Llegada = {
  regla: string;
  canal: string | null;
  recibida: boolean;
  consumidor: string;
  destinatarios: number | null;
  recibidaEn: string | null;
};

export type Catalogo = {
  colas: Record<string, { nombre: string; dlq: string; descripcion: string }>;
  maxRecepciones: number;
  consumidoresActivos: boolean;
  consumo: Record<string, ConsumoCola>;
};

/** Canales de notificación sugeridos (uno por restricción). */
export const CANALES = ["notificaciones.sin-gluten", "notificaciones.sin-lactosa", "notificaciones.aplv", "notificaciones.vegano"];

// ── Operaciones ────────────────────────────────────────────────────────────
export const admin = {
  catalogo: () => pedir<Catalogo>("/catalogo"),

  colas: () => pedir<Cola[]>("/colas"),
  crearCola: (c: { nombre: string; visibilityTimeout?: number; retencionHoras?: number; conDlq: boolean; maxRecepciones?: number }) =>
    pedir<Cola>("/colas", json("POST", c)),
  modificarCola: (nombre: string, c: { visibilityTimeout?: number; retencionHoras?: number; maxRecepciones?: number }) =>
    pedir<Cola>(`/colas/${enc(nombre)}`, json("PATCH", c)),
  eliminarCola: (nombre: string) => pedir<void>(`/colas/${enc(nombre)}`, { method: "DELETE" }),
  purgarCola: (nombre: string) => pedir<void>(`/colas/${enc(nombre)}/purgar`, { method: "POST" }),
  enviarMensaje: (nombre: string, cuerpo: string) =>
    pedir<{ messageId: string }>(`/colas/${enc(nombre)}/mensajes`, json("POST", { cuerpo })),

  mensajesDlq: (dlq: string) => pedir<MensajeDlq[]>(`/colas/${enc(dlq)}/mensajes?max=20`),
  reprocesar: (dlq: string, id: string) => pedir<void>(`/colas/${enc(dlq)}/mensajes/${enc(id)}/reprocesar`, { method: "POST" }),
  descartar: (dlq: string, id: string) => pedir<void>(`/colas/${enc(dlq)}/mensajes/${enc(id)}`, { method: "DELETE" }),
  redrive: (dlq: string) => pedir<{ tarea: string }>(`/colas/${enc(dlq)}/redrive`, { method: "POST" }),

  streams: () => pedir<StreamKinesis[]>("/streams"),
  crearStream: (s: { nombre: string; shards: number }) => pedir<StreamKinesis>("/streams", json("POST", s)),
  modificarStream: (nombre: string, c: { shards?: number; retencionHoras?: number }) =>
    pedir<StreamKinesis>(`/streams/${enc(nombre)}`, json("PATCH", c)),
  eliminarStream: (nombre: string) => pedir<void>(`/streams/${enc(nombre)}`, { method: "DELETE" }),

  reglas: () => pedir<Regla[]>("/reglas"),
  crearRegla: (r: SolicitudRegla) => pedir<Regla>("/reglas", json("POST", r)),
  modificarRegla: (id: number, r: SolicitudRegla) => pedir<Regla>(`/reglas/${id}`, json("PUT", r)),
  activarRegla: (id: number, activa: boolean) => pedir<Regla>(`/reglas/${id}/estado`, json("PATCH", { activa })),
  eliminarRegla: (id: number) => pedir<void>(`/reglas/${id}`, { method: "DELETE" }),

  enviarPrueba: (p: { producto: string; tienda: string; restricciones: string[]; bajaPorcentaje: number }) =>
    pedir<ResultadoPrueba>("/pruebas", json("POST", p)),
  seguirPrueba: (eventoId: string, reglas: string[]) =>
    pedir<Llegada[]>(`/pruebas/${enc(eventoId)}?${reglas.map((r) => `reglas=${enc(r)}`).join("&")}`),
};
