import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { confirmarDestino } from "./guard-destino";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Actualiza EN SU LUGAR el curso "Inducción y Reinducción SG-SST 2026" con el
// contenido de seed-assets/sgsst/curso.json, SIN borrarlo: conserva los ids de
// módulos, lecciones y exámenes por posición, así el avance, los intentos, los
// comentarios y los certificados de las personas se mantienen.
// - Lecciones: se actualizan por posición; las nuevas se agregan al final.
//   Si sobran lecciones viejas con avance, el script se detiene (no borra avance).
// - Exámenes: se conserva el examen (y sus intentos) y se reemplazan las preguntas.
// - No cambia el estado (publicado/borrador) ni la configuración de aprobación.
//
//   ALLOW_PROD_WRITE=1 DATABASE_URL=… npx tsx prisma/actualizar-sgsst-2026.ts

const connectionString = confirmarDestino(process.env.DATABASE_URL);
const isLocalDb = /localhost|127\.0\.0\.1/.test(connectionString);
const adapter = new PrismaPg({
  connectionString,
  ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
});
const prisma = new PrismaClient({ adapter });

const CURSO_TITLE = "Inducción y Reinducción SG-SST 2026";
const ASSETS = join(__dirname, "seed-assets", "sgsst");

type Block = Record<string, unknown> & { type: string };
type Leccion = { title: string; durationMin: number; blocks: Block[] };
type Pregunta = {
  question: string;
  type: "MULTIPLE_CHOICE" | "MULTI_SELECT" | "TRUE_FALSE";
  options: string[];
  correctAnswer: number | number[];
  explanation: string;
};
type Examen = { title: string; timeLimitMin: number; questions: Pregunta[] };
type Modulo = { title: string; lecciones: Leccion[]; examen: Examen | null };

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

// Sube cada imagen una sola vez (reutiliza la que ya exista con el mismo nombre y tamaño).
async function resolverImagenes(modulos: Modulo[]) {
  const cache = new Map<string, string>();
  for (const m of modulos) {
    for (const l of m.lecciones) {
      for (const b of l.blocks) {
        if (b.type !== "image" || typeof b.file !== "string") continue;
        const file = b.file;
        let url = cache.get(file);
        if (!url) {
          const path = join(ASSETS, file);
          if (!existsSync(path)) throw new Error(`Falta la imagen ${file}`);
          const data = readFileSync(path);
          const name = `sgsst/${file}`;
          const previa = await prisma.imageAsset.findFirst({
            where: { name, size: data.length },
            select: { id: true },
          });
          const id =
            previa?.id ??
            (
              await prisma.imageAsset.create({
                data: {
                  name,
                  mime: String(b.mime ?? MIME[file.split(".").pop()!.toLowerCase()]),
                  size: data.length,
                  data,
                },
                select: { id: true },
              })
            ).id;
          url = `/api/imagenes/${id}`;
          cache.set(file, url);
        }
        b.url = url;
        delete b.file;
        delete b.mime;
      }
    }
  }
}

async function main() {
  const modulos: Modulo[] = JSON.parse(readFileSync(join(ASSETS, "curso.json"), "utf8"));

  const curso = await prisma.course.findFirst({
    where: { title: CURSO_TITLE },
    select: {
      id: true,
      modules: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          order: true,
          lessons: {
            orderBy: { order: "asc" },
            select: { id: true, _count: { select: { progress: true, comments: true } } },
          },
          exams: { orderBy: { order: "asc" }, select: { id: true } },
        },
      },
    },
  });
  if (!curso) throw new Error(`No existe el curso "${CURSO_TITLE}". Usa curso-sgsst-2026.ts para crearlo.`);
  if (curso.modules.length > modulos.length) {
    throw new Error("El curso en la base tiene más módulos que el JSON; revisa antes de continuar.");
  }

  // Verificación previa: no borrar lecciones que tengan avance o comentarios.
  modulos.forEach((m, mi) => {
    const db = curso.modules[mi];
    if (!db) return;
    for (const l of db.lessons.slice(m.lecciones.length)) {
      if (l._count.progress + l._count.comments > 0) {
        throw new Error(`El módulo ${mi + 1} perdería una lección con avance (${l.id}). Abortado.`);
      }
    }
  });

  await resolverImagenes(modulos);

  let creadas = 0;
  let actualizadas = 0;
  let borradas = 0;
  let preguntas = 0;

  for (let mi = 0; mi < modulos.length; mi++) {
    const m = modulos[mi];
    const db = curso.modules[mi];
    await prisma.$transaction(
      async (tx) => {
        const moduleId =
          db?.id ??
          (
            await tx.module.create({
              data: { courseId: curso.id, title: m.title, order: mi + 1 },
              select: { id: true },
            })
          ).id;
        if (db) await tx.module.update({ where: { id: moduleId }, data: { title: m.title, order: mi + 1 } });

        const existentes = db?.lessons ?? [];
        for (let li = 0; li < m.lecciones.length; li++) {
          const l = m.lecciones[li];
          const data = {
            title: l.title,
            type: "MIXED" as const,
            order: li + 1,
            durationMin: l.durationMin,
            content: { blocks: l.blocks } as object,
          };
          if (existentes[li]) {
            await tx.lesson.update({ where: { id: existentes[li].id }, data });
            actualizadas++;
          } else {
            await tx.lesson.create({ data: { ...data, moduleId } });
            creadas++;
          }
        }
        for (const l of existentes.slice(m.lecciones.length)) {
          await tx.lesson.delete({ where: { id: l.id } });
          borradas++;
        }

        if (m.examen) {
          const exData = {
            title: m.examen.title,
            timeLimitMin: m.examen.timeLimitMin,
            order: m.lecciones.length + 1,
          };
          const examId = db?.exams[0]?.id;
          const id = examId
            ? (await tx.exam.update({ where: { id: examId }, data: exData, select: { id: true } })).id
            : (
                await tx.exam.create({
                  data: { ...exData, moduleId, passingScore: 80, maxAttempts: 3 },
                  select: { id: true },
                })
              ).id;
          await tx.examQuestion.deleteMany({ where: { examId: id } });
          await tx.examQuestion.createMany({
            data: m.examen.questions.map((q, qi) => ({
              examId: id,
              question: q.question,
              type: q.type,
              options: q.options,
              correctAnswer: q.correctAnswer,
              points: 1,
              explanation: q.explanation,
              order: qi + 1,
            })),
          });
          preguntas += m.examen.questions.length;
        }
      },
      { timeout: 60_000 },
    );
  }

  const totalMin = modulos.reduce(
    (s, m) => s + m.lecciones.reduce((x, l) => x + l.durationMin, 0) + (m.examen?.timeLimitMin ?? 0),
    0,
  );
  await prisma.course.update({
    where: { id: curso.id },
    data: { estimatedHours: Math.round((totalMin / 60) * 2) / 2 },
  });

  console.log(
    `✅ "${CURSO_TITLE}" actualizado — ${modulos.length} módulos · lecciones: ${actualizadas} actualizadas, ${creadas} nuevas, ${borradas} eliminadas · ${preguntas} preguntas · ~${Math.round(totalMin / 60)} h.`,
  );
}

main()
  .catch((e) => {
    console.error("❌ Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
