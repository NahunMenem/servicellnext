"use client";

import { useActionState } from "react";
import { createGarantiaAction, findGarantiaAction, type GarantiaFormState } from "@/app/garantia-actions";

const INITIAL_STATE: GarantiaFormState = { error: "" };

export function WarrantyPanel() {
  const [createState, createAction, creating] = useActionState(createGarantiaAction, INITIAL_STATE);
  const [findState, findAction, finding] = useActionState(findGarantiaAction, INITIAL_STATE);

  return (
    <div className="grid cols-2">
      <section className="card stack">
        <strong>Comprobante con QR para el cliente</strong>
        <div className="muted">Generalo cuando entregas el equipo: la garantia empieza a contar ese dia.</div>
        <form action={createAction} className="stack">
          <label className="field">
            <span>Numero de orden</span>
            <input name="nro_orden" placeholder="Ej: 2612-45" required />
          </label>
          <label className="field">
            <span>Plan que pago</span>
            <select defaultValue="" name="plan" required>
              <option disabled value="">
                Elegi el plan
              </option>
              <option value="protegido">Protegido</option>
              <option value="esencial">Esencial</option>
              <option value="cliente">Precio de cliente (ya uso el beneficio)</option>
            </select>
          </label>
          {createState.error ? <div className="notice" role="alert">{createState.error}</div> : null}
          <button className="button" disabled={creating} type="submit">
            {creating ? "Generando..." : "Generar comprobante"}
          </button>
        </form>
      </section>

      <section className="card stack">
        <strong>Ver si sigue vigente</strong>
        <div className="muted">Escanea el QR del cliente con el celular o busca por numero de orden.</div>
        <form action={findAction} className="stack">
          <label className="field">
            <span>Numero de orden</span>
            <input name="nro_orden" placeholder="Ej: 2612-45" required />
          </label>
          {findState.error ? <div className="notice" role="alert">{findState.error}</div> : null}
          <button className="button secondary" disabled={finding} type="submit">
            {finding ? "Buscando..." : "Ver garantia"}
          </button>
        </form>
      </section>
    </div>
  );
}
