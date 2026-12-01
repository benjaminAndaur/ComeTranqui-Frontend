"use client";

import { useState, type FormEvent } from "react";
import { admin, ErrorApi } from "@/lib/ingenieria";
import { Aviso, AvisoError, Boton, Campo, Insignia, Tarjeta, aError, claseInput, useRecurso } from "./ui";

/**
 * Streams de Kinesis: crear, resharding (cambiar shards) y retención. Cada shard acepta 1 MB/s o 1000 registros/s
 * de escritura y 2 MB/s de lectura; más shards = más paralelismo y más costo por hora.
 */
export default function StreamsTab() {
  const streams = useRecurso(admin.streams);
  const [aviso, setAviso] = useState<{ mensaje: string; error?: ErrorApi } | null>(null);
  const [nuevo, setNuevo] = useState({ nombre: "ct-", shards: 1 });
  const [errorNuevo, setErrorNuevo] = useState<ErrorApi | null>(null);

  const accion = (p: Promise<unknown>, mensaje: string) =>
    p.then(() => {
      setAviso({ mensaje });
      streams.recargar();
    }).catch((e) => setAviso({ mensaje: "", error: aError(e) }));

  const crear = (e: FormEvent) => {
    e.preventDefault();
    setErrorNuevo(null);
    admin.crearStream(nuevo)
      .then((s) => { setAviso({ mensaje: `Stream ${s.nombre} en creación (${s.estado})` }); streams.recargar(); })
      .catch((err) => setErrorNuevo(aError(err)));
  };

  return (
    <div className="flex flex-col gap-6">
      <Tarjeta
        titulo="Streams de Kinesis"
        descripcion="La clave de partición es el usuario: sus eventos caen en el mismo shard y conservan el orden. Cambiar shards es un resharding uniforme (el stream pasa a UPDATING unos minutos; los shards padre se leen hasta el final antes de los hijos)."
        acciones={<Boton tipo="secundario" onClick={streams.recargar}>Actualizar</Boton>}
      >
        {aviso && <div className="mb-4">{aviso.error ? <AvisoError error={aviso.error} /> : <Aviso tipo="exito">{aviso.mensaje}</Aviso>}</div>}
        <AvisoError error={streams.error} />
        <div className="grid md:grid-cols-2 gap-3">
          {streams.datos?.map((s) => (
            <div key={s.nombre} className="border border-[#D1C9C5]/60 rounded-xl p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-semibold text-[#563B2D]">{s.nombre}</span>
                <Insignia color={s.estado === "ACTIVE" ? "verde" : "ambar"}>{s.estado}</Insignia>
                {s.protegido && <Insignia>dashboard</Insignia>}
              </div>
              <p className="text-sm text-[#563B2D]/70">
                {s.modo} · {s.shardsAbiertos} shard(s) abiertos · retención {s.retencionHoras} h
              </p>
              <p className="text-xs text-[#563B2D]/50">
                Capacidad de escritura: {s.shardsAbiertos} MB/s · {s.shardsAbiertos * 1000} registros/s
              </p>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4].filter((n) => n !== s.shardsAbiertos).map((n) => (
                  <Boton key={n} tipo="secundario" disabled={s.estado !== "ACTIVE"} onClick={() => accion(admin.modificarStream(s.nombre, { shards: n }), `Resharding de ${s.nombre} a ${n} shard(s) iniciado`)}>
                    {n} shard{n > 1 ? "s" : ""}
                  </Boton>
                ))}
                <Boton tipo="secundario" disabled={s.estado !== "ACTIVE"} onClick={() => accion(admin.modificarStream(s.nombre, { retencionHoras: s.retencionHoras === 24 ? 48 : 24 }), "Retención actualizada")}>
                  Retención {s.retencionHoras === 24 ? "48" : "24"} h
                </Boton>
                {!s.protegido && (
                  <Boton tipo="peligro" onClick={() => confirm(`¿Eliminar ${s.nombre}?`) && accion(admin.eliminarStream(s.nombre), `${s.nombre} eliminado`)}>
                    Eliminar
                  </Boton>
                )}
              </div>
            </div>
          ))}
        </div>
      </Tarjeta>
      <Tarjeta titulo="Nuevo stream" descripcion="Modo aprovisionado: se paga por shard-hora aunque no haya tráfico.">
        <form onSubmit={crear} className="grid md:grid-cols-3 gap-3 items-end" noValidate>
          <Campo etiqueta="Nombre" error={errorNuevo?.campo("nombre")} ayuda="Prefijo ct-">
            <input className={claseInput} value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
          </Campo>
          <Campo etiqueta="Shards" error={errorNuevo?.campo("shards")}>
            <input className={claseInput} type="number" min={1} max={4} value={nuevo.shards} onChange={(e) => setNuevo({ ...nuevo, shards: Number(e.target.value) })} />
          </Campo>
          <Boton submit>Crear</Boton>
        </form>
        {errorNuevo && !errorNuevo.errores.length && <div className="mt-3"><AvisoError error={errorNuevo} /></div>}
      </Tarjeta>
    </div>
  );
}
