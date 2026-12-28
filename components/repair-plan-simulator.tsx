"use client";

import { useState } from "react";
import { WarrantyPanel } from "@/components/warranty-panel";
import {
  BENEFIT_MONTHS,
  DEFAULT_PLAN_SETTINGS,
  LABOR_WARRANTY_DAYS,
  formatPesos,
  getBenefitStatus,
  parsePesos,
  quotePlan,
  quoteReturningClient,
  withPrice,
  type PlanId,
  type PlanQuote
} from "@/lib/repair-plans";

const LOW_PROFIT = 12000;

const PLANS: Record<PlanId, { nombre: string; cuando: string; incluye: string[] }> = {
  protegido: {
    nombre: "Protegido",
    cuando: "Ofrecelo siempre primero.",
    incluye: [
      "Modulo colocado y probado delante del cliente",
      `Garantia de colocacion: ${LABOR_WARRANTY_DAYS} dias`,
      `Si lo rompe de nuevo en ${BENEFIT_MONTHS} meses, paga precio de cliente`
    ]
  },
  esencial: {
    nombre: "Esencial",
    cuando: "Solo si el cliente dice que es caro y se va.",
    incluye: [
      "Modulo colocado y probado delante del cliente",
      "Sin garantia de colocacion (tiene que firmarlo)",
      "Si lo rompe de nuevo, paga precio normal"
    ]
  }
};

function buildPlanMessage(plan: PlanId, equipo: string, precio: number, precioCliente: number) {
  const saludo = `Hola! El cambio de modulo${equipo ? ` de tu ${equipo}` : ""}`;
  const legal = "El modulo tiene la garantia legal por falla de fabrica.";

  if (plan === "esencial") {
    return `${saludo} te sale ${formatPesos(precio)} final en el plan Esencial. Lo probamos delante tuyo. No incluye garantia de colocacion. ${legal}`;
  }

  return `${saludo} te sale ${formatPesos(precio)} final en el plan Protegido. Incluye ${LABOR_WARRANTY_DAYS} dias de garantia de colocacion. Y si se te rompe de nuevo en ${BENEFIT_MONTHS} meses, te lo cambiamos una vez a precio de cliente: hoy seria ${formatPesos(precioCliente)}, segun el precio del modulo de ese dia. ${legal}`;
}

type ScriptStep = { titulo: string; texto: string };

// Lo que la empleada le lee al cliente. No usar la palabra "seguro": no lo somos y no cubrimos la rotura gratis.
function buildSalesScript(equipo: string, precio: number, precioCliente: number, precioEsencial: number) {
  const pasos: ScriptStep[] = [
    {
      titulo: "1. El precio",
      texto: `El cambio de modulo${equipo ? ` de tu ${equipo}` : ""} te sale ${formatPesos(precio)} final, colocado y probado delante tuyo.`
    },
    {
      titulo: "2. El respaldo",
      texto: `Va con nuestro plan Protegido, asi no te vas solo con el arreglo: te vas respaldado. Tenes ${LABOR_WARRANTY_DAYS} dias de garantia: si falla la colocacion, te lo arreglamos sin cobrarte.`
    },
    {
      titulo: "3. Si se te cae de nuevo",
      texto: `Y si en los proximos ${BENEFIT_MONTHS} meses se te rompe otra vez la pantalla, no pagas el arreglo completo. Te la cambiamos una vez a precio de cliente: hoy serian ${formatPesos(precioCliente)}, segun lo que cueste el modulo ese dia.`
    },
    {
      titulo: "4. El comprobante",
      texto: "Te mando por WhatsApp un comprobante con un codigo QR. Ahi ves hasta que dia te cubre, no tenes que guardar ningun papel."
    },
    { titulo: "5. El cierre", texto: "Te lo dejo anotado con el Protegido?" }
  ];
  const respuestas: ScriptStep[] = [
    {
      titulo: "Si dice que es caro",
      texto: `Te entiendo. Tambien tenes el Esencial a ${formatPesos(precioEsencial)}: te lo colocamos y lo probas aca, pero sin garantia de colocacion y sin precio de cliente si se rompe. Cual preferis?`
    },
    {
      titulo: "Si pregunta: entonces es un seguro?",
      texto: "Es un beneficio nuestro, del taller. Si se te rompe no es gratis, pero pagas mucho menos que un arreglo nuevo."
    },
    {
      titulo: "Si pregunta que no cubre",
      texto: "Si se mojo, se dano la placa o se doblo el marco, eso se revisa y se cotiza aparte. Vale una vez y para este mismo equipo."
    }
  ];

  return { pasos, respuestas };
}

function ScriptList({ items }: { items: ScriptStep[] }) {
  return items.map((item) => (
    <div key={item.titulo}>
      <div className="muted">{item.titulo}</div>
      <div style={{ fontSize: "1.1rem", lineHeight: 1.5 }}>&ldquo;{item.texto}&rdquo;</div>
    </div>
  ));
}

function QuoteBreakdown({ quote, showProfit }: { quote: PlanQuote; showProfit: boolean }) {
  if (!showProfit) {
    return null;
  }

  return (
    <div>
      <div>
        Nos queda: <strong>{formatPesos(quote.ganancia)}</strong>
      </div>
      <span className="muted">
        {formatPesos(quote.precio)} - modulo {formatPesos(quote.modulo)} - tecnico {formatPesos(quote.tecnico)}
      </span>
    </div>
  );
}

function ClientMessage({ text }: { text: string }) {
  const [copiedText, setCopiedText] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
    } catch {
      setCopiedText("");
    }
  }

  return (
    <div className="stack">
      <label className="field full">
        <span>Mensaje para el cliente</span>
        <textarea readOnly rows={6} value={text} />
      </label>
      <button className="button secondary" onClick={copy} type="button">
        {copiedText === text ? "Copiado" : "Copiar mensaje"}
      </button>
    </div>
  );
}

export function RepairPlanSimulator() {
  const [mode, setMode] = useState<"nuevo" | "vuelve">("nuevo");
  const [equipo, setEquipo] = useState("");
  const [costoModulo, setCostoModulo] = useState("");
  const [plan, setPlan] = useState<PlanId>("protegido");
  const [precioAcordado, setPrecioAcordado] = useState("");
  const [fechaArreglo, setFechaArreglo] = useState("");
  const [showProfit, setShowProfit] = useState(true);
  const [tecnico, setTecnico] = useState(String(DEFAULT_PLAN_SETTINGS.tecnico));
  const [gananciaCliente, setGananciaCliente] = useState(String(DEFAULT_PLAN_SETTINGS.gananciaCliente));

  const modulo = parsePesos(costoModulo);
  const settings = {
    tecnico: parsePesos(tecnico),
    gananciaCliente: parsePesos(gananciaCliente)
  };
  const quotes = {
    protegido: quotePlan("protegido", modulo, settings),
    esencial: quotePlan("esencial", modulo, settings)
  };
  const clientQuote = quoteReturningClient(modulo, settings);
  const acordado = parsePesos(precioAcordado);
  const selected = acordado ? withPrice(quotes[plan], acordado) : quotes[plan];
  const shownQuotes = { ...quotes, [plan]: selected };
  const benefit = getBenefitStatus(fechaArreglo, new Date());
  const equipoName = equipo.trim();
  const precioProtegido = shownQuotes.protegido.precio;
  const script = buildSalesScript(equipoName, precioProtegido, clientQuote.precio, shownQuotes.esencial.precio);

  return (
    <div className="stack">
      <section className="card stack">
        <div className="page-head" style={{ marginBottom: 0, flexWrap: "wrap" }}>
          <div>
            <h1>Simulador de planes</h1>
            <p>Pone cuanto cuesta el modulo y te dice cuanto cobrar, cuanto nos queda y que decirle al cliente.</p>
          </div>
          <button className="button secondary" onClick={() => setShowProfit(!showProfit)} type="button">
            {showProfit ? "Ocultar costos y ganancia" : "Mostrar costos y ganancia"}
          </button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <button
            aria-pressed={mode === "nuevo"}
            className={mode === "nuevo" ? "button" : "button secondary"}
            onClick={() => setMode("nuevo")}
            type="button"
          >
            Arreglo nuevo
          </button>
          <button
            aria-pressed={mode === "vuelve"}
            className={mode === "vuelve" ? "button" : "button secondary"}
            onClick={() => setMode("vuelve")}
            type="button"
          >
            Cliente que vuelve
          </button>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>Equipo</span>
            <input onChange={(event) => setEquipo(event.target.value)} placeholder="Ej: Samsung A06" value={equipo} />
          </label>
          {showProfit ? (
            <label className="field">
              <span>Costo del modulo hoy</span>
              <input
                inputMode="numeric"
                onChange={(event) => {
                  setCostoModulo(event.target.value);
                  setPrecioAcordado("");
                }}
                placeholder="Ej: 17.700"
                value={costoModulo}
              />
            </label>
          ) : null}
          {mode === "vuelve" ? (
            <label className="field">
              <span>Fecha del primer arreglo (Protegido)</span>
              <input onChange={(event) => setFechaArreglo(event.target.value)} type="date" value={fechaArreglo} />
            </label>
          ) : null}
        </div>

        {showProfit ? (
          <details>
            <summary>Ajustar costos</summary>
            <div className="form-grid" style={{ marginTop: 12 }}>
              <label className="field">
                <span>Tecnico por cambio</span>
                <input inputMode="numeric" onChange={(event) => setTecnico(event.target.value)} value={tecnico} />
              </label>
              <label className="field">
                <span>Ganancia minima si el cliente vuelve</span>
                <input
                  inputMode="numeric"
                  onChange={(event) => setGananciaCliente(event.target.value)}
                  value={gananciaCliente}
                />
              </label>
            </div>
          </details>
        ) : null}
      </section>

      {!modulo ? (
        <section className="card">Escribi el costo del modulo para ver los precios.</section>
      ) : mode === "nuevo" ? (
        <>
          <div className="grid cols-2">
            {(Object.keys(PLANS) as PlanId[]).map((id) => (
              <section
                className="card stack"
                key={id}
                style={plan === id ? { borderColor: "var(--primary)" } : undefined}
              >
                <div>
                  <strong>{PLANS[id].nombre}</strong>
                  {showProfit ? <div className="muted">{PLANS[id].cuando}</div> : null}
                </div>
                <strong style={{ fontSize: "2rem", lineHeight: 1.1 }}>{formatPesos(shownQuotes[id].precio)}</strong>
                <QuoteBreakdown quote={shownQuotes[id]} showProfit={showProfit} />
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {PLANS[id].incluye.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <button
                  aria-pressed={plan === id}
                  className={plan === id ? "button" : "button secondary"}
                  onClick={() => {
                    setPlan(id);
                    setPrecioAcordado("");
                  }}
                  type="button"
                >
                  {plan === id ? "Plan elegido" : `Elegir ${PLANS[id].nombre}`}
                </button>
              </section>
            ))}
          </div>

          <section className="card stack">
            <strong>Que decirle al cliente (leelo tal cual)</strong>
            {precioProtegido > clientQuote.precio ? (
              <ScriptList items={script.pasos} />
            ) : (
              <div className="notice">Con ese precio el Protegido no le conviene al cliente. Revisa el precio acordado.</div>
            )}
          </section>
          <section className="card stack">
            <strong>Si el cliente duda</strong>
            <ScriptList items={script.respuestas} />
          </section>

          {showProfit ? (
            <section className="card stack">
              <label className="field">
                <span>Cobrarle otro precio en {PLANS[plan].nombre} (opcional)</span>
                <input
                  inputMode="numeric"
                  onChange={(event) => setPrecioAcordado(event.target.value)}
                  placeholder={`Sugerido: ${formatPesos(quotes[plan].precio)}`}
                  value={precioAcordado}
                />
              </label>
              {selected.ganancia < LOW_PROFIT ? (
                <div className="notice">
                  {selected.ganancia < 0 ? "Con ese precio perdemos plata." : "Queda muy poca ganancia. Consulta antes de aceptar."}
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="grid cols-2">
            <section className="card stack">
              <strong>Si el cliente vuelve porque lo rompio</strong>
              {plan === "protegido" ? (
                <>
                  <div>
                    Dentro de los {BENEFIT_MONTHS} meses le cobramos{" "}
                    <strong>{formatPesos(clientQuote.precio)}</strong>.
                    {selected.precio > clientQuote.precio
                      ? ` Se ahorra ${formatPesos(selected.precio - clientQuote.precio)} contra lo que paga ahora.`
                      : " Es mas de lo que paga ahora: revisa el precio acordado."}
                  </div>
                  <QuoteBreakdown quote={clientQuote} showProfit={showProfit} />
                  {showProfit ? (
                    <div>
                      Entre los dos arreglos nos quedan{" "}
                      <strong>{formatPesos(selected.ganancia + clientQuote.ganancia)}</strong>.
                    </div>
                  ) : null}
                </>
              ) : (
                <div>
                  El Esencial no tiene precio de cliente: paga un arreglo nuevo. Hoy seria{" "}
                  {formatPesos(quotes.protegido.precio)} en Protegido o {formatPesos(quotes.esencial.precio)} en Esencial.
                </div>
              )}
            </section>
            <section className="card stack">
              <ClientMessage text={buildPlanMessage(plan, equipoName, selected.precio, clientQuote.precio)} />
            </section>
          </div>
        </>
      ) : !benefit ? (
        <section className="card">Pone la fecha del primer arreglo. Esta en el comprobante del cliente.</section>
      ) : benefit.esFutura ? (
        <section className="card">Esa fecha todavia no llego. Revisala.</section>
      ) : benefit.vigente ? (
        <div className="grid cols-2">
          <section className="card stack" style={{ borderColor: "var(--primary)" }}>
            <strong>Tiene precio de cliente hasta el {benefit.vence.toLocaleDateString("es-AR")}</strong>
            <strong style={{ fontSize: "2rem", lineHeight: 1.1 }}>{formatPesos(clientQuote.precio)}</strong>
            <QuoteBreakdown quote={clientQuote} showProfit={showProfit} />
            <div>
              Un arreglo nuevo le saldria {formatPesos(quotes.protegido.precio)}: se ahorra{" "}
              {formatPesos(quotes.protegido.precio - clientQuote.precio)}.
            </div>
          </section>
          <section className="card stack">
            <ClientMessage
              text={`Hola! Como tenes el plan Protegido, el nuevo cambio de modulo${equipoName ? ` de tu ${equipoName}` : ""} te sale ${formatPesos(clientQuote.precio)} final, a precio de cliente. Un arreglo nuevo sale ${formatPesos(quotes.protegido.precio)}. Incluye ${LABOR_WARRANTY_DAYS} dias de garantia de colocacion.`}
            />
          </section>
        </div>
      ) : (
        <section className="card stack">
          <strong>El beneficio vencio el {benefit.vence.toLocaleDateString("es-AR")}</strong>
          <div>
            Corresponde un arreglo nuevo: {formatPesos(quotes.protegido.precio)} en Protegido o{" "}
            {formatPesos(quotes.esencial.precio)} en Esencial.
          </div>
        </section>
      )}

      <WarrantyPanel />

      <section className="card stack">
        <strong>Antes de dar precio de cliente, revisa</strong>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          <li>Que el comprobante diga VIGENTE y que el precio de cliente no figure como usado.</li>
          <li>Que sea el mismo equipo y la primera vez que usa el beneficio.</li>
          <li>Que solo sea la pantalla. Si hay humedad, placa danada o marco doblado, se cotiza aparte.</li>
          <li>Si fallo el modulo o la colocacion y el cliente no lo rompio, es garantia: no se le cobra.</li>
        </ul>
      </section>
    </div>
  );
}
