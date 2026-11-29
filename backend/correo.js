// Envio de correos con Gmail (cuenta de notificaciones de la plataforma).
// SMTP_USER y SMTP_PASS (contrasena de aplicacion) estan en el .env, nunca en Git.
const nodemailer = require('nodemailer');

const transporte = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

async function enviarCorreo({ para, asunto, texto, html }) {
  return transporte.sendMail({
    from: `"JoluxIA" <${process.env.SMTP_USER}>`,
    to: para,
    subject: asunto,
    text: texto,
    html,
  });
}

module.exports = { enviarCorreo };