export interface Contact {
  name: string
  /** Only set when the role is stated on the original website. */
  role?: string
  phone: string
  email?: string
  /** Decorative role icon; the name and role are already in the text next to it. */
  image?: { src: string; alt: string }
}

const icon = (name: string) => ({ src: `/assets/images/${name}.webp`, alt: '' })

export const roleIcons = {
  technischeCommissie: icon('rol-technische-commissie'),
  liefEnLeed: icon('rol-lief-en-leed'),
}

// Contact details as published on the previous (Wix) website.
export const bestuur: Contact[] = [
  {
    name: 'Bart Staal',
    role: 'Voorzitter',
    phone: '06 – 50 63 00 59',
    email: 'fam.b.staal@gmail.com',
    image: icon('rol-voorzitter'),
  },
  {
    name: 'Rob Willemsen',
    phone: '06 – 50 65 16 48',
    email: 'coraenrobwillemsen@gmail.com',
    image: icon('rol-penningmeester'),
  },
  {
    name: 'Marijke Staal',
    role: 'Secretaresse',
    phone: '06 – 50 63 00 59',
    email: 'fam.b.staal@gmail.com',
    image: icon('rol-secretaris'),
  },
]

export const technischeCommissie: Contact[] = [
  { name: 'Paul Willemsen', phone: '06 – 14 30 72 12', image: roleIcons.technischeCommissie },
  { name: 'Henny Nijenhuis', phone: '06 – 20 66 27 72', image: roleIcons.technischeCommissie },
  { name: 'Margo Hendriks', phone: '06 – 20 26 98 01', image: roleIcons.technischeCommissie },
]

export const liefEnLeed: Contact = { name: 'Janny Schoots', phone: '06 – 14 22 20 92' }

// Short list used in the announcement on the Speelschema page.
export const tcContactpersonen = [
  { name: 'Paul', phone: '06 - 14 30 72 12' },
  { name: 'Margo', phone: '06 - 20 26 98 01' },
  { name: 'Henny', phone: '06 - 20 66 27 72' },
]
