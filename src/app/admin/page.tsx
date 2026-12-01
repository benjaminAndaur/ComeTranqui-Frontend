"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { esAdmin, loginUrl } from "@/lib/auth";
import { useSesion } from "@/lib/sesion";
import { dashboard, type AlertaAdmin, type EventoFeed, type PuntoSerie, type Resumen, type Salud } from "@/lib/dashboard";
import { Aviso, AvisoError, Boton, Insignia, Tarjeta, aError, fecha } from "@/app/ingenieria/components/ui";
import type { ErrorApi } from "@/lib/ingenieria";
import { Ranking, SerieEventos } from "./components/graficos";

const INTERVALO_MS = 3000;

/**
 * Consulta un recurso cada 3 s. API Gateway HTTP API no mantiene conexiones abiertas (SSE/WebSocket), así que el
 * dashboard es cuasi real: el retraso total es el del pipeline (≈1-2 s) más el intervalo de consulta.
 */
function useEnVivo<T>(cargar: () => Promise<T>, ms = INTERVALO_MS) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let vigente = true;
    const consultar = () =>
      cargar()
        .then((d) => vigente && (setDatos(d), setError(null)))
        .catch((e) => vigente && setError(aError(e)));
    consultar();
    const t = setInterval(consultar, ms);
    return () => {
      vigente = false;
      clearInterval(t);
    };
  }, [cargar, ms, tick]);

  return { datos, error, recargar: () => setTick((x) => x + 1) };
}

function Tile({ titulo, valor, detalle, alerta }: { titulo: string; valor: string | number; detalle?: string; alerta?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 bg-white/80 ${alerta ? "border-red-300" : "border-[#D1C9C5]/60"}`}>
      <p className="text-xs uppercase tracking-wider font-semibold text-[#563B2D]/50">{titulo}</p>
      <p className="text-3xl font-extrabold text-[#563B2D] tabular-nums mt-1">{valor}</p>
      {detalle && <p className={`text-xs mt-1 ${alerta ? "text-red-700 font-semibold" : "text-[#563B2D]/60"}`}>{detalle}</p>}
    </div>
  );
}

function Kpis({ r }: { r: Resumen }) {
  const pico = r.eventosUltimoMinuto >= r.umbralPicoPorMinuto;
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      <Tile titulo="Eventos / min" valor={r.eventosUltimoMinuto} detalle={pico ? `⚠ Pico (umbral ${r.umbralPicoPorMinuto})` : `umbral ${r.umbralPicoPorMinuto}`} alerta={pico} />
      <Tile titulo="Usuarios activos" valor={r.usuariosActivos5Min} detalle="con sesión, últimos 5 min" />
      <Tile titulo="Sesiones" valor={r.sesionesActivas5Min} detalle="incluye anónimos, 5 min" />
      <Tile titulo="Eventos 60 min" valor={r.eventos60Min.toLocaleString("es-CL")} detalle={`${r.eventosTotales.toLocaleString("es-CL")} en total`} />
      <Tile titulo="Latencia pipeline" valor={`${r.latenciaPipelineMs} ms`} detalle="ocurrido → guardado (último min)" />
      <Tile titulo="Alertas" valor={r.alertasPendientes} detalle="pendientes (vía SQS)" alerta={r.alertasPendientes > 0} />
    </div>
  );
}

function Feed({ eventos }: { eventos: EventoFeed[] }) {
  return (
    <ul className="flex flex-col divide-y divide-[#D1C9C5]/50 max-h-[420px] overflow-y-auto">
      {eventos.map((e) => {
        let datos: Record<string, unknown> = {};
        try {
          datos = JSON.parse(e.datos);
        } catch {}
        const detalle = [e.restriccion, e.comuna, datos.producto, datos.supermercado, datos.cola, datos.pagina]
          .filter(Boolean)
          .join(" · ");
        return (
          <li key={e.eventoId} className="py-2 text-xs text-[#563B2D] flex flex-wrap items-center gap-2">
            <span className="tabular-nums text-[#563B2D]/50">{fecha(e.ocurridoEn).split(" ")[1]}</span>
            <Insignia color={e.tipo === "MENSAJE_DLQ" ? "rojo" : e.usuario === "sistema" ? "ambar" : "neutro"}>{e.tipo}</Insignia>
            <span className="truncate max-w-[160px]" title={e.usuario}>
              {e.usuario === "anonimo" ? "anónimo" : e.usuario === "sistema" ? "sistema" : `usuario v${e.version}`}
            </span>
            {detalle && <span className="text-[#563B2D]/60 truncate">{detalle}</span>}
            {datos.simulado === true && <Insignia>simulado</Insignia>}
            <span className="ml-auto font-mono text-[10px] text-[#563B2D]/40">{e.shardId}</span>
          </li>
        );
      })}
      {eventos.length === 0 && <li className="py-2 text-xs text-[#563B2D]/50">Aún no llegan eventos del stream.</li>}
    </ul>
  );
}

function Alertas({ alertas, alAtender }: { alertas: AlertaAdmin[]; alAtender: () => void }) {
  return (
    <ul className="flex flex-col gap-2 max-h-[420px] overflow-y-auto">
      {alertas.map((a) => (
        <li key={a.id} className={`border rounded-xl px-3 py-2 text-xs ${a.atendida ? "border-[#D1C9C5]/50 opacity-60" : "border-[#D1C9C5]"}`}>
          <div className="flex items-center gap-2 flex-wrap">
            <Insignia color={a.severidad === "ALTA" ? "rojo" : a.severidad === "MEDIA" ? "ambar" : "neutro"}>
              {a.severidad === "ALTA" ? "▲ " : a.severidad === "MEDIA" ? "● " : "ℹ "}
              {a.severidad}
            </Insignia>
            <span className="font-semibold text-[#563B2D]">{a.tipo}</span>
            <span className="text-[#563B2D]/50">{fecha(a.detectadaEn)}</span>
            {!a.atendida && (
              <button className="ml-auto text-[#A46C54] font-semibold" onClick={() => dashboard.atender(a.id).then(alAtender)}>
                Marcar atendida
              </button>
            )}
          </div>
          <p className="text-[#563B2D] mt-1">{a.mensaje}</p>
        </li>
      ))}
      {alertas.length === 0 && <li className="text-xs text-[#563B2D]/50">Sin alertas. Prueba el simulador de carga.</li>}
    </ul>
  );
}

function SaludStreaming({ s }: { s: Salud }) {
  const stream = "error" in s.stream ? null : s.stream;
  return (
    <div className="grid lg:grid-cols-3 gap-4 text-xs text-[#563B2D]">
      <div>
        <h3 className="text-sm font-bold mb-2">Productor → Kinesis</h3>
        <p>
          Stream <code>{s.productor.stream}</code> {stream && <Insignia color={stream.estado === "ACTIVE" ? "verde" : "ambar"}>{stream.estado}</Insignia>}
        </p>
        {stream && <p className="mt-1">{stream.shardsAbiertos} shards · retención {stream.retencionHoras} h</p>}
        {"error" in s.stream && <p className="text-red-700 mt-1">{s.stream.error}</p>}
        <p className="mt-1">
          {s.productor.enviados.toLocaleString("es-CL")} enviados · {s.productor.rechazados} rechazados (reintentados) · {s.productor.descartados} descartados
        </p>
        <p className="mt-1">
          Buffer pendiente: <b>{s.productor.pendientes}</b>
        </p>
        {s.productor.ultimoError && <p className="mt-1 text-[#8B6914]">Último error: {s.productor.ultimoError}</p>}
      </div>
      <div>
        <h3 className="text-sm font-bold mb-2">Consumidor por shard (lag)</h3>
        <table className="w-full">
          <thead className="text-[10px] uppercase text-[#563B2D]/50">
            <tr>
              <th className="text-left">Shard</th>
              <th className="text-right">Atraso</th>
              <th className="text-right">Leídos</th>
            </tr>
          </thead>
          <tbody>
            {s.shards.map((sh) => (
              <tr key={sh.shardId} className="border-t border-[#D1C9C5]/50">
                <td className="py-1 font-mono">
                  {sh.shardId.replace("shardId-", "")} {!sh.abierto && <Insignia>{sh.terminado ? "cerrado ✓" : "cerrado"}</Insignia>}
                </td>
                <td className="py-1 text-right tabular-nums">
                  <Insignia color={(sh.millisBehindLatest ?? 0) > 10000 ? "rojo" : (sh.millisBehindLatest ?? 0) > 2000 ? "ambar" : "verde"}>
                    {sh.millisBehindLatest ?? "—"} ms
                  </Insignia>
                </td>
                <td className="py-1 text-right tabular-nums">{sh.registrosLeidos.toLocaleString("es-CL")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[#563B2D]/60">
          millisBehindLatest = cuánto atrás de la punta del stream va el consumidor. Si crece y no baja: falta capacidad de lectura (más shards o
          más consumidores).
        </p>
      </div>
      <div>
        <h3 className="text-sm font-bold mb-2">Colas SQS</h3>
        <table className="w-full">
          <thead className="text-[10px] uppercase text-[#563B2D]/50">
            <tr>
              <th className="text-left">Cola</th>
              <th className="text-right">Visibles</th>
              <th className="text-right">En vuelo</th>
            </tr>
          </thead>
          <tbody>
            {s.colas.map((c) =>
              "error" in c ? (
                <tr key={c.nombre} className="border-t border-[#D1C9C5]/50">
                  <td className="py-1 font-mono">{c.nombre}</td>
                  <td colSpan={2} className="py-1 text-right text-red-700">sin acceso</td>
                </tr>
              ) : (
                <tr key={c.nombre} className="border-t border-[#D1C9C5]/50">
                  <td className="py-1 font-mono">{c.nombre.replace("ct-", "")}</td>
                  <td className="py-1 text-right">
                    <Insignia color={c.esDlq ? (c.visibles > 0 ? "rojo" : "verde") : "neutro"}>{c.visibles}</Insignia>
                  </td>
                  <td className="py-1 text-right tabular-nums">{c.enVuelo}</td>
                </tr>
              )
            )}
          </tbody>
        </table>
        <Link href="/ingenieria" className="inline-block mt-2 text-[#A46C54] font-semibold">
          Administrar en el panel de ingeniería →
        </Link>
      </div>
    </div>
  );
}

function Simulador({ alSimular }: { alSimular: () => void }) {
  const [estado, setEstado] = useState<{ ok?: string; error?: ErrorApi } | null>(null);
  const simular = (n: number) =>
    dashboard
      .simular(n)
      .then((r) => {
        setEstado({ ok: `${r.encolados.toLocaleString("es-CL")} eventos encolados hacia Kinesis` });
        alSimular();
      })
      .catch((e) => setEstado({ error: aError(e) }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {[500, 2000, 10000].map((n) => (
        <Boton key={n} tipo="secundario" onClick={() => simular(n)} id={`simular-${n}`}>
          +{n.toLocaleString("es-CL")} eventos
        </Boton>
      ))}
      {estado?.ok && <Aviso tipo="exito">{estado.ok}</Aviso>}
      <AvisoError error={estado?.error ?? null} />
    </div>
  );
}

const serie30 = () => dashboard.serie(30);

function Dashboard() {
  const resumen = useEnVivo(dashboard.resumen);
  const serie = useEnVivo<PuntoSerie[]>(serie30);
  const feed = useEnVivo(dashboard.feed);
  const alertas = useEnVivo(dashboard.alertas);
  const salud = useEnVivo(dashboard.salud, 5000);
  const error = resumen.error ?? salud.error;

  return (
    <div className="flex flex-col gap-6">
      <AvisoError error={error} />
      {resumen.datos && <Kpis r={resumen.datos} />}

      <Tarjeta
        titulo="Eventos por minuto"
        descripcion="Actividad que llega por el stream de Kinesis ct-actividad (últimos 30 min). Se actualiza sola cada 3 s."
        acciones={<Simulador alSimular={() => { resumen.recargar(); salud.recargar(); }} />}
      >
        {serie.datos && resumen.datos ? <SerieEventos serie={serie.datos} umbral={resumen.datos.umbralPicoPorMinuto} /> : <p className="text-sm text-[#563B2D]/60">Cargando…</p>}
      </Tarjeta>

      {resumen.datos && (
        <Tarjeta titulo="Qué está pasando en la página" descripcion="Última hora.">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-6">
            <Ranking titulo="Tipos de evento" pares={resumen.datos.porTipo60Min} vacio="Sin eventos" />
            <Ranking titulo="Restricciones buscadas" pares={resumen.datos.topRestricciones} vacio="Sin búsquedas" />
            <Ranking titulo="Comunas" pares={resumen.datos.topComunas} vacio="Sin búsquedas por comuna" />
            <Ranking titulo="Ofertas más clicadas" pares={resumen.datos.topProductos} vacio="Sin clics" />
            <Ranking titulo="Usuarios por versión" pares={resumen.datos.usuariosPorVersion} vacio="Sin usuarios con sesión" />
          </div>
        </Tarjeta>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        <Tarjeta titulo="Feed en vivo" descripcion="Últimos eventos guardados desde el stream, con el shard por el que llegaron.">
          {feed.datos ? <Feed eventos={feed.datos} /> : <p className="text-sm text-[#563B2D]/60">Cargando…</p>}
        </Tarjeta>
        <Tarjeta titulo="Alertas" descripcion="Anomalías detectadas sobre el stream y entregadas por la cola SQS ct-alertas-admin.">
          {alertas.datos ? <Alertas alertas={alertas.datos} alAtender={alertas.recargar} /> : <p className="text-sm text-[#563B2D]/60">Cargando…</p>}
        </Tarjeta>
      </div>

      <Tarjeta titulo="Salud del pipeline" descripcion="Productor, lag por shard y profundidad de las colas (cada 5 s).">
        {salud.datos ? <SaludStreaming s={salud.datos} /> : <p className="text-sm text-[#563B2D]/60">Cargando…</p>}
      </Tarjeta>
    </div>
  );
}

export default function AdminPage() {
  const { loggedIn, profile } = useSesion();

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <header className="border-b border-[#D1C9C5]/60 bg-white/80">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3">
          <Link href="/" className="text-[#563B2D] font-bold">
            ← Come Tranqui
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link href="/ingenieria" className="text-[#A46C54] font-semibold">
              Panel de ingeniería
            </Link>
            <span className="text-[#563B2D]/60 hidden sm:inline">{profile?.email}</span>
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 md:px-6 py-8">
        <h1 className="text-3xl md:text-4xl font-extrabold text-[#563B2D]">Dashboard en tiempo real</h1>
        <p className="text-[#563B2D]/60 mt-2 mb-6 max-w-3xl">
          Navegador y backend → Kinesis Data Streams → consumidor por shard → métricas. Las anomalías viajan como tareas por SQS y el histórico
          completo queda en S3 vía Firehose.
        </p>
        {!loggedIn ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-[#563B2D]">Inicia sesión con una cuenta del grupo administrador.</p>
            <Boton onClick={() => window.location.assign(loginUrl())}>Iniciar sesión con Google</Boton>
          </div>
        ) : !esAdmin(profile) ? (
          <p className="text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            Tu cuenta no pertenece al grupo <code>admin</code> de Cognito. El dashboard es parte de la versión 3.
          </p>
        ) : (
          <Dashboard />
        )}
      </main>
    </div>
  );
}
