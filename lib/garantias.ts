import crypto from "node:crypto";
import { sql } from "@/lib/db";
import { BENEFIT_MONTHS, LABOR_WARRANTY_DAYS } from "@/lib/repair-plans";

export const GARANTIA_PLANS = {
  protegido: { nombre: "Protegido", diasColocacion: LABOR_WARRANTY_DAYS, mesesBeneficio: BENEFIT_MONTHS },
  cliente: { nombre: "Precio de cliente", diasColocacion: LABOR_WARRANTY_DAYS, mesesBeneficio: null },
  esencial: { nombre: "Esencial", diasColocacion: null, mesesBeneficio: null }
} as const;

export type GarantiaPlan = keyof typeof GARANTIA_PLANS;

export type Garantia = {
  id: number;
  codigo: string;
  nro_orden: string;
  plan: GarantiaPlan;
  nombre_cliente: string;
  telefono: string;
  equipo: string;
  precio: string;
  fecha: string;
  vence_colocacion: string | null;
  vence_beneficio: string | null;
  beneficio_usado_en: string | null;
  anulada: boolean;
  colocacion_vigente: boolean;
  beneficio_vigente: boolean;
};

let schemaReady: Promise<unknown> | undefined;

function ensureGarantiasSchema() {
  schemaReady ??= sql(`
    CREATE TABLE IF NOT EXISTS garantias (
      id SERIAL PRIMARY KEY,
      codigo TEXT NOT NULL UNIQUE,
      nro_orden TEXT NOT NULL,
      plan TEXT NOT NULL,
      nombre_cliente TEXT NOT NULL,
      telefono TEXT NOT NULL,
      equipo TEXT NOT NULL,
      precio NUMERIC(12, 2) NOT NULL,
      fecha DATE NOT NULL DEFAULT CURRENT_DATE,
      vence_colocacion DATE NULL,
      vence_beneficio DATE NULL,
      beneficio_usado_en DATE NULL,
      anulada_en TIMESTAMP NULL,
      creado_por TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS garantias_orden_activa
      ON garantias (nro_orden) WHERE anulada_en IS NULL;
  `).catch((error) => {
    schemaReady = undefined;
    throw error;
  });

  return schemaReady;
}

export function isGarantiaPlan(value: string): value is GarantiaPlan {
  return Object.hasOwn(GARANTIA_PLANS, value);
}

export async function getGarantia(codigo: string) {
  await ensureGarantiasSchema();
  // Los vencimientos se comparan en la base, que ya trabaja con la hora de Argentina.
  const { rows } = await sql<Garantia>(
    `
      SELECT
        id, codigo, nro_orden, plan, nombre_cliente, telefono, equipo, precio::text,
        fecha::text, vence_colocacion::text, vence_beneficio::text, beneficio_usado_en::text,
        anulada_en IS NOT NULL AS anulada,
        anulada_en IS NULL AND COALESCE(CURRENT_DATE <= vence_colocacion, FALSE) AS colocacion_vigente,
        anulada_en IS NULL AND beneficio_usado_en IS NULL
          AND COALESCE(CURRENT_DATE <= vence_beneficio, FALSE) AS beneficio_vigente
      FROM garantias
      WHERE codigo = $1
      LIMIT 1
    `,
    [codigo]
  );

  return rows[0] ?? null;
}

export async function getGarantiaCodeByOrden(nroOrden: string) {
  await ensureGarantiasSchema();
  const { rows } = await sql<{ codigo: string }>(
    "SELECT codigo FROM garantias WHERE nro_orden = $1 AND anulada_en IS NULL LIMIT 1",
    [nroOrden]
  );

  return rows[0]?.codigo ?? null;
}

// Copia los datos de la orden. Devuelve null si la orden no existe o ya tiene un comprobante activo.
export async function createGarantia(nroOrden: string, plan: GarantiaPlan, username: string) {
  await ensureGarantiasSchema();
  const { diasColocacion, mesesBeneficio } = GARANTIA_PLANS[plan];
  // El codigo va en un enlace publico: tiene que ser imposible de adivinar.
  const codigo = crypto.randomBytes(12).toString("base64url");
  const { rows } = await sql<{ codigo: string }>(
    `
      INSERT INTO garantias (
        codigo, nro_orden, plan, nombre_cliente, telefono, equipo, precio,
        vence_colocacion, vence_beneficio, creado_por
      )
      SELECT
        $1, nro_orden, $2, nombre_cliente, telefono, TRIM(marca || ' ' || modelo), monto,
        CURRENT_DATE + $3::int,
        (CURRENT_DATE + make_interval(months => $4::int))::date,
        $5
      FROM equipos
      WHERE nro_orden = $6
      LIMIT 1
      ON CONFLICT (nro_orden) WHERE anulada_en IS NULL DO NOTHING
      RETURNING codigo
    `,
    [codigo, plan, diasColocacion, mesesBeneficio, username, nroOrden]
  );

  return rows[0]?.codigo ?? null;
}

export async function markBenefitUsed(codigo: string) {
  await ensureGarantiasSchema();
  const { rows } = await sql<{ nro_orden: string }>(
    `
      UPDATE garantias
      SET beneficio_usado_en = CURRENT_DATE
      WHERE codigo = $1
        AND anulada_en IS NULL
        AND beneficio_usado_en IS NULL
        AND CURRENT_DATE <= vence_beneficio
      RETURNING nro_orden
    `,
    [codigo]
  );

  return rows[0]?.nro_orden ?? null;
}

export async function cancelGarantia(codigo: string) {
  await ensureGarantiasSchema();
  const { rows } = await sql<{ nro_orden: string }>(
    "UPDATE garantias SET anulada_en = NOW() WHERE codigo = $1 AND anulada_en IS NULL RETURNING nro_orden",
    [codigo]
  );

  return rows[0]?.nro_orden ?? null;
}
