// Correo saliente de Avania Marketing. Mismo buzón SMTP de Hostinger que Avania Setex y Space, en el .env:
// SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (y opcional MAIL_FROM). Se copian con scripts/correo.sh (lo ejecuta Pascual).
import nodemailer from 'nodemailer';

export const PUBLIC_URL = process.env.PUBLIC_URL || 'https://marketing.goavania.com';
export const mailEnabled = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
let transport = null;
const transporter = () => (transport ??= nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 465),
  secure: Number(process.env.SMTP_PORT || 465) === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
}));
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Envía un correo ya maquetado (html + texto). Lanza si falla o si el servidor rechaza la dirección.
export async function sendMail({ to, subject, html, text }) {
  if (!mailEnabled()) throw Object.assign(new Error('El correo no está configurado en este servidor (falta ejecutar scripts/correo.sh).'), { status: 409 });
  const info = await transporter().sendMail({ from: process.env.MAIL_FROM || `Avania Marketing <${process.env.SMTP_USER}>`, to, subject, html, text });
  const rejected = (info.rejected ?? []).length;
  console.log(`[email] ${rejected ? 'RECHAZADO' : 'enviado'}: ${subject} · ${String(info.response ?? '').slice(0, 60)}`);
  if (rejected) throw new Error('El servidor de correo ha rechazado alguna dirección.');
  return true;
}

// Plantilla común (la misma línea que los correos de Space): logo, tarjeta blanca y pie.
export const layout = (inner) => `<!doctype html><html lang="es"><body style="margin:0;background:#f3f4f6;font:15px/1.55 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#111827">
  <div style="max-width:600px;margin:0 auto;padding:24px 14px">
    <p style="margin:0 0 14px"><img src="${PUBLIC_URL}/brand/avania-light.png" alt="avania" height="26" style="height:26px;vertical-align:bottom;border:0"> <span style="font-weight:800;font-size:12px;letter-spacing:.06em;color:#8a8a8a">MARKETING</span></p>
    <div style="background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:22px">${inner}</div>
    <p style="font-size:12px;color:#6b7280;margin:14px 0 0">Avania Marketing · Resumen automático de Contenidos. Se cambia en Ajustes.</p>
  </div></body></html>`;
