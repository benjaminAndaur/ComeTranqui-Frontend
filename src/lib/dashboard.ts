// Cliente del dashboard en tiempo real (/api/admin/dashboard, rol admin).
import { pedirAdmin, type Cola, type StreamKinesis } from "./ingenieria";

export type Par = { clave: string; cantidad: number };

export type Resumen = {
  eventosUltimoMinuto: number;
  eventos5Min: number;
  eventos60Min: number;
  eventosTotales: number;
  usuariosActivos5Min: number;
  sesionesActivas5Min: number;
  porTipo60Min: Par[];
  topRestricciones: Par[];
  topComunas: Par[];
  topProductos: Par[];
  usuariosPorVersion: Par[];
  latenciaPipelineMs: number;
  alertasPendientes: number;
  umbralPicoPorMinuto: number;
  generadoEn: string;
};

export type PuntoSerie = { minuto: string; total: number; porTipo: Record<string, number> };

export type EventoFeed = {
  eventoId: string;
  tipo: string;
  usuario: string;
  version: number;
  restriccion: string | null;
  comuna: string | null;
  datos: string;
  ocurridoEn: string;
  recibidoEn: string;
  shardId: string | null;
};

export type AlertaAdmin = {
  id: number;
  tipo: string;
  severidad: "INFO" | "MEDIA" | "ALTA";
  mensaje: string;
  datos: string;
  atendida: boolean;
  detectadaEn: string;
  recibidaEn: string;
};

export type ShardEstado = {
  shardId: string;
  abierto: boolean;
  terminado: boolean;
  ultimaSecuencia: string | null;
  millisBehindLatest: number | null;
  registrosLeidos: number;
  ultimaLecturaEn: string | null;
};

export type Salud = {
  productor: {
    stream: string;
    activo: boolean;
    enviados: number;
    rechazados: number;
    descartados: number;
    pendientes: number;
    ultimoEnvio: string | null;
    ultimoError: string | null;
  };
  shards: ShardEstado[];
  stream: StreamKinesis | { nombre: string; error: string };
  colas: (Cola | { nombre: string; error: string })[];
};

const pedir = <T>(ruta: string, init?: RequestInit) => pedirAdmin<T>(`/dashboard${ruta}`, init);

export const dashboard = {
  resumen: () => pedir<Resumen>("/resumen"),
  serie: (minutos = 30) => pedir<PuntoSerie[]>(`/serie?minutos=${minutos}`),
  feed: () => pedir<EventoFeed[]>("/feed?limite=25"),
  alertas: () => pedir<AlertaAdmin[]>("/alertas?limite=20"),
  atender: (id: number) => pedir<void>(`/alertas/${id}/atendida`, { method: "PATCH" }),
  salud: () => pedir<Salud>("/salud"),
  simular: (n: number) => pedir<{ encolados: number }>(`/simular?n=${n}`, { method: "POST" }),
};
