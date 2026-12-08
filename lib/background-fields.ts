export type BackgroundField = {
  key: string;
  label: string;
  placeholder: string;
  multiline?: boolean;
  hint?: string;
};

export type BackgroundSectionKey = "personal" | "character" | "story" | "expectations";

export const BACKGROUND_SECTIONS: {
  key: BackgroundSectionKey;
  title: string;
  description: string;
  fields: BackgroundField[];
}[] = [
  {
    key: "personal",
    title: "Dati del personaggio",
    description: "Le informazioni anagrafiche del personaggio che interpreterai in città.",
    fields: [
      { key: "firstName", label: "Nome", placeholder: "Es. Marco" },
      { key: "lastName", label: "Cognome", placeholder: "Es. Bellini" },
      { key: "birthDate", label: "Data di nascita", placeholder: "Es. 12/04/1994" },
      { key: "birthPlace", label: "Luogo di nascita", placeholder: "Es. Palermo, Italia" },
      { key: "residence", label: "Residenza attuale", placeholder: "Es. Mirror Park, Los Santos" },
      { key: "nationality", label: "Nazionalità", placeholder: "Es. Italiana" },
    ],
  },
  {
    key: "character",
    title: "Identità e personalità",
    description: "Chi è il tuo personaggio: aspetto, carattere, punti di forza e fragilità.",
    fields: [
      { key: "name", label: "Nome completo del personaggio", placeholder: "Nome e cognome IC" },
      { key: "age", label: "Età del personaggio", placeholder: "Es. 29" },
      { key: "height", label: "Altezza", placeholder: "Es. 182 cm" },
      { key: "appearance", label: "Aspetto fisico", placeholder: "Descrivi fisico, abbigliamento, segni particolari…", multiline: true },
      { key: "personality", label: "Carattere", placeholder: "Come si comporta, come parla, cosa lo muove…", multiline: true },
      { key: "strengths", label: "Pregi", placeholder: "Qualità e capacità del personaggio", multiline: true },
      { key: "weaknesses", label: "Difetti", placeholder: "Limiti, debolezze e conflitti interiori", multiline: true },
      { key: "fears", label: "Paure", placeholder: "Cosa teme davvero?", multiline: true },
      { key: "passions", label: "Passioni", placeholder: "Hobby, interessi, ciò che ama fare", multiline: true },
      { key: "goals", label: "Obiettivi personali", placeholder: "Cosa vuole ottenere nella sua vita?", multiline: true },
    ],
  },
  {
    key: "story",
    title: "La storia",
    description: "Il passato del personaggio: dalle origini al trasferimento a Los Santos.",
    fields: [
      { key: "infancy", label: "Infanzia", placeholder: "Dove è cresciuto, com'era la sua famiglia…", multiline: true },
      { key: "family", label: "Famiglia", placeholder: "Rapporti familiari, figure importanti, conflitti", multiline: true },
      { key: "adolescence", label: "Adolescenza", placeholder: "Esperienze formative, amicizie, errori", multiline: true },
      { key: "studies", label: "Studi", placeholder: "Percorso scolastico e formativo", multiline: true },
      { key: "work", label: "Esperienze lavorative", placeholder: "Lavori svolti, competenze acquisite", multiline: true },
      { key: "events", label: "Eventi importanti", placeholder: "Momenti che hanno cambiato la sua vita", multiline: true },
      { key: "transfer", label: "Trasferimento a Los Santos", placeholder: "Perché è arrivato in città? Cosa lascia alle spalle?", multiline: true },
      { key: "current", label: "Situazione attuale", placeholder: "Dove vive, cosa fa, con chi è in contatto", multiline: true },
      { key: "future", label: "Obiettivi futuri", placeholder: "Dove vuole arrivare?", multiline: true },
    ],
  },
  {
    key: "expectations",
    title: "Aspettative RP",
    description: "Il tipo di roleplay che vuoi vivere e il rapporto con gli altri cittadini.",
    fields: [
      { key: "rpType", label: "Tipo di RP che vuoi svolgere", placeholder: "Legale, criminale, istituzionale, misto…", multiline: true },
      { key: "ambitions", label: "Ambizioni", placeholder: "Cosa vuoi costruire con questo personaggio?", multiline: true },
      { key: "relationships", label: "Rapporto con gli altri cittadini", placeholder: "Come interagisci con chi incontri?", multiline: true },
      { key: "situations", label: "Situazioni che vorresti interpretare", placeholder: "Scene, dinamiche, conflitti che ti interessano", multiline: true },
      { key: "difficult", label: "Reazione a una situazione difficile", placeholder: "Come affronti un imprevisto o un pericolo?", multiline: true },
    ],
  },
];

export const BACKGROUND_FIELD_KEYS = BACKGROUND_SECTIONS.flatMap((section) =>
  section.fields.map((field) => `${section.key}.${field.key}`)
);
