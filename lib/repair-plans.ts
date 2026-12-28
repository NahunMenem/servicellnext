// Reglas de los planes de cambio de modulo. Los valores por defecto se cambian aca.
export const DEFAULT_PLAN_SETTINGS = {
  tecnico: 7000,
  gananciaCliente: 7000
};

export const BENEFIT_MONTHS = 3;
export const LABOR_WARRANTY_DAYS = 30;

// Sobre los primeros 40.000 de costo se usa el multiplicador completo (2.5 es el mismo de Cotizar).
// Lo que pasa de ahi lleva uno menor para no quedar fuera de precio en modulos caros.
const TIER_LIMIT = 40000;
const PROTEGIDO_RATES = { base: 2.5, excedente: 1.9 };
const ESENCIAL_RATES = { base: 1.8, excedente: 1.5 };
// Precio minimo de cada plan para los modulos baratos.
const PROTEGIDO_MIN_PRICE = 60000;
const ESENCIAL_MIN_PRICE = 40000;
const CLIENT_PROFIT_RATE = 0.1;
const ROUNDING_STEP = 1000;

export type PlanSettings = typeof DEFAULT_PLAN_SETTINGS;
export type PlanId = "protegido" | "esencial";

export type PlanQuote = {
  precio: number;
  modulo: number;
  tecnico: number;
  ganancia: number;
};

function roundUp(value: number) {
  return Math.ceil(value / ROUNDING_STEP) * ROUNDING_STEP;
}

function applyRates(costo: number, rates: { base: number; excedente: number }) {
  return Math.min(costo, TIER_LIMIT) * rates.base + Math.max(0, costo - TIER_LIMIT) * rates.excedente;
}

function buildQuote(precio: number, modulo: number, tecnico: number): PlanQuote {
  return { precio, modulo, tecnico, ganancia: precio - modulo - tecnico };
}

export function quotePlan(plan: PlanId, modulo: number, settings: PlanSettings): PlanQuote {
  const costo = modulo + settings.tecnico;

  if (plan === "protegido") {
    const precio = Math.max(PROTEGIDO_MIN_PRICE, roundUp(applyRates(costo, PROTEGIDO_RATES)));
    return buildQuote(precio, modulo, settings.tecnico);
  }

  const precio = Math.max(ESENCIAL_MIN_PRICE, roundUp(applyRates(costo, ESENCIAL_RATES)));
  return buildQuote(precio, modulo, settings.tecnico);
}

export function withPrice(quote: PlanQuote, precio: number) {
  return buildQuote(precio, quote.modulo, quote.tecnico);
}

// Precio de cliente: casi el costo. En modulos caros se gana un 10% para cubrir el riesgo de una falla.
export function quoteReturningClient(modulo: number, settings: PlanSettings): PlanQuote {
  const ganancia = Math.max(settings.gananciaCliente, modulo * CLIENT_PROFIT_RATE);
  return buildQuote(roundUp(modulo + settings.tecnico + ganancia), modulo, settings.tecnico);
}

// Acepta "17700", "17.700", "$ 17.700,50" y "17700.50".
export function parsePesos(value: string) {
  const text = value.replace(/[^0-9.,]/g, "");
  const withoutDecimals = text.replace(/[.,]\d{1,2}$/, "");
  return Number(withoutDecimals.replace(/[.,]/g, "")) || 0;
}

export function formatPesos(value: number) {
  const amount = Math.round(value);
  return `${amount < 0 ? "-" : ""}$${Math.abs(amount).toLocaleString("es-AR")}`;
}

function parseLocalDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day) : null;
}

export function getBenefitStatus(fechaArreglo: string, today: Date) {
  const start = parseLocalDate(fechaArreglo);
  if (!start) {
    return null;
  }

  const current = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lastDay = new Date(start.getFullYear(), start.getMonth() + BENEFIT_MONTHS + 1, 0).getDate();
  const vence = new Date(
    start.getFullYear(),
    start.getMonth() + BENEFIT_MONTHS,
    Math.min(start.getDate(), lastDay)
  );

  return { vence, esFutura: start > current, vigente: start <= current && current <= vence };
}
