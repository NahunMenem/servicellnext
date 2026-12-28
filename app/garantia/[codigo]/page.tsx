import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import qrcode from "qrcode-generator";
import { cancelGarantiaAction, markBenefitUsedAction } from "@/app/garantia-actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PrintButton } from "@/components/print-button";
import { getSession } from "@/lib/auth";
import { GARANTIA_PLANS, getGarantia, type Garantia } from "@/lib/garantias";
import { formatPesos } from "@/lib/repair-plans";

export const metadata: Metadata = {
  title: "Garantia Servicell",
  robots: { index: false, follow: false },
  referrer: "no-referrer"
};

function formatDate(value: string) {
  return value.split("-").reverse().join("/");
}

// La pagina es publica: muestra solo el nombre y la inicial del apellido, nunca el telefono.
function shortName(value: string) {
  const [first = "", second] = value.trim().split(/\s+/);
  return second ? `${first} ${second[0].toUpperCase()}.` : first;
}

function getStatus(garantia: Garantia) {
  if (garantia.anulada) return { texto: "ANULADA", vigente: false };
  if (garantia.colocacion_vigente || garantia.beneficio_vigente) return { texto: "VIGENTE", vigente: true };
  if (!garantia.vence_colocacion) return { texto: "SIN GARANTIA DE COLOCACION", vigente: false };
  return { texto: "VENCIDA", vigente: false };
}

function getBenefitText(garantia: Garantia) {
  if (garantia.beneficio_usado_en) return `usado el ${formatDate(garantia.beneficio_usado_en)}`;
  const vence = formatDate(garantia.vence_beneficio ?? "");
  return garantia.beneficio_vigente ? `vigente hasta el ${vence}` : `vencio el ${vence}`;
}

function buildWhatsAppUrl(garantia: Garantia, url: string) {
  const digits = garantia.telefono.replace(/\D/g, "").replace(/^0+/, "").replace(/^54/, "").replace(/^9(?=\d{10}$)/, "");
  // Si el telefono no tiene los 10 digitos, WhatsApp deja elegir el contacto a mano.
  const phone = digits.length === 10 ? `549${digits}` : "";
  const text = `Hola ${shortName(garantia.nombre_cliente).split(" ")[0]}! Este es el comprobante del arreglo de tu ${garantia.equipo} en Servicell. Ahi podes ver hasta cuando te cubre: ${url}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export default async function GarantiaPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const [garantia, session, requestHeaders] = await Promise.all([getGarantia(codigo), getSession(), headers()]);

  if (!garantia) {
    notFound();
  }

  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
  const url = `${protocol}://${host}/garantia/${garantia.codigo}`;
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const status = getStatus(garantia);

  return (
    <main className="receipt-page">
      <div className="receipt-actions no-print" style={{ flexWrap: "wrap" }}>
        {session ? (
          <>
            <Link className="button secondary" href="/simulador_planes">
              Volver
            </Link>
            {garantia.anulada ? null : (
              <a className="button" href={buildWhatsAppUrl(garantia, url)} rel="noreferrer" target="_blank">
                Enviar por WhatsApp
              </a>
            )}
          </>
        ) : null}
        <PrintButton label="Guardar PDF o imprimir" />
      </div>

      <section className="receipt-paper">
        <div className="receipt-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt="Servicell"
            className="receipt-logo"
            src="https://res.cloudinary.com/dqsacd9ez/image/upload/v1775083849/logo_1_cd2ojk.png"
          />
          <div><strong>SERVICELL</strong></div>
          <div>Av. Rivadavia esq. San Martin</div>
          <div>Cel: 3804717316 - La Rioja</div>
        </div>

        <div className="receipt-separator" />

        <div className="receipt-center">
          <div>Plan {GARANTIA_PLANS[garantia.plan].nombre}</div>
          <div className={status.vigente ? "warranty-status valid no-print" : "warranty-status no-print"}>{status.texto}</div>
        </div>

        <div className="receipt-data">
          <p><strong>Cliente:</strong> {shortName(garantia.nombre_cliente)}</p>
          <p><strong>Equipo:</strong> {garantia.equipo}</p>
          <p><strong>Orden N°:</strong> {garantia.nro_orden}</p>
          <p><strong>Fecha:</strong> {formatDate(garantia.fecha)}</p>
          <p><strong>Precio:</strong> {formatPesos(Number(garantia.precio))}</p>
          {garantia.vence_colocacion ? (
            <p>
              <strong>Garantia de colocacion:</strong>{" "}
              {garantia.colocacion_vigente ? "vigente hasta el" : "hasta el"} {formatDate(garantia.vence_colocacion)}
            </p>
          ) : null}
          {garantia.vence_beneficio ? (
            <p><strong>Precio de cliente:</strong> {getBenefitText(garantia)}</p>
          ) : null}
        </div>

        <div className="receipt-separator" />

        <div className="receipt-note">
          {garantia.vence_colocacion ? (
            <p>Garantia de colocacion: si falla el trabajo de colocacion, se arregla sin cargo.</p>
          ) : (
            <p>Este plan no incluye garantia de colocacion.</p>
          )}
          {garantia.vence_beneficio ? (
            <p>
              Precio de cliente: si la pantalla se rompe de nuevo, la cambiamos una sola vez en este mismo equipo a un
              precio reducido, segun lo que cueste el modulo ese dia. No es gratis. Si hay humedad, placa dañada o marco
              doblado, eso se cotiza aparte.
            </p>
          ) : null}
          <p>El modulo tiene ademas la garantia legal por falla de fabrica.</p>
        </div>

        <div className="receipt-center">
          <div className="warranty-qr" dangerouslySetInnerHTML={{ __html: qr.createSvgTag({ scalable: true, margin: 4 }) }} />
          <div className="receipt-help">Escanea el codigo para ver si sigue vigente.</div>
        </div>
      </section>

      {session && !garantia.anulada ? (
        <div className="receipt-actions no-print" style={{ flexWrap: "wrap", marginTop: 16 }}>
          {garantia.beneficio_vigente ? (
            <form action={markBenefitUsedAction}>
              <input name="codigo" type="hidden" value={garantia.codigo} />
              <ConfirmSubmitButton question="El cliente ya uso el precio de cliente? No se puede deshacer.">
                Ya uso el precio de cliente
              </ConfirmSubmitButton>
            </form>
          ) : null}
          {session.role === "admin" ? (
            <form action={cancelGarantiaAction}>
              <input name="codigo" type="hidden" value={garantia.codigo} />
              <ConfirmSubmitButton className="button danger" question="Anular este comprobante? No se puede deshacer.">
                Anular comprobante
              </ConfirmSubmitButton>
            </form>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
