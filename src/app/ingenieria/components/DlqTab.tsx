"use client";

import { useCallback, useState } from "react";
import { admin, ErrorApi } from "@/lib/ingenieria";
import { Aviso, AvisoError, Boton, Insignia, Tarjeta, aError, claseInput, fecha, useRecurso } from "./ui";

/** Revisión de las DLQ: motivo de cada mensaje muerto, reprocesar uno, redrive de todos o descartar. */
export default function DlqTab({ dlqs }: { dlqs: string[] }) {
  const [dlq, setDlq] = useState(dlqs[0] ?? "");
  const cargar = useCallback((nombre: string) => admin.mensajesDlq(nombre), []);
  const mensajes = useRecurso(cargar, dlq);
  const [aviso, setAviso] = useState<{ mensaje: string; error?: ErrorApi } | null>(null);

  const accion = (p: Promise<unknown>, mensaje: string) =>
    p.then(() => {
      setAviso({ mensaje });
      setTimeout(mensajes.recargar, 1500);
    }).catch((e) => setAviso({ mensaje: "", error: aError(e) }));

  return (
    <Tarjeta
      titulo="Mensajes en DLQ"
      descripcion="Falla DEFINITIVA: el mensaje era inválido y se apartó en el primer intento. Falla TRANSITORIA: se reintentó con backoff hasta agotar maxReceiveCount y SQS lo movió solo (redrive)."
      acciones={
        <div className="flex flex-wrap gap-2 items-center">
          <select className={claseInput} value={dlq} onChange={(e) => setDlq(e.target.value)} aria-label="DLQ">
            {dlqs.map((d) => <option key={d}>{d}</option>)}
          </select>
          <Boton tipo="secundario" onClick={mensajes.recargar}>Actualizar</Boton>
          <Boton onClick={() => confirm(`¿Devolver todos los mensajes de ${dlq} a su cola de origen?`) && accion(admin.redrive(dlq), "Redrive iniciado: SQS está moviendo los mensajes a la cola de origen")}>
            Redrive de todo
          </Boton>
        </div>
      }
    >
      {aviso && <div className="mb-4">{aviso.error ? <AvisoError error={aviso.error} /> : <Aviso tipo="exito">{aviso.mensaje}</Aviso>}</div>}
      <AvisoError error={mensajes.error} />
      {mensajes.cargando && <p className="text-sm text-[#563B2D]/60">Cargando…</p>}
      {mensajes.datos && mensajes.datos.length === 0 && !mensajes.cargando && (
        <Aviso tipo="exito">La DLQ está vacía: ningún mensaje pendiente de revisión.</Aviso>
      )}
      <ul className="flex flex-col gap-3">
        {mensajes.datos?.map((m) => (
          <li key={m.id} className="border border-[#D1C9C5]/60 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Insignia color={m.tipoFalla === "DEFINITIVA" ? "rojo" : "ambar"}>{m.tipoFalla}</Insignia>
              <span className="text-xs text-[#563B2D]/60">{fecha(m.enviadoEn)} · {m.recepciones} recepción(es)</span>
              <span className="font-mono text-xs text-[#563B2D]/50">{m.id}</span>
              <div className="ml-auto flex gap-2">
                <Boton tipo="secundario" onClick={() => accion(admin.reprocesar(dlq, m.id), "Mensaje devuelto a su cola")}>Reprocesar</Boton>
                <Boton tipo="peligro" onClick={() => confirm("¿Descartar el mensaje definitivamente?") && accion(admin.descartar(dlq, m.id), "Mensaje descartado")}>
                  Descartar
                </Boton>
              </div>
            </div>
            <p className="text-sm text-red-700">{m.error}</p>
            <pre className="mt-2 text-xs bg-[#FAF8F5] rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-all">{m.cuerpo}</pre>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
