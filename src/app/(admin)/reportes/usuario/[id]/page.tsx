import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock,
  Download,
  ExternalLink,
  Flame,
  Footprints,
  GraduationCap,
  Lock,
  PlayCircle,
  ShieldAlert,
  Star,
  Target,
  Timer,
  Trophy,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { getStaff } from "@/lib/staff";
import {
  canViewDesempeno,
  getDesempenoUsuario,
  type CursoDesempeno,
  type ExamenDesempeno,
  type IntentoExamen,
} from "@/lib/desempeno";
import { ActividadSemanalChart } from "@/components/admin/charts/ActividadSemanalChart";

export const dynamic = "force-dynamic";

const COMPANY_LABEL: Record<string, string> = {
  AMBIENTE_AZUL: "Ambiente Azul",
  DOM_DESIGN: "DOM Design",
  AMBAS: "AA | DOM",
};
const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Administrador",
  AREA_LEADER: "Líder de área",
  EMPLOYEE: "Empleado",
  EXTERNAL: "Externo",
};
const ORIGEN_LABEL: Record<CursoDesempeno["origen"], string> = {
  induccion: "Inducción",
  grupo: "Por grupo",
  asignado: "Asignado",
};
const BADGE_ICONS: Record<string, LucideIcon> = {
  Footprints,
  CheckCircle2,
  Star,
  GraduationCap,
  Flame,
  Trophy,
};

function fecha(iso: string | null, conHora = false): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(conHora ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function duracion(sec: number | null): string {
  if (sec == null) return "—";
  if (sec < 60) return `${Math.round(sec)} s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export default async function DesempenoUsuarioPage({
  params,
}: {
  params: { id: string };
}) {
  const staff = await getStaff();
  if (!staff) redirect("/");
  if (!(await canViewDesempeno(staff, params.id))) notFound();

  const d = await getDesempenoUsuario(params.id);
  if (!d) notFound();
  const { user: u, resumen: r } = d;
  const esAdmin = staff.role === "SUPER_ADMIN";
  const volver = esAdmin ? "/reportes" : "/mi-equipo";

  const alerta =
    r.diasSinActividad == null
      ? "Nunca ha entrado a un curso"
      : r.diasSinActividad >= 14
        ? `Sin actividad hace ${r.diasSinActividad} días`
        : null;

  return (
    <div>
      <Link
        href={volver}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {esAdmin ? "Volver a Reportes" : "Volver a Mi Equipo"}
      </Link>

      <Header
        title={u.name}
        subtitle={[
          u.email,
          ROLE_LABEL[u.role] ?? u.role,
          u.area,
          COMPANY_LABEL[u.company] ?? u.company,
        ]
          .filter(Boolean)
          .join(" · ")}
      />

      {/* Ficha */}
      <div className="-mt-2 mb-5 flex flex-wrap items-center gap-2 text-xs">
        {u.grupos.map((g) => (
          <span key={g} className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
            {g}
          </span>
        ))}
        <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
          En la academia desde {fecha(u.createdAt)}
        </span>
        {!u.active && (
          <span className="rounded-full bg-destructive/10 px-2.5 py-1 font-semibold text-destructive">
            Usuario inactivo
          </span>
        )}
        {alerta && (
          <span className="rounded-full bg-warning/15 px-2.5 py-1 font-semibold text-warning">
            {alerta}
          </span>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi icon={Target} label="Avance promedio" value={`${r.avancePromedio}%`} accent />
        <Kpi
          icon={BookOpen}
          label="Cursos completados"
          value={`${r.completados}/${r.cursosElegibles}`}
          sub={`${r.enProgreso} en progreso · ${r.sinIniciar} sin iniciar`}
        />
        <Kpi
          icon={GraduationCap}
          label="Promedio exámenes"
          value={r.examenPromedio != null ? `${r.examenPromedio}%` : "—"}
          sub={`${r.examenesAprobados}/${r.examenesPresentados} aprobados`}
        />
        <Kpi
          icon={Star}
          label="Aprobó al 1er intento"
          value={r.aprobacionPrimerIntento != null ? `${r.aprobacionPrimerIntento}%` : "—"}
        />
        <Kpi icon={Timer} label="Tiempo en exámenes" value={duracion(r.tiempoTotalSec)} />
        <Kpi
          icon={CalendarClock}
          label="Última actividad"
          value={r.diasSinActividad == null ? "—" : r.diasSinActividad === 0 ? "Hoy" : `Hace ${r.diasSinActividad} d`}
          sub={`${r.diasActivos30} días activos (30 d)`}
          danger={r.diasSinActividad == null || r.diasSinActividad >= 14}
        />
        <Kpi icon={Award} label="Certificados" value={r.certificados} accent />
        <Kpi
          icon={ShieldAlert}
          label="Integridad"
          value={r.salidasPestana + r.abandonos === 0 ? "OK" : r.salidasPestana + r.abandonos}
          sub={`${r.salidasPestana} salidas · ${r.abandonos} abandonos`}
          danger={r.salidasPestana + r.abandonos > 0}
        />
      </div>

      {/* Actividad + insignias */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel titulo="Actividad semanal (últimos 6 meses)" className="lg:col-span-2">
          <ActividadSemanalChart data={d.actividad} />
        </Panel>
        <Panel titulo="Insignias">
          <ul className="grid grid-cols-2 gap-2">
            {d.insignias.map((b) => {
              const Icon = BADGE_ICONS[b.icon] ?? Trophy;
              const ok = !!b.earnedAt;
              return (
                <li
                  key={b.key}
                  title={b.description}
                  className={`rounded-xl border p-2.5 text-xs ${ok ? "bg-gold/10 border-gold/40" : "opacity-55"}`}
                >
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    {ok ? <Icon className="h-4 w-4 text-gold" /> : <Lock className="h-4 w-4 text-muted-foreground" />}
                    {b.title}
                  </span>
                  <span className="mt-0.5 block text-muted-foreground">
                    {ok ? fecha(b.earnedAt) : "Pendiente"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      {/* Avance por curso → módulo → lección / examen */}
      <Panel titulo="Avance por curso" className="mt-6">
        {d.cursos.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tiene cursos disponibles.</p>
        ) : (
          <ul className="space-y-2">
            {d.cursos.map((c) => (
              <CursoItem key={c.id} c={c} />
            ))}
          </ul>
        )}
      </Panel>

      {/* Historial de exámenes */}
      <Panel titulo="Historial de exámenes" className="mt-6">
        <HistorialExamenes cursos={d.cursos} />
      </Panel>

      {/* Certificados */}
      <Panel titulo="Certificados" className="mt-6">
        {d.cursos.every((c) => !c.certificado) ? (
          <p className="text-sm text-muted-foreground">Aún no tiene certificados.</p>
        ) : (
          <ul className="space-y-2">
            {d.cursos
              .filter((c) => c.certificado)
              .map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border bg-card px-3 py-2 text-sm"
                >
                  <Award className="h-4 w-4 shrink-0 text-gold" />
                  <span className="min-w-[180px] flex-1 font-medium text-foreground">{c.title}</span>
                  <span className="text-xs text-muted-foreground">{fecha(c.certificado!.issuedAt)}</span>
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{c.certificado!.code}</code>
                  <Link
                    href={`/verificar/${c.certificado!.code}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    Verificar <ExternalLink className="h-3 w-3" />
                  </Link>
                  {esAdmin && (
                    <a
                      href={`/api/certificados/${c.certificado!.id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      PDF <Download className="h-3 w-3" />
                    </a>
                  )}
                </li>
              ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------

function EstadoIcon({ estado }: { estado: "completado" | "progreso" | "sin_iniciar" }) {
  if (estado === "completado") return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />;
  if (estado === "progreso") return <Clock className="h-4 w-4 shrink-0 text-primary" />;
  return <CircleDashed className="h-4 w-4 shrink-0 text-muted-foreground" />;
}

function CursoItem({ c }: { c: CursoDesempeno }) {
  return (
    <li className="overflow-hidden rounded-xl border bg-card">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-sm hover:bg-muted/30">
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
          <EstadoIcon estado={c.estado} />
          <span className="min-w-[200px] flex-1 font-medium text-foreground">
            {c.title}
            <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {ORIGEN_LABEL[c.origen]}
            </span>
          </span>
          <Barra pct={c.pct} />
          <span className="w-24 text-xs text-muted-foreground">
            Examen: {c.examenPromedio != null ? `${c.examenPromedio}%` : "—"}
          </span>
          <span className="w-20 text-xs text-muted-foreground" title="Tiempo en exámenes">
            {duracion(c.tiempoSec)}
          </span>
          <span className="w-28 text-xs text-muted-foreground">
            {c.ultimaActividad ? `Últ. ${fecha(c.ultimaActividad)}` : "Sin iniciar"}
          </span>
        </summary>
        <div className="space-y-3 border-t bg-muted/15 px-3 py-3">
          <p className="text-xs text-muted-foreground">
            Empezó: {fecha(c.inicio)} · Aprueba con {c.passingScore}%
            {c.certificado && <> · Certificado el {fecha(c.certificado.issuedAt)}</>}
          </p>
          {c.modulos.map((m, mi) => (
            <div key={m.id} className="rounded-lg border bg-card">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 text-sm">
                <span className="text-xs font-semibold text-muted-foreground">M{mi + 1}</span>
                <span className="min-w-[160px] flex-1 font-medium text-foreground">{m.title}</span>
                <span className="text-xs text-muted-foreground">
                  {m.leccionesCompletadas}/{m.totalLecciones} lecciones
                </span>
                <Barra pct={m.pct} />
              </div>
              <ul className="divide-y text-xs">
                {m.lecciones.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 pl-8">
                    <EstadoIcon
                      estado={
                        l.status === "COMPLETED" ? "completado" : l.status === "IN_PROGRESS" ? "progreso" : "sin_iniciar"
                      }
                    />
                    <span className="min-w-[160px] flex-1 text-foreground">{l.title}</span>
                    {l.videos.map((v, i) => (
                      <span
                        key={i}
                        title={v.url}
                        className={`inline-flex items-center gap-1 ${v.pct >= 90 ? "text-success" : "text-muted-foreground"}`}
                      >
                        <PlayCircle className="h-3.5 w-3.5" /> {v.pct}%
                      </span>
                    ))}
                    <span className="w-16 text-muted-foreground">
                      {l.durationMin ? `${l.durationMin} min` : ""}
                    </span>
                    <span className="w-24 text-muted-foreground">{fecha(l.completedAt)}</span>
                  </li>
                ))}
                {m.examenes.map((e) => (
                  <ExamenFila key={e.id} e={e} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </li>
  );
}

function ExamenFila({ e }: { e: ExamenDesempeno }) {
  const estado = e.aprobado ? "completado" : e.intentosUsados > 0 ? "progreso" : "sin_iniciar";
  const agotado = !e.aprobado && e.intentosUsados >= e.maxAttempts;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-0.5 bg-gold/5 px-3 py-1.5 pl-8">
      {agotado ? <XCircle className="h-4 w-4 shrink-0 text-destructive" /> : <EstadoIcon estado={estado} />}
      <span className="min-w-[160px] flex-1 font-medium text-foreground">{e.title}</span>
      <span className="text-muted-foreground">
        Intentos {e.intentosUsados}/{e.maxAttempts}
      </span>
      <span
        className={`w-28 font-semibold ${
          e.mejor == null ? "text-muted-foreground" : e.aprobado ? "text-success" : "text-destructive"
        }`}
      >
        {e.mejor != null ? `Mejor ${e.mejor}%` : "Sin presentar"}
      </span>
      <span className="w-24 text-muted-foreground">
        {agotado ? <b className="text-destructive">Sin intentos</b> : e.aprobado ? `Aprobó en el ${e.intentoAprobado}.º` : ""}
      </span>
    </li>
  );
}

function HistorialExamenes({ cursos }: { cursos: CursoDesempeno[] }) {
  const filas: { curso: string; examen: ExamenDesempeno; a: IntentoExamen }[] = [];
  for (const c of cursos)
    for (const m of c.modulos)
      for (const e of m.examenes) for (const a of e.intentos) filas.push({ curso: c.title, examen: e, a });
  filas.sort((x, y) => y.a.startedAt.localeCompare(x.a.startedAt));

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Aún no ha presentado exámenes.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Fecha</th>
            <th className="py-2 pr-4 font-medium">Examen</th>
            <th className="py-2 pr-4 font-medium">Intento</th>
            <th className="py-2 pr-4 font-medium">Puntaje</th>
            <th className="py-2 pr-4 font-medium">Resultado</th>
            <th className="py-2 pr-4 font-medium">Duración</th>
            <th className="py-2 font-medium">Integridad</th>
          </tr>
        </thead>
        <tbody>
          {filas.map(({ curso, examen, a }) => (
            <tr key={a.id} className="border-b last:border-0">
              <td className="whitespace-nowrap py-2 pr-4 text-muted-foreground">{fecha(a.startedAt, true)}</td>
              <td className="py-2 pr-4">
                <span className="block font-medium text-foreground">{examen.title}</span>
                <span className="block text-xs text-muted-foreground">{curso}</span>
              </td>
              <td className="py-2 pr-4 tabular-nums text-muted-foreground">
                {a.numero}/{examen.maxAttempts}
              </td>
              <td className="py-2 pr-4 tabular-nums font-semibold text-foreground">
                {a.score != null ? `${a.score}%` : "—"}
              </td>
              <td className="py-2 pr-4">
                <ResultadoChip a={a} />
              </td>
              <td className="py-2 pr-4 text-muted-foreground">{duracion(a.duracionSec)}</td>
              <td className="py-2 text-xs">
                {a.tabSwitches > 0 ? (
                  <span className="rounded-full bg-destructive/15 px-2 py-0.5 font-semibold text-destructive">
                    {a.tabSwitches} {a.tabSwitches === 1 ? "salida" : "salidas"} · {duracion(a.awaySeconds)} fuera
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultadoChip({ a }: { a: IntentoExamen }) {
  const [cls, txt] =
    a.status === "IN_PROGRESS"
      ? ["bg-muted text-muted-foreground", "En curso"]
      : a.status === "ABANDONED"
        ? ["bg-warning/20 text-warning", "Abandonado"]
        : a.passed
          ? ["bg-success/15 text-success", "Aprobado"]
          : ["bg-destructive/15 text-destructive", "No aprobado"];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{txt}</span>;
}

function Barra({ pct }: { pct: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
        <span
          className={`block h-full rounded-full ${pct >= 100 ? "bg-gold" : "bg-primary"}`}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="w-9 text-xs font-semibold tabular-nums text-foreground">{pct}%</span>
    </span>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  sub,
  accent,
  danger,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
  danger?: boolean;
}) {
  const color = danger ? "text-destructive" : accent ? "text-gold" : "text-primary";
  return (
    <div className="rounded-2xl border border-white/60 dark:border-border bg-white/70 dark:bg-card p-4 shadow-[0_10px_40px_-12px_rgba(31,31,31,0.12)] backdrop-blur-sm">
      <Icon className={`h-5 w-5 ${color}`} />
      <p className="mt-2 text-xl font-bold text-foreground">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground/80">{sub}</p>}
    </div>
  );
}

function Panel({
  titulo,
  children,
  className = "",
}: {
  titulo: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-white/60 dark:border-border bg-white/70 dark:bg-card p-5 shadow-[0_10px_40px_-12px_rgba(31,31,31,0.12)] backdrop-blur-sm ${className}`}
    >
      <h3 className="mb-4 flex items-center gap-2 text-lg text-foreground">
        <span className="h-4 w-1 rounded-full bg-gold" />
        {titulo}
      </h3>
      {children}
    </div>
  );
}
