import nodemailer from 'nodemailer'

export type Email = { to: string; subject: string; text: string; html: string }
export type SendEmail = (email: Email) => Promise<void>

export function createSmtpMailer(smtpUrl: string, from: string): SendEmail {
  const transport = nodemailer.createTransport({
    url: smtpUrl,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  return async (email) => {
    await transport.sendMail({ from, ...email })
  }
}

type Content = { to: string; subject: string; intro: string; action: string; url: string; note: string }

// Le prénom saisi n'apparaît jamais : quelqu'un pourrait y glisser un message
// et se servir de Regissia pour écrire à des inconnus.
function layout({ to, subject, intro, action, url, note }: Content): Email {
  return {
    to,
    subject,
    text: `${intro}\n\n${action} :\n${url}\n\n${note}\n\nRegissia`,
    html: `<!doctype html>
<html lang="fr">
<body style="margin:0;padding:32px 16px;background:#f8eef4;color:#2b0b25;font:17px/1.5 'Trebuchet MS',sans-serif">
<div style="max-width:480px;margin:0 auto;padding:32px;background:#fff;border-radius:20px">
<p style="margin:0 0 24px;font-size:24px;font-weight:700;color:#3a0d32">Regissia</p>
<p style="margin:0 0 24px">${intro}</p>
<p style="margin:0 0 24px"><a href="${url}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#ffd447;color:#2b0b25;font-weight:700;text-decoration:none">${action}</a></p>
<p style="margin:0;font-size:15px;color:#5e4a59">${note}</p>
</div>
</body>
</html>`,
  }
}

export function verificationEmail(to: string, appUrl: string, token: string): Email {
  return layout({
    to,
    subject: 'Confirmez votre adresse e-mail',
    intro: 'Il ne reste qu’une étape pour créer votre compte Regissia : confirmer votre adresse e-mail.',
    action: 'Confirmer mon adresse',
    // Après un #, le jeton reste dans le navigateur et n'entre dans aucun journal.
    url: `${appUrl}/verifier-email#token=${token}`,
    note: 'Ce lien est valable une heure. Si vous n’avez pas créé de compte, ne cliquez pas et ignorez cet e-mail.',
  })
}

export function existingAccountEmail(to: string, appUrl: string): Email {
  return layout({
    to,
    subject: 'Vous avez déjà un compte Regissia',
    intro: 'Quelqu’un, sans doute vous, a voulu créer un compte avec cette adresse. Vous en avez déjà un.',
    action: 'Se connecter',
    url: `${appUrl}/connexion`,
    note: 'Si ce n’était pas vous, ignorez cet e-mail : rien n’a changé sur votre compte.',
  })
}
