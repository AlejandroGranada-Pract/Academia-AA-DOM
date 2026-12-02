"use client";

import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { useChartTheme } from "./useChartTheme";

export type SemanaRow = {
  semana: string;
  lecciones: number;
  examenes: number;
  minutos: number;
};

const AZUL = "#76B8E0";
const DORADO = "#BE9B60";
const GRIS = "#8a8f98";

// Actividad semanal de una persona: lecciones completadas y exámenes enviados
// (barras, eje izquierdo) y minutos en exámenes (línea, eje derecho).
export function ActividadSemanalChart({ data }: { data: SemanaRow[] }) {
  const t = useChartTheme();
  const vacia = data.every((d) => d.lecciones + d.examenes + d.minutos === 0);
  if (vacia) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Sin actividad en las últimas {data.length} semanas.
      </p>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid vertical={false} stroke={t.grid} />
        <XAxis
          dataKey="semana"
          fontSize={11}
          stroke={t.axis}
          tick={{ fill: t.tick }}
          tickLine={false}
          interval="preserveStartEnd"
        />
        <YAxis
          yAxisId="n"
          allowDecimals={false}
          fontSize={11}
          stroke={t.axis}
          tick={{ fill: t.tick }}
          tickLine={false}
        />
        <YAxis
          yAxisId="min"
          orientation="right"
          allowDecimals={false}
          fontSize={11}
          stroke={t.axis}
          tick={{ fill: t.tick }}
          tickLine={false}
          unit=" min"
          width={56}
        />
        <Tooltip
          cursor={{ fill: t.grid }}
          labelFormatter={(l) => `Semana del ${l}`}
          contentStyle={{
            borderRadius: 12,
            border: `1px solid ${t.tooltipBorder}`,
            background: t.tooltipBg,
            color: t.text,
            fontSize: 12,
          }}
          labelStyle={{ color: t.text }}
          itemStyle={{ color: t.text }}
        />
        <Legend wrapperStyle={{ fontSize: 12, color: t.tick }} iconSize={10} />
        <Bar yAxisId="n" dataKey="lecciones" name="Lecciones" stackId="a" fill={AZUL} maxBarSize={28} />
        <Bar
          yAxisId="n"
          dataKey="examenes"
          name="Exámenes"
          stackId="a"
          fill={DORADO}
          radius={[4, 4, 0, 0]}
          maxBarSize={28}
        />
        <Line
          yAxisId="min"
          dataKey="minutos"
          name="Min. en exámenes"
          type="monotone"
          stroke={GRIS}
          strokeWidth={2}
          dot={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
