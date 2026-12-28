// Recorrido completo del comprobante de garantia contra una base vacia de prueba (ver .github/workflows/build.yml).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import pg from "pg";
import { chromium } from "playwright-core";

const BASE = "http://localhost:3000";
const { hostname } = new URL(process.env.DATABASE_URL);
assert.equal(hostname, "localhost", "Esta prueba solo corre contra una base local");

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query(readFileSync("db/schema.sql", "utf8"));
await db.query("CREATE TABLE usuarios_bunker (username TEXT, password TEXT, role TEXT)");
await db.query("INSERT INTO usuarios (username, password, role) VALUES ('jefe', 'prueba', 'admin'), ('empleada', 'prueba', 'user')");
for (const [orden, estado] of [["2612-1", "Listo"], ["2612-2", "Listo"], ["2612-3", "No Salio"]]) {
  await db.query(
    `INSERT INTO equipos (tipo_reparacion, marca, modelo, tecnico, monto, nombre_cliente, telefono, nro_orden, fecha, hora, estado)
     VALUES ('modulo', 'samsung', 'A15', 'otro', 62000, 'Ana Prueba', '0380 412-3456', $1, CURRENT_DATE, '10:00', $2)`,
    [orden, estado]
  );
}

mkdirSync("capturas", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });

async function login(username) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(`${BASE}/login`);
  await page.fill("#username", username);
  await page.fill("#password", "prueba");
  await page.click("button[type=submit]");
  await page.waitForURL((url) => url.pathname !== "/login");
  return page;
}

async function create(page, orden, plan) {
  await page.goto(`${BASE}/simulador_planes`);
  const form = page.locator("form", { hasText: "Generar comprobante" });
  await form.locator("[name=nro_orden]").fill(orden);
  await form.locator("[name=plan]").selectOption(plan);
  await form.locator("button").click();
  return form;
}

const status = (page) => page.locator(".warranty-status").innerText();
const page = await login("empleada");

// Guion
await page.goto(`${BASE}/simulador_planes`);
await page.getByLabel("Equipo").fill("Samsung A15");
await page.getByLabel("Costo del modulo hoy").fill("17.700");
const text = await page.locator("main").innerText();
for (const expected of ["Que decirle al cliente", "te sale $62.000 final", "hoy serian $32.000", "Esencial a $45.000"]) {
  assert.ok(text.includes(expected), `Falta en el guion: ${expected}`);
}
await page.screenshot({ path: "capturas/simulador.png", fullPage: true });

// Rechazos
assert.match(await (await create(page, "9999-9", "protegido")).getByRole("alert").innerText(), /No existe la orden/);
assert.match(await (await create(page, "2612-3", "protegido")).getByRole("alert").innerText(), /No Salio/);

// Protegido vigente
await create(page, "2612-1", "protegido");
await page.waitForURL("**/garantia/*");
const url = page.url();
assert.equal(await status(page), "VIGENTE");
const whatsapp = await page.getByText("Enviar por WhatsApp").getAttribute("href");
assert.ok(whatsapp.startsWith("https://wa.me/5493804123456?text="), whatsapp);
assert.ok(decodeURIComponent(whatsapp).endsWith(url), "El mensaje no lleva el enlace del comprobante");
assert.equal(await page.getByText("Anular comprobante").count(), 0, "La empleada no debe poder anular");
assert.match(await (await create(page, "2612-1", "esencial")).getByRole("alert").innerText(), /ya tiene comprobante/);

// Lo que ve el cliente, sin usuario y desde un celular
const client = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await client.goto(url);
const clientText = await client.locator("main").innerText();
assert.equal(await status(client), "VIGENTE");
assert.ok(clientText.includes("Ana P."));
assert.ok(!(await client.content()).includes("412-3456"), "El telefono no debe ser publico");
assert.ok(!(await client.content()).includes("Ana Prueba"), "El apellido no debe ser publico");
assert.ok(!clientText.includes("Ya uso el precio") && !clientText.includes("WhatsApp"));
await client.screenshot({ path: "capturas/cliente.png", fullPage: true });
await client.pdf({ path: "capturas/comprobante.pdf", format: "A4" });

// El QR se lee y lleva a la misma pagina
await client.addScriptTag({ url: "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js" });
const decoded = await client.evaluate(async () => {
  const image = new Image();
  const svg = new XMLSerializer().serializeToString(document.querySelector(".warranty-qr svg"));
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: 400, height: 400 });
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, 400, 400);
  context.drawImage(image, 0, 0, 400, 400);
  return window.jsQR(context.getImageData(0, 0, 400, 400).data, 400, 400)?.data;
});
assert.equal(decoded, url);

// Vencimientos: ultimo dia incluido, dia siguiente no
const setDates = (colocacion, beneficio) =>
  db.query(
    `UPDATE garantias SET vence_colocacion = (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + $1::int,
       vence_beneficio = (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + $2::int WHERE nro_orden = '2612-1'`,
    [colocacion, beneficio]
  );
await setDates(-1, 0);
await client.reload();
assert.equal(await status(client), "VIGENTE");
await setDates(-1, -1);
await client.reload();
assert.equal(await status(client), "VENCIDA");
await setDates(-1, 30);

// Beneficio usado una sola vez
await page.goto(url);
await page.getByText("Ya uso el precio de cliente").click();
await page.getByText("usado el").waitFor();
await client.reload();
assert.equal(await status(client), "VENCIDA");

// Esencial, busqueda por orden y anulacion
await create(page, "2612-2", "esencial");
await page.waitForURL("**/garantia/*");
assert.equal(await status(page), "SIN GARANTIA DE COLOCACION");
const admin = await login("jefe");
await admin.goto(`${BASE}/simulador_planes`);
const search = admin.locator("form", { hasText: "Ver garantia" });
await search.locator("[name=nro_orden]").fill("2612-2");
await search.locator("button").click();
await admin.waitForURL("**/garantia/*");
await admin.getByText("Anular comprobante").click();
await admin.getByText("ANULADA").waitFor();
await create(admin, "2612-2", "protegido");
await admin.waitForURL("**/garantia/*");
assert.equal(await status(admin), "VIGENTE");

// Sin usuario no se puede generar, y un codigo inventado no existe
await client.goto(`${BASE}/simulador_planes`);
assert.equal(new URL(client.url()).pathname, "/login");
assert.equal((await client.goto(`${BASE}/garantia/inventado`)).status(), 404);

await browser.close();
await db.end();
console.log("Comprobante de garantia: todo bien");
