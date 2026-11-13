import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import {
  DiagnosticType,
  PrismaClient,
  TestKind,
} from "../src/generated/prisma/client";

// Test catalog only. Do not seed CAT/TAT images, Esther stories, or Rey words.
const TEST_CATALOG = [
  {
    code: "HTP",
    name: "HTP",
    kind: TestKind.INTERNAL,
    hasScore: false,
    diagnosticTypes: [
      DiagnosticType.PSYCHODIAGNOSTIC,
      DiagnosticType.PSYCHOEDUCATIONAL,
    ],
  },
  {
    code: "BENDER",
    name: "בנדר",
    kind: TestKind.INTERNAL,
    hasScore: true,
    diagnosticTypes: [
      DiagnosticType.PSYCHODIAGNOSTIC,
      DiagnosticType.PSYCHOEDUCATIONAL,
    ],
  },
  {
    code: "WECHSLER",
    name: "וכסלר",
    kind: TestKind.INTERNAL,
    hasScore: true,
    diagnosticTypes: [
      DiagnosticType.PSYCHODIAGNOSTIC,
      DiagnosticType.PSYCHOEDUCATIONAL,
    ],
  },
  {
    code: "CAT_TAT",
    name: "CAT/TAT",
    kind: TestKind.INTERNAL,
    hasScore: false,
    diagnosticTypes: [
      DiagnosticType.PSYCHODIAGNOSTIC,
      DiagnosticType.PSYCHOEDUCATIONAL,
    ],
  },
  {
    code: "RORSCHACH",
    name: "רורשך",
    kind: TestKind.EXTERNAL,
    hasScore: true,
    diagnosticTypes: [DiagnosticType.PSYCHODIAGNOSTIC],
  },
  {
    code: "ESTHER_TOV_LI",
    name: "אסתר טוב לי",
    kind: TestKind.INTERNAL,
    hasScore: true,
    diagnosticTypes: [DiagnosticType.DIDACTIC],
  },
  {
    code: "REY_VISUAL",
    name: "Rey חזותי",
    kind: TestKind.INTERNAL,
    hasScore: true,
    diagnosticTypes: [DiagnosticType.DIDACTIC],
  },
  {
    code: "REY_SHAMATI",
    name: "ריי שמעתי",
    kind: TestKind.INTERNAL,
    hasScore: true,
    diagnosticTypes: [DiagnosticType.DIDACTIC],
  },
] as const;

export async function seed(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(
    TEST_CATALOG.map((entry) =>
      prisma.testCatalog.upsert({
        where: { code: entry.code },
        create: {
          code: entry.code,
          name: entry.name,
          kind: entry.kind,
          hasScore: entry.hasScore,
          diagnosticTypes: [...entry.diagnosticTypes],
        },
        update: {
          name: entry.name,
          kind: entry.kind,
          hasScore: entry.hasScore,
          diagnosticTypes: [...entry.diagnosticTypes],
        },
      }),
    ),
  );
}

async function main(): Promise<void> {
  dotenv.config();

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set.");
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    await seed(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

function runningAsSeedScript(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  const fileName = path.basename(entry);
  return fileName === "seed.ts" || fileName === "seed.js";
}

if (runningAsSeedScript()) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
