"use client";

import { useState } from "react";
import type { Par, PuntoSerie } from "@/lib/dashboard";

// Gráficos del dashboard en SVG/HTML plano: una sola serie por gráfico (un solo tono, sin leyenda), marcas finas,
// rejilla tenue, tooltip al pasar el mouse y vista de tabla para accesibilidad.

const TINTA = "#563B2D";
const MARCA = "#A46C54";
const REJILLA = "#D1C9C5";

const hora = (iso: string) =>
  new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" }).format(new Date(iso));

/** Eventos por minuto: barras con la línea del umbral de pico. */
export function SerieEventos({ serie, umbral }: { serie: PuntoSerie[]; umbral: number }) {
  const [activo, setActivo] = useState<number | null>(null);
  const ancho = 720;
  const alto = 220;
  const margen = { izq: 40, der: 8, sup: 12, inf: 24 };
  const maximo = Math.max(10, umbral * 1.1, ...serie.map((p) => p.total));
  const escalaY = (v: number) => margen.sup + (alto - margen.sup - margen.inf) * (1 - v / maximo);
  const paso = (ancho - margen.izq - margen.der) / Math.max(serie.length, 1);
  const anchoBarra = Math.max(2, paso - 2);
  const marcas = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maximo * f));
  const punto = activo !== null ? serie[activo] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full h-auto" role="img" aria-label="Eventos por minuto, últimos 30 minutos">
        {marcas.map((m) => (
          <g key={m}>
            <line x1={margen.izq} x2={ancho - margen.der} y1={escalaY(m)} y2={escalaY(m)} stroke={REJILLA} strokeWidth={1} opacity={0.6} />
            <text x={margen.izq - 6} y={escalaY(m) + 4} textAnchor="end" fontSize={10} fill={TINTA} opacity={0.6}>
              {m}
            </text>
          </g>
        ))}
        {serie.map((p, i) => {
          const y = escalaY(p.total);
          const h = Math.max(0, alto - margen.inf - y);
          const x = margen.izq + i * paso + 1;
          return (
            <g key={p.minuto} onMouseEnter={() => setActivo(i)} onMouseLeave={() => setActivo(null)}>
              {/* Zona de hover más grande que la barra */}
              <rect x={x - 1} y={margen.sup} width={paso} height={alto - margen.sup - margen.inf} fill="transparent" />
              <path
                d={h > 0 ? barra(x, y, anchoBarra, h, Math.min(4, anchoBarra / 2, h)) : ""}
                fill={MARCA}
                opacity={activo === null || activo === i ? 1 : 0.45}
              />
              {i % 5 === 0 && (
                <text x={x + anchoBarra / 2} y={alto - 6} textAnchor="middle" fontSize={10} fill={TINTA} opacity={0.6}>
                  {hora(p.minuto)}
                </text>
              )}
            </g>
          );
        })}
        <line x1={margen.izq} x2={ancho - margen.der} y1={escalaY(umbral)} y2={escalaY(umbral)} stroke={TINTA} strokeDasharray="4 4" strokeWidth={1.5} />
        <text x={ancho - margen.der} y={escalaY(umbral) - 4} textAnchor="end" fontSize={10} fill={TINTA}>
          umbral de pico: {umbral}/min
        </text>
      </svg>
      {punto && (
        <div className="absolute top-2 left-12 bg-white border border-[#D1C9C5] rounded-xl shadow px-3 py-2 text-xs text-[#563B2D] pointer-events-none">
          <p className="font-semibold">
            {hora(punto.minuto)} · {punto.total} eventos
          </p>
          {Object.entries(punto.porTipo).map(([t, n]) => (
            <p key={t} className="text-[#563B2D]/70">
              {t}: {n}
            </p>
          ))}
        </div>
      )}
      <details className="mt-2 text-xs text-[#563B2D]/70">
        <summary className="cursor-pointer">Ver como tabla</summary>
        <table className="mt-2 w-full">
          <tbody>
            {serie.filter((p) => p.total > 0).map((p) => (
              <tr key={p.minuto} className="border-t border-[#D1C9C5]/50">
                <td className="py-1">{hora(p.minuto)}</td>
                <td className="py-1 text-right">{p.total}</td>
                <td className="py-1 pl-3">{Object.entries(p.porTipo).map(([t, n]) => `${t} ${n}`).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Barra con el extremo superior redondeado y la base recta sobre el eje. */
function barra(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/** Ranking como barras horizontales (magnitud de una sola serie). */
export function Ranking({ titulo, pares, vacio }: { titulo: string; pares: Par[]; vacio: string }) {
  const max = Math.max(1, ...pares.map((p) => p.cantidad));
  return (
    <div>
      <h3 className="text-sm font-bold text-[#563B2D] mb-2">{titulo}</h3>
      {pares.length === 0 ? (
        <p className="text-xs text-[#563B2D]/50">{vacio}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {pares.map((p) => (
            <li key={p.clave} className="text-xs text-[#563B2D]" title={`${p.clave}: ${p.cantidad}`}>
              <div className="flex justify-between gap-2">
                <span className="truncate">{p.clave}</span>
                <span className="font-semibold tabular-nums">{p.cantidad}</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#D1C9C5]/40 mt-0.5">
                <div className="h-1.5 rounded-full" style={{ width: `${(p.cantidad / max) * 100}%`, background: MARCA }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
