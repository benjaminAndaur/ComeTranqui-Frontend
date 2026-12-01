"use client";

import { type Catalogo } from "@/lib/ingenieria";
import { Insignia, Tarjeta } from "./ui";

/** Configuración vigente de la mensajería (solo lectura): lo que declara app.mensajeria en application.yml. */
export default function CatalogoTab({ catalogo }: { catalogo: Catalogo }) {
  return (
    <div className="flex flex-col gap-6">
      <Tarjeta
        titulo="Flujos de la aplicación"
        descripcion="SQS para trabajo que se procesa una vez (con reintentos y DLQ). Kinesis para el flujo masivo de actividad, ordenado por usuario y releíble por varios lectores."
      >
        <ol className="text-sm text-[#563B2D] flex flex-col gap-2 list-decimal pl-5">
          <li>Lambda scraper → <code>SendMessageBatch</code> → <b>ct-ofertas-ingesta</b> / <b>ct-locales-ingesta</b> → backend (UPSERT en RDS).</li>
          <li>Oferta con baja ≥ umbral → <b>ct-alertas</b> → enrutador (reglas) → notificaciones de usuarios.</li>
          <li>Navegador y backend → <code>PutRecords</code> → Kinesis <b>ct-actividad</b> → consumidor por shard → dashboard /admin. En paralelo, Firehose → S3 (histórico).</li>
          <li>Anomalías del stream (pico, DLQ, bajas destacadas) → <b>ct-alertas-admin</b> → feed de alertas del dashboard.</li>
        </ol>
      </Tarjeta>
      <Tarjeta
        titulo="Colas del catálogo"
        descripcion={`Cada cola tiene su DLQ. Falla definitiva → DLQ inmediata; transitoria → backoff 2^n s y, tras ${catalogo.maxRecepciones} recepciones, SQS la mueve sola. Consumidores ${catalogo.consumidoresActivos ? "activos" : "desactivados"}.`}
      >
        <div className="grid md:grid-cols-2 gap-3">
          {Object.entries(catalogo.colas).map(([clave, c]) => {
            const consumo = catalogo.consumo[c.nombre];
            return (
              <div key={clave} className="border border-[#D1C9C5]/60 rounded-xl p-4">
                <p className="font-semibold text-[#563B2D]">
                  {clave} <Insignia color="verde">SQS estándar</Insignia>
                </p>
                <p className="text-sm font-mono text-[#A46C54]">{c.nombre}</p>
                <p className="text-xs font-mono text-[#563B2D]/60">DLQ: {c.dlq}</p>
                <p className="text-sm text-[#563B2D]/70 mt-1">{c.descripcion}</p>
                {consumo && (
                  <p className="text-xs text-[#563B2D]/60 mt-1">
                    {consumo.procesados} procesados · {consumo.reintentos} reintentos · {consumo.enviadosDlq} a DLQ
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Tarjeta>
    </div>
  );
}
