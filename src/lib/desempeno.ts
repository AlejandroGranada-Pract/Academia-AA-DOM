import { prisma } from "@/lib/db";
import { visibleCoursesWhere } from "@/lib/courses";
import { BADGES } from "@/lib/badges";
import type { Staff } from "@/lib/staff";

// ============================================================================
// Panel de DESEMPEÑO de un usuario: todo lo que hizo en la academia, curso por
// curso, módulo por módulo, con historial de exámenes, actividad en el tiempo,
// certificados e insignias. Lo ve el admin (todos) y el líder (su equipo).
// ============================================================================

// ¿Este staff puede ver el desempeño de este usuario?
// Admin: a todos. Líder: solo a miembros de los grupos que lidera (y a sí mismo).
export async function canViewDesempeno(staff: Staff, userId: string): Promise<boolean> {
  if (staff.role === "SUPER_ADMIN") return true;
  if (staff.id === userId) return true;
  if (staff.ledGroupIds.length === 0) return false;
  const u = await prisma.user.findFirst({
    where: { id: userId, grupos: { some: { id: { in: staff.ledGroupIds } } } },
    select: { id: true },
  });
  return !!u;
}

export type IntentoExamen = {
  id: string;
  numero: number; // 1..n en orden cronológico
  status: "IN_PROGRESS" | "COMPLETED" | "ABANDONED";
  score: number | null; // null si no se envió
  passed: boolean;
  tabSwitches: number;
  awaySeconds: number;
  startedAt: string;
  completedAt: string | null;
  duracionSec: number | null;
};

export type ExamenDesempeno = {
  id: string;
  title: string;
  passingScore: number;
  maxAttempts: number;
  mejor: number | null;
  aprobado: boolean;
  intentosUsados: number;
  intentoAprobado: number | null; // en qué intento aprobó
  intentos: IntentoExamen[];
};

export type LeccionDesempeno = {
  id: string;
  title: string;
  status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
  timeSpentSec: number;
  durationMin: number | null;
  completedAt: string | null;
  videos: { url: string; pct: number }[];
};

export type ModuloDesempeno = {
  id: string;
  title: string;
  pct: number;
  leccionesCompletadas: number;
  totalLecciones: number;
  lecciones: LeccionDesempeno[];
  examenes: ExamenDesempeno[];
};

export type CursoDesempeno = {
  id: string;
  title: string;
  category: string;
  company: string;
  passingScore: number;
  pct: number;
  estado: "completado" | "progreso" | "sin_iniciar";
  origen: "induccion" | "grupo" | "asignado";
  tiempoSec: number; // tiempo en exámenes (las lecciones no registran tiempo)
  examenPromedio: number | null;
  inicio: string | null;
  ultimaActividad: string | null;
  certificado: { id: string; code: string; issuedAt: string } | null;
  modulos: ModuloDesempeno[];
};

export type SemanaActividad = {
  semana: string; // etiqueta corta "3 nov"
  inicio: string; // ISO lunes
  lecciones: number;
  examenes: number;
  minutos: number;
};

export type DesempenoUsuario = {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    company: string;
    area: string | null;
    active: boolean;
    createdAt: string;
    grupos: string[];
  };
  resumen: {
    cursosElegibles: number;
    completados: number;
    enProgreso: number;
    sinIniciar: number;
    avancePromedio: number;
    examenPromedio: number | null;
    examenesPresentados: number;
    examenesAprobados: number;
    aprobacionPrimerIntento: number | null; // % de exámenes aprobados al 1er intento
    tiempoTotalSec: number;
    leccionesCompletadas: number;
    certificados: number;
    salidasPestana: number;
    abandonos: number;
    ultimaActividad: string | null;
    diasSinActividad: number | null;
    diasActivos30: number;
  };
  cursos: CursoDesempeno[];
  actividad: SemanaActividad[];
  insignias: { key: string; title: string; description: string; icon: string; earnedAt: string | null }[];
};

const DIA_MS = 86_400_000;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// Lunes (00:00 hora Colombia, UTC-5) de la semana de una fecha.
function lunesDe(d: Date): Date {
  const local = new Date(d.getTime() - 5 * 3600_000);
  const dia = (local.getUTCDay() + 6) % 7; // 0 = lunes
  const l = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dia));
  return new Date(l.getTime() + 5 * 3600_000);
}

function diaClave(d: Date): string {
  return new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export async function getDesempenoUsuario(
  userId: string,
  semanas = 26,
): Promise<DesempenoUsuario | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      company: true,
      area: true,
      active: true,
      createdAt: true,
      grupos: { select: { id: true, name: true } },
      gruposLiderados: { select: { id: true } },
      assignments: { select: { courseId: true } },
    },
  });
  if (!u) return null;

  const grupoIds = Array.from(
    new Set([...u.grupos.map((g) => g.id), ...u.gruposLiderados.map((g) => g.id)]),
  );
  const assignedIds = new Set(u.assignments.map((a) => a.courseId));

  // Cursos que ve este usuario (misma regla que la academia). Para un admin
  // medido se usa la regla de empleado: el admin "ve" todo pero no está obligado.
  const where = visibleCoursesWhere({
    role: u.role === "SUPER_ADMIN" ? "EMPLOYEE" : u.role,
    grupoIds,
    assignedCourseIds: Array.from(assignedIds),
  });

  const [cursos, progresos, intentos, certs, videos, badges] = await Promise.all([
    prisma.course.findMany({
      where,
      orderBy: { title: "asc" },
      select: {
        id: true,
        title: true,
        category: true,
        company: true,
        passingScore: true,
        grupos: { select: { id: true } },
        modules: {
          orderBy: { order: "asc" },
          select: {
            id: true,
            title: true,
            lessons: {
              orderBy: { order: "asc" },
              select: { id: true, title: true, durationMin: true },
            },
            exams: {
              orderBy: { order: "asc" },
              select: { id: true, title: true, passingScore: true, maxAttempts: true },
            },
          },
        },
      },
    }),
    prisma.userProgress.findMany({
      where: { userId },
      select: {
        lessonId: true,
        status: true,
        timeSpentSec: true,
        startedAt: true,
        completedAt: true,
      },
    }),
    prisma.examAttempt.findMany({
      where: { userId },
      orderBy: { startedAt: "asc" },
      select: {
        id: true,
        examId: true,
        status: true,
        score: true,
        passed: true,
        tabSwitches: true,
        awaySeconds: true,
        startedAt: true,
        completedAt: true,
      },
    }),
    prisma.certificate.findMany({
      where: { userId },
      select: { id: true, courseId: true, code: true, issuedAt: true },
    }),
    prisma.videoView.findMany({
      where: { userId },
      select: { lessonId: true, url: true, pct: true, updatedAt: true },
    }),
    prisma.userBadge.findMany({ where: { userId }, select: { key: true, earnedAt: true } }),
  ]);

  const progByLesson = new Map(progresos.map((p) => [p.lessonId, p]));
  const certByCourse = new Map(certs.map((c) => [c.courseId, c]));
  const videosByLesson = new Map<string, { url: string; pct: number }[]>();
  for (const v of videos) {
    const arr = videosByLesson.get(v.lessonId) ?? [];
    arr.push({ url: v.url, pct: v.pct });
    videosByLesson.set(v.lessonId, arr);
  }
  const intentosByExam = new Map<string, typeof intentos>();
  for (const a of intentos) {
    const arr = intentosByExam.get(a.examId) ?? [];
    arr.push(a);
    intentosByExam.set(a.examId, arr);
  }

  const grupoSet = new Set(grupoIds);
  let examenesPresentados = 0;
  let examenesAprobados = 0;
  let aprobadosPrimer = 0;
  const mejoresGlobal: number[] = [];

  const cursosOut: CursoDesempeno[] = cursos.map((c) => {
    let tiempoSec = 0;
    let inicio: number | null = null;
    let ultima: number | null = null;
    const marcar = (d: Date | null | undefined) => {
      if (!d) return;
      const t = d.getTime();
      if (inicio == null || t < inicio) inicio = t;
      if (ultima == null || t > ultima) ultima = t;
    };
    let totalItems = 0;
    let doneItems = 0;
    const mejoresCurso: number[] = [];

    const modulos: ModuloDesempeno[] = c.modules.map((m) => {
      const lecciones: LeccionDesempeno[] = m.lessons.map((l) => {
        const p = progByLesson.get(l.id);
        if (p) {
          tiempoSec += p.timeSpentSec;
          marcar(p.startedAt);
          marcar(p.completedAt);
        }
        return {
          id: l.id,
          title: l.title,
          status: p?.status ?? "NOT_STARTED",
          timeSpentSec: p?.timeSpentSec ?? 0,
          durationMin: l.durationMin,
          completedAt: iso(p?.completedAt),
          videos: videosByLesson.get(l.id) ?? [],
        };
      });

      const examenes: ExamenDesempeno[] = m.exams.map((e) => {
        const arr = intentosByExam.get(e.id) ?? [];
        const enviados = arr.filter((a) => a.status === "COMPLETED");
        const mejor = enviados.length ? Math.max(...enviados.map((a) => a.score)) : null;
        const idxAprobado = arr.findIndex((a) => a.passed);
        const aprobado = idxAprobado >= 0;
        for (const a of arr) {
          marcar(a.startedAt);
          marcar(a.completedAt);
          if (a.completedAt) tiempoSec += Math.max(0, (a.completedAt.getTime() - a.startedAt.getTime()) / 1000);
        }
        if (enviados.length) {
          examenesPresentados += 1;
          mejoresCurso.push(mejor!);
          mejoresGlobal.push(mejor!);
        }
        if (aprobado) {
          examenesAprobados += 1;
          if (idxAprobado === 0) aprobadosPrimer += 1;
        }
        return {
          id: e.id,
          title: e.title,
          passingScore: e.passingScore,
          maxAttempts: e.maxAttempts,
          mejor: mejor != null ? Math.round(mejor) : null,
          aprobado,
          intentosUsados: arr.length,
          intentoAprobado: aprobado ? idxAprobado + 1 : null,
          intentos: arr.map((a, i) => ({
            id: a.id,
            numero: i + 1,
            status: a.status,
            score: a.status === "COMPLETED" ? Math.round(a.score) : null,
            passed: a.passed,
            tabSwitches: a.tabSwitches,
            awaySeconds: a.awaySeconds,
            startedAt: a.startedAt.toISOString(),
            completedAt: iso(a.completedAt),
            duracionSec: a.completedAt
              ? Math.round((a.completedAt.getTime() - a.startedAt.getTime()) / 1000)
              : null,
          })),
        };
      });

      const leccionesCompletadas = lecciones.filter((l) => l.status === "COMPLETED").length;
      const aprobados = examenes.filter((e) => e.aprobado).length;
      const tot = lecciones.length + examenes.length;
      totalItems += tot;
      doneItems += leccionesCompletadas + aprobados;
      return {
        id: m.id,
        title: m.title,
        pct: tot ? Math.round(((leccionesCompletadas + aprobados) / tot) * 100) : 0,
        leccionesCompletadas,
        totalLecciones: lecciones.length,
        lecciones,
        examenes,
      };
    });

    const cert = certByCourse.get(c.id);
    const pct = cert ? 100 : totalItems ? Math.round((doneItems / totalItems) * 100) : 0;
    const empezado = inicio != null;
    const origen: CursoDesempeno["origen"] =
      c.category === "INDUCCION"
        ? "induccion"
        : c.grupos.some((g) => grupoSet.has(g.id))
          ? "grupo"
          : "asignado";

    return {
      id: c.id,
      title: c.title,
      category: c.category,
      company: c.company,
      passingScore: c.passingScore,
      pct,
      estado: cert ? "completado" : empezado ? "progreso" : "sin_iniciar",
      origen,
      tiempoSec: Math.round(tiempoSec),
      examenPromedio: mejoresCurso.length
        ? Math.round(mejoresCurso.reduce((s, x) => s + x, 0) / mejoresCurso.length)
        : null,
      inicio: inicio != null ? new Date(inicio).toISOString() : null,
      ultimaActividad: ultima != null ? new Date(ultima).toISOString() : null,
      certificado: cert
        ? { id: cert.id, code: cert.code, issuedAt: cert.issuedAt.toISOString() }
        : null,
      modulos,
    };
  });

  // ---------------- Actividad en el tiempo ----------------
  // Eventos fechados: lección completada, examen enviado/abandonado, avance de
  // video. El tiempo de lección se atribuye a la semana en que se completó (o
  // se empezó, si sigue abierta).
  const ahora = new Date();
  const lunesActual = lunesDe(ahora);
  const semanasOut: SemanaActividad[] = [];
  const idxSemana = new Map<number, number>();
  for (let i = semanas - 1; i >= 0; i--) {
    const ini = new Date(lunesActual.getTime() - i * 7 * DIA_MS);
    idxSemana.set(ini.getTime(), semanasOut.length);
    const local = new Date(ini.getTime() - 5 * 3600_000);
    semanasOut.push({
      semana: `${local.getUTCDate()} ${MESES[local.getUTCMonth()]}`,
      inicio: ini.toISOString(),
      lecciones: 0,
      examenes: 0,
      minutos: 0,
    });
  }
  const enSemana = (d: Date | null | undefined) => {
    if (!d) return null;
    const i = idxSemana.get(lunesDe(d).getTime());
    return i == null ? null : semanasOut[i];
  };

  const diasActivos = new Set<string>();
  let ultimaGlobal: number | null = null;
  const tocar = (d: Date | null | undefined) => {
    if (!d) return;
    diasActivos.add(diaClave(d));
    if (ultimaGlobal == null || d.getTime() > ultimaGlobal) ultimaGlobal = d.getTime();
  };

  for (const p of progresos) {
    tocar(p.startedAt);
    tocar(p.completedAt);
    if (p.status === "COMPLETED") {
      const s = enSemana(p.completedAt);
      if (s) s.lecciones += 1;
    }
    const s2 = enSemana(p.completedAt ?? p.startedAt);
    if (s2) s2.minutos += Math.round(p.timeSpentSec / 60);
  }
  for (const a of intentos) {
    tocar(a.startedAt);
    tocar(a.completedAt);
    if (a.status !== "IN_PROGRESS") {
      const s = enSemana(a.completedAt);
      if (s) {
        s.examenes += 1;
        if (a.completedAt) s.minutos += Math.round((a.completedAt.getTime() - a.startedAt.getTime()) / 60_000);
      }
    }
  }
  for (const v of videos) tocar(v.updatedAt);

  const hace30 = diaClave(new Date(ahora.getTime() - 29 * DIA_MS));
  const diasActivos30 = Array.from(diasActivos).filter((d) => d >= hace30).length;

  // ---------------- Resumen ----------------
  const completados = cursosOut.filter((c) => c.estado === "completado").length;
  const enProgreso = cursosOut.filter((c) => c.estado === "progreso").length;
  const ganadas = new Map(badges.map((b) => [b.key, b.earnedAt]));
  const ultimaIso = ultimaGlobal != null ? new Date(ultimaGlobal).toISOString() : null;

  return {
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      company: u.company,
      area: u.area,
      active: u.active,
      createdAt: u.createdAt.toISOString(),
      grupos: u.grupos.map((g) => g.name),
    },
    resumen: {
      cursosElegibles: cursosOut.length,
      completados,
      enProgreso,
      sinIniciar: cursosOut.length - completados - enProgreso,
      avancePromedio: cursosOut.length
        ? Math.round(cursosOut.reduce((s, c) => s + c.pct, 0) / cursosOut.length)
        : 0,
      examenPromedio: mejoresGlobal.length
        ? Math.round(mejoresGlobal.reduce((s, x) => s + x, 0) / mejoresGlobal.length)
        : null,
      examenesPresentados,
      examenesAprobados,
      aprobacionPrimerIntento: examenesAprobados
        ? Math.round((aprobadosPrimer / examenesAprobados) * 100)
        : null,
      tiempoTotalSec: cursosOut.reduce((s, c) => s + c.tiempoSec, 0),
      leccionesCompletadas: cursosOut.reduce(
        (s, c) => s + c.modulos.reduce((x, m) => x + m.leccionesCompletadas, 0),
        0,
      ),
      certificados: certs.length,
      salidasPestana: intentos.reduce((s, a) => s + a.tabSwitches, 0),
      abandonos: intentos.filter((a) => a.status === "ABANDONED").length,
      ultimaActividad: ultimaIso,
      diasSinActividad:
        ultimaGlobal != null ? Math.floor((ahora.getTime() - ultimaGlobal) / DIA_MS) : null,
      diasActivos30,
    },
    cursos: cursosOut,
    actividad: semanasOut,
    insignias: BADGES.map((b) => ({
      ...b,
      earnedAt: ganadas.has(b.key) ? ganadas.get(b.key)!.toISOString() : null,
    })),
  };
}
