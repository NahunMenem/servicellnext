"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAudit } from "@/lib/audit";
import { requireSession } from "@/lib/auth";
import { getEquipoByOrden } from "@/lib/data";
import {
  GARANTIA_PLANS,
  cancelGarantia,
  createGarantia,
  getGarantiaCodeByOrden,
  isGarantiaPlan,
  markBenefitUsed
} from "@/lib/garantias";

export type GarantiaFormState = { error: string };

function getText(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

async function audit(username: string, action: string, entityId: string, summary: string) {
  try {
    await logAudit({ username, action, entityType: "garantia", entityId, summary });
  } catch (error) {
    console.error("No se pudo guardar la auditoria", error);
  }
}

export async function createGarantiaAction(_: GarantiaFormState, formData: FormData): Promise<GarantiaFormState> {
  const session = await requireSession();
  const nroOrden = getText(formData, "nro_orden");
  const plan = getText(formData, "plan");

  if (!isGarantiaPlan(plan)) {
    return { error: "Elegi un plan." };
  }

  const equipo = await getEquipoByOrden(nroOrden);
  if (!equipo) {
    return { error: `No existe la orden ${nroOrden}. Primero carga la reparacion y usa ese numero.` };
  }
  if (equipo.estado === "No Salio") {
    return { error: `La orden ${nroOrden} figura como No Salio: no lleva garantia.` };
  }

  const codigo = await createGarantia(nroOrden, plan, session.username);
  if (!codigo) {
    return { error: `La orden ${nroOrden} ya tiene comprobante. Buscalo con "Ver si sigue vigente".` };
  }

  await audit(
    session.username,
    "crear",
    nroOrden,
    `Genero el comprobante ${GARANTIA_PLANS[plan].nombre} de la orden ${nroOrden}.`
  );
  redirect(`/garantia/${codigo}`);
}

export async function findGarantiaAction(_: GarantiaFormState, formData: FormData): Promise<GarantiaFormState> {
  await requireSession();
  const nroOrden = getText(formData, "nro_orden");
  const codigo = await getGarantiaCodeByOrden(nroOrden);

  if (!codigo) {
    return { error: `La orden ${nroOrden} no tiene comprobante de garantia.` };
  }

  redirect(`/garantia/${codigo}`);
}

export async function markBenefitUsedAction(formData: FormData) {
  const session = await requireSession();
  const codigo = getText(formData, "codigo");
  const nroOrden = await markBenefitUsed(codigo);

  if (nroOrden) {
    await audit(session.username, "editar", nroOrden, `Marco usado el precio de cliente de la orden ${nroOrden}.`);
  }
  revalidatePath(`/garantia/${codigo}`);
}

export async function cancelGarantiaAction(formData: FormData) {
  const session = await requireSession();
  const codigo = getText(formData, "codigo");

  if (session.role === "admin") {
    const nroOrden = await cancelGarantia(codigo);
    if (nroOrden) {
      await audit(session.username, "eliminar", nroOrden, `Anulo el comprobante de la orden ${nroOrden}.`);
    }
  }
  revalidatePath(`/garantia/${codigo}`);
}
