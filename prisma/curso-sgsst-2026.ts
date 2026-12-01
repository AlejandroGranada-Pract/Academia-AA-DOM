import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { confirmarDestino } from "./guard-destino";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Crea (o REEMPLAZA) el curso "Inducción y Reinducción SG-SST 2026".
// Categoría INDUCCION → lo ven TODOS los usuarios cuando está publicado.
// El contenido viene de seed-assets/sgsst/curso.json (convertido del HTML de
// propuesta del curso). Por defecto queda como BORRADOR; con PUBLICAR=1 queda
// PUBLICADO de una vez.
//
//   ALLOW_PROD_WRITE=1 DATABASE_URL=… npx tsx prisma/curso-sgsst-2026.ts
//   ALLOW_PROD_WRITE=1 PUBLICAR=1 DATABASE_URL=… npx tsx prisma/curso-sgsst-2026.ts

const connectionString = confirmarDestino(process.env.DATABASE_URL);
const isLocalDb = /localhost|127\.0\.0\.1/.test(connectionString);
const adapter = new PrismaPg({
  connectionString,
  ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
});
const prisma = new PrismaClient({ adapter });

const CURSO_TITLE = "Inducción y Reinducción SG-SST 2026";
const ASSETS = join(__dirname, "seed-assets", "sgsst");
const PUBLICAR = process.env.PUBLICAR === "1";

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

// Sube las imágenes del JSON como ImageAsset y reemplaza { file, mime } por la URL.
async function resolverImagenes(modulos: Modulo[]) {
  for (const m of modulos) {
    for (const l of m.lecciones) {
      for (const b of l.blocks) {
        if (b.type !== "image" || typeof b.file !== "string") continue;
        const data = readFileSync(join(ASSETS, b.file));
        const a = await prisma.imageAsset.create({
          data: {
            name: String(b.caption || b.file).slice(0, 200),
            mime: String(b.mime ?? (b.file.endsWith(".png") ? "image/png" : "image/jpeg")),
            size: data.length,
            data,
          },
        });
        b.url = `/api/imagenes/${a.id}`;
        delete b.file;
        delete b.mime;
      }
    }
  }
}

async function main() {
  const modulos: Modulo[] = JSON.parse(readFileSync(join(ASSETS, "curso.json"), "utf8"));

  const admin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!admin) throw new Error("No hay un SUPER_ADMIN para asignar como autor.");

  const previo = await prisma.course.findFirst({
    where: { title: CURSO_TITLE },
    select: { id: true },
  });
  if (previo) {
    await prisma.course.delete({ where: { id: previo.id } });
    console.log("♻️  Curso anterior eliminado; se recrea.");
  }

  await resolverImagenes(modulos);

  const totalMin = modulos.reduce(
    (s, m) => s + m.lecciones.reduce((x, l) => x + l.durationMin, 0) + (m.examen?.timeLimitMin ?? 0),
    0,
  );

  const curso = await prisma.course.create({
    data: {
      title: CURSO_TITLE,
      description:
        "Curso virtual del Sistema de Gestión de Seguridad y Salud en el Trabajo para Ambiente Azul y DOM Design: normativa, responsabilidades, peligros y controles, tareas de alto riesgo, salud mental, accidentes y emergencias. Se repite cada año como reinducción.",
      category: "INDUCCION",
      company: "AMBAS",
      status: PUBLICAR ? "PUBLISHED" : "DRAFT",
      estimatedHours: Math.round((totalMin / 60) * 2) / 2,
      passingScore: 80,
      dueDays: 30,
      requiredAreas: [],
      createdBy: admin.id,
      modules: {
        create: modulos.map((m, mi) => ({
          title: m.title,
          order: mi + 1,
          lessons: {
            create: m.lecciones.map((l, li) => ({
              title: l.title,
              type: "MIXED",
              order: li + 1,
              durationMin: l.durationMin,
              content: { blocks: l.blocks } as object,
            })),
          },
          exams: m.examen
            ? {
                create: [
                  {
                    title: m.examen.title,
                    passingScore: 80,
                    maxAttempts: 3,
                    timeLimitMin: m.examen.timeLimitMin,
                    order: m.lecciones.length + 1,
                    questions: {
                      create: m.examen.questions.map((q, qi) => ({
                        question: q.question,
                        type: q.type,
                        options: q.options,
                        correctAnswer: q.correctAnswer,
                        points: 1,
                        explanation: q.explanation,
                        order: qi + 1,
                      })),
                    },
                  },
                ],
              }
            : undefined,
        })),
      },
    },
    select: { id: true, status: true },
  });

  const lecciones = modulos.reduce((s, m) => s + m.lecciones.length, 0);
  const preguntas = modulos.reduce((s, m) => s + (m.examen?.questions.length ?? 0), 0);
  console.log(
    `✅ "${CURSO_TITLE}" (${curso.id}) → ${curso.status} — ${modulos.length} módulos, ${lecciones} lecciones, ${preguntas} preguntas, ~${totalMin} min.`,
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
