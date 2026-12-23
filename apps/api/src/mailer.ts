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

type Content = {
  to: string
  subject: string
  intro: string
  link?: { label: string; url: string }
  note: string
}

// Le prénom saisi n'apparaît jamais : quelqu'un pourrait y glisser un message
// et se servir de Regissia pour écrire à des inconnus.
function layout({ to, subject, intro, link, note }: Content): Email {
  return {
    to,
    subject,
    text: [intro, ...(link ? [`${link.label} :\n${link.url}`] : []), note, 'Regissia'].join('\n\n'),
    html: `<!doctype html>
<html lang="fr">
<body style="margin:0;padding:32px 16px;background:#f8eef4;color:#2b0b25;font:17px/1.5 'Trebuchet MS',sans-serif">
<div style="max-width:480px;margin:0 auto;padding:32px;background:#fff;border-radius:20px">
<p style="margin:0 0 24px;font-size:24px;font-weight:700;color:#3a0d32">Regissia</p>
<p style="margin:0 0 24px">${intro}</p>
${link ? `<p style="margin:0 0 24px"><a href="${link.url}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#ffd447;color:#2b0b25;font-weight:700;text-decoration:none">${link.label}</a></p>` : ''}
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
    // Après un #, le jeton reste dans le navigateur et n'entre dans aucun journal.
    link: { label: 'Confirmer mon adresse', url: `${appUrl}/verifier-email#token=${token}` },
    note: 'Ce lien est valable une heure. Si vous n’avez pas créé de compte, ne cliquez pas et ignorez cet e-mail.',
  })
}

export function existingAccountEmail(to: string, appUrl: string): Email {
  return layout({
    to,
    subject: 'Vous avez déjà un compte Regissia',
    intro: 'Quelqu’un, sans doute vous, a voulu créer un compte avec cette adresse. Vous en avez déjà un.',
    link: { label: 'Se connecter', url: `${appUrl}/connexion` },
    note: 'Si ce n’était pas vous, ignorez cet e-mail : rien n’a changé sur votre compte.',
  })
}

export function resetPasswordEmail(to: string, appUrl: string, token: string): Email {
  return layout({
    to,
    subject: 'Choisissez un nouveau mot de passe',
    intro: 'Vous avez demandé à changer le mot de passe de votre compte Regissia.',
    link: { label: 'Choisir un mot de passe', url: `${appUrl}/nouveau-mot-de-passe#token=${token}` },
    note: 'Ce lien est valable une heure et ne sert qu’une fois. Si vous n’avez rien demandé, ignorez cet e-mail : votre mot de passe ne change pas.',
  })
}

export function passwordChangedEmail(to: string, appUrl: string): Email {
  return layout({
    to,
    subject: 'Votre mot de passe a changé',
    intro: 'Le mot de passe de votre compte Regissia vient d’être changé. Vos autres appareils ont été déconnectés.',
    link: { label: 'Ce n’était pas moi', url: `${appUrl}/mot-de-passe-oublie` },
    note: 'Si c’était bien vous, vous n’avez rien à faire. Sinon, choisissez tout de suite un nouveau mot de passe.',
  })
}

export function accountDeletedEmail(to: string): Email {
  return layout({
    to,
    subject: 'Votre compte Regissia est supprimé',
    intro: 'Votre compte et ses données viennent d’être supprimés, à votre demande.',
    note: 'Vous ne recevrez plus d’e-mail de notre part. Merci d’avoir essayé Regissia.',
  })
}

// Le nom de l'organisation n'apparaît pas non plus : il est choisi librement.
export function invitationEmail(to: string, appUrl: string, token: string): Email {
  return layout({
    to,
    subject: 'Activez votre compte Regissia',
    intro: 'Une organisation vous a ajouté un compte sur Regissia. Ouvrez le lien pour voir laquelle et choisir votre mot de passe.',
    link: { label: 'Activer mon compte', url: `${appUrl}/invitation#token=${token}` },
    note: 'Ce lien est valable 7 jours et ne sert qu’une fois. Si vous n’attendiez pas ce message, ignorez-le : aucun compte ne sera créé.',
  })
}

export function invitedExistingAccountEmail(to: string, appUrl: string): Email {
  return layout({
    to,
    subject: 'Vous avez déjà un compte Regissia',
    intro: 'Une organisation a voulu vous ajouter un compte avec cette adresse. Vous en avez déjà un, et un compte n’appartient qu’à une seule organisation.',
    link: { label: 'Se connecter', url: `${appUrl}/connexion` },
    note: 'Rien n’a changé sur votre compte. Pour rejoindre cette organisation, demandez-lui d’utiliser une autre adresse.',
  })
}
