"use client";

import { useEffect, useState, type FormEvent } from "react";
import { admin, ErrorApi, type Cola } from "@/lib/ingenieria";
import { Aviso, AvisoError, Boton, Campo, Insignia, Tarjeta, aError, claseInput, useRecurso } from "./ui";

/** Administración de colas SQS: estado en vivo, crear con DLQ, modificar atributos, purgar, eliminar y enviar. */
export default function ColasTab() {
  const colas = useRecurso(admin.colas);
  const [aviso, setAviso] = useState<{ mensaje: string; error?: ErrorApi } | null>(null);
  const [editando, setEditando] = useState<Cola | null>(null);

  // Profundidad de las colas en vivo (cada 5 s)
  const { recargar } = colas;
  useEffect(() => {
    const t = setInterval(recargar, 5000);
    return () => clearInterval(t);
  }, [recargar]);

  const accion = (p: Promise<unknown>, mensaje: string) =>
    p.then(() => {
      setAviso({ mensaje });
      colas.recargar();
    }).catch((e) => setAviso({ mensaje: "", error: aError(e) }));

  return (
    <div className="flex flex-col gap-6">
      <FormularioCola alCrear={(c) => { setAviso({ mensaje: `Cola ${c.nombre} creada` }); colas.recargar(); }} />
      {editando && (
        <FormularioCambio
          cola={editando}
          alGuardar={() => { setAviso({ mensaje: `Cola ${editando.nombre} modificada` }); setEditando(null); colas.recargar(); }}
          alCancelar={() => setEditando(null)}
        />
      )}
      <Tarjeta
        titulo="Colas SQS"
        descripcion="Visibles = esperando consumidor (si crece, el consumidor no da abasto). En vuelo = recibidos y aún no borrados. La latencia es cuánto esperó el último mensaje en la cola antes de procesarse."
        acciones={<Boton tipo="secundario" onClick={colas.recargar}>Actualizar</Boton>}
      >
        {aviso && <div className="mb-4">{aviso.error ? <AvisoError error={aviso.error} /> : <Aviso tipo="exito">{aviso.mensaje}</Aviso>}</div>}
        <AvisoError error={colas.error} />
        {!colas.datos && !colas.error && <p className="text-sm text-[#563B2D]/60">Cargando…</p>}
        {colas.datos && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase tracking-wider text-[#563B2D]/50">
                <tr>
                  <th className="pb-2">Cola</th>
                  <th className="pb-2 pr-6 text-right">Visibles</th>
                  <th className="pb-2 pr-8 text-right">En vuelo</th>
                  <th className="pb-2">Config</th>
                  <th className="pb-2">Consumo</th>
                  <th className="pb-2"></th>
                </tr>
              </thead>
              <tbody>
                {colas.datos.map((c) => (
                  <tr key={c.nombre} className={`border-t border-[#D1C9C5]/50 align-top ${c.esDlq ? "bg-[#FAF8F5]" : ""}`}>
                    <td className="py-2 pr-3">
                      <p className={`font-mono text-xs ${c.esDlq ? "pl-4 text-[#563B2D]/70" : "font-semibold text-[#563B2D]"}`}>
                        {c.esDlq ? "↳ " : ""}{c.nombre}
                      </p>
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {c.esDlq && <Insignia color="ambar">DLQ</Insignia>}
                        {c.protegida && <Insignia>catálogo</Insignia>}
                      </div>
                      {c.descripcion && <p className="text-xs text-[#563B2D]/60 mt-1 max-w-xs">{c.descripcion}</p>}
                    </td>
                    <td className="py-2 pr-6 text-right">
                      <Insignia color={c.esDlq ? (c.visibles > 0 ? "rojo" : "verde") : c.visibles > 100 ? "ambar" : "neutro"}>{c.visibles}</Insignia>
                    </td>
                    <td className="py-2 pr-8 text-right">{c.enVuelo}</td>
                    <td className="py-2 text-xs text-[#563B2D]/70">
                      visibility {c.visibilityTimeout}s · retención {c.retencionHoras}h
                      {c.dlq && <><br />redrive → {c.dlq} tras {c.maxRecepciones} intentos</>}
                    </td>
                    <td className="py-2 text-xs text-[#563B2D]/70">
                      {c.consumo ? (
                        <>
                          {c.consumo.procesados} ok · {c.consumo.reintentos} reint. · {c.consumo.enviadosDlq} a DLQ
                          <br />latencia {c.consumo.ultimaLatenciaMs} ms (prom. {c.consumo.latenciaPromedioMs})
                        </>
                      ) : c.esDlq ? "—" : "sin consumo aún"}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1 justify-end">
                        <Boton tipo="secundario" onClick={() => setEditando(c)}>Editar</Boton>
                        <Boton tipo="secundario" onClick={() => confirm(`¿Purgar todos los mensajes de ${c.nombre}?`) && accion(admin.purgarCola(c.nombre), `${c.nombre} purgada`)}>
                          Purgar
                        </Boton>
                        {!c.protegida && (
                          <Boton tipo="peligro" onClick={() => confirm(`¿Eliminar ${c.nombre}${c.dlq ? " y su DLQ" : ""}?`) && accion(admin.eliminarCola(c.nombre), `${c.nombre} eliminada`)}>
                            Eliminar
                          </Boton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>
      {colas.datos && <EnviarMensaje colas={colas.datos.filter((c) => !c.esDlq).map((c) => c.nombre)} alEnviar={colas.recargar} />}
    </div>
  );
}

function FormularioCola({ alCrear }: { alCrear: (c: Cola) => void }) {
  const [f, setF] = useState({ nombre: "ct-", visibilityTimeout: 60, retencionHoras: 96, conDlq: true, maxRecepciones: 3 });
  const [error, setError] = useState<ErrorApi | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    admin.crearCola(f)
      .then((c) => { alCrear(c); setF((x) => ({ ...x, nombre: "ct-" })); })
      .catch((err) => setError(aError(err)))
      .finally(() => setEnviando(false));
  };

  return (
    <Tarjeta titulo="Nueva cola" descripcion="Con «DLQ» se crea también <nombre>-dlq y la política de redrive: tras N recepciones fallidas SQS mueve el mensaje solo.">
      <form onSubmit={enviar} className="grid md:grid-cols-5 gap-3 items-end" noValidate>
        <Campo etiqueta="Nombre" error={error?.campo("nombre")} ayuda="Prefijo ct-">
          <input id="cola-nombre" className={claseInput} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        </Campo>
        <Campo etiqueta="Visibility (s)" error={error?.campo("visibilityTimeout")}>
          <input className={claseInput} type="number" value={f.visibilityTimeout} onChange={(e) => setF({ ...f, visibilityTimeout: Number(e.target.value) })} />
        </Campo>
        <Campo etiqueta="Retención (h)" error={error?.campo("retencionHoras")}>
          <input className={claseInput} type="number" value={f.retencionHoras} onChange={(e) => setF({ ...f, retencionHoras: Number(e.target.value) })} />
        </Campo>
        <Campo etiqueta="Intentos antes de DLQ" error={error?.campo("maxRecepciones")}>
          <input className={claseInput} type="number" disabled={!f.conDlq} value={f.maxRecepciones} onChange={(e) => setF({ ...f, maxRecepciones: Number(e.target.value) })} />
        </Campo>
        <div className="flex items-center gap-3">
          <label className="text-sm flex items-center gap-1 text-[#563B2D]">
            <input type="checkbox" checked={f.conDlq} onChange={(e) => setF({ ...f, conDlq: e.target.checked })} /> DLQ
          </label>
          <Boton submit disabled={enviando}>{enviando ? "Creando…" : "Crear"}</Boton>
        </div>
      </form>
      {error && !error.errores.length && <div className="mt-3"><AvisoError error={error} /></div>}
    </Tarjeta>
  );
}

function FormularioCambio({ cola, alGuardar, alCancelar }: { cola: Cola; alGuardar: () => void; alCancelar: () => void }) {
  const [f, setF] = useState({
    visibilityTimeout: cola.visibilityTimeout,
    retencionHoras: cola.retencionHoras,
    maxRecepciones: cola.maxRecepciones ?? undefined,
  });
  const [error, setError] = useState<ErrorApi | null>(null);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    admin.modificarCola(cola.nombre, f).then(alGuardar).catch((err) => setError(aError(err)));
  };

  return (
    <Tarjeta titulo={`Modificar ${cola.nombre}`}>
      <form onSubmit={enviar} className="grid md:grid-cols-4 gap-3 items-end" noValidate>
        <Campo etiqueta="Visibility (s)" error={error?.campo("visibilityTimeout")}>
          <input className={claseInput} type="number" value={f.visibilityTimeout} onChange={(e) => setF({ ...f, visibilityTimeout: Number(e.target.value) })} />
        </Campo>
        <Campo etiqueta="Retención (h)" error={error?.campo("retencionHoras")}>
          <input className={claseInput} type="number" value={f.retencionHoras} onChange={(e) => setF({ ...f, retencionHoras: Number(e.target.value) })} />
        </Campo>
        <Campo etiqueta="Intentos antes de DLQ" error={error?.campo("maxRecepciones")} ayuda={cola.dlq ? undefined : "Sin DLQ asociada"}>
          <input className={claseInput} type="number" disabled={!cola.dlq} value={f.maxRecepciones ?? ""} onChange={(e) => setF({ ...f, maxRecepciones: Number(e.target.value) })} />
        </Campo>
        <div className="flex gap-2">
          <Boton submit>Guardar</Boton>
          <Boton tipo="secundario" onClick={alCancelar}>Cancelar</Boton>
        </div>
      </form>
      {error && !error.errores.length && <div className="mt-3"><AvisoError error={error} /></div>}
    </Tarjeta>
  );
}

/** Envía un mensaje tal cual: con uno inválido se demuestra que el consumidor lo manda a la DLQ. */
function EnviarMensaje({ colas, alEnviar }: { colas: string[]; alEnviar: () => void }) {
  const [cola, setCola] = useState(colas[0] ?? "");
  const [cuerpo, setCuerpo] = useState('{"supermercado":"JUMBO","sku":"demo","nombre":"Mensaje inválido de prueba"}');
  const [resultado, setResultado] = useState<{ ok?: string; error?: ErrorApi } | null>(null);

  return (
    <Tarjeta
      titulo="Enviar mensaje a una cola"
      descripcion="Útil para la demo de DLQ: un JSON al que le faltan campos obligatorios es una falla definitiva y el consumidor lo envía de inmediato a la DLQ con el motivo."
    >
      <div className="grid md:grid-cols-4 gap-3 items-start">
        <select className={claseInput} value={cola} onChange={(e) => setCola(e.target.value)}>
          {colas.map((c) => <option key={c}>{c}</option>)}
        </select>
        <textarea className={`${claseInput} md:col-span-2 font-mono text-xs`} rows={3} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} />
        <Boton
          onClick={() =>
            admin.enviarMensaje(cola, cuerpo)
              .then((r) => { setResultado({ ok: `Enviado (messageId ${r.messageId})` }); alEnviar(); })
              .catch((e) => setResultado({ error: aError(e) }))
          }
        >
          Enviar
        </Boton>
      </div>
      {resultado?.ok && <div className="mt-3"><Aviso tipo="exito">{resultado.ok}</Aviso></div>}
      {resultado?.error && <div className="mt-3"><AvisoError error={resultado.error} /></div>}
    </Tarjeta>
  );
}
