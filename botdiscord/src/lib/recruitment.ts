import type { BandoQuestion } from "./bandi";

export const STAFF_INTERVIEW_CHANNEL_ID = "1579487316442087538";
export const RECRUITMENT_CITIZEN_ROLE_ID = "1579487311996002326";

const staffIntro = "Sono aperte le candidature per lo staff di Riverside RP. Compila il modulo per candidarti.";

function question(key: string, label: string, style: BandoQuestion["style"] = "short"): BandoQuestion {
  return { key, label, style, required: true };
}

const common = [
  question("nome_cognome", "Nome e cognome"),
  question("eta", "Età"),
  question("discord_nick", "Nickname Discord"),
];

export const RECRUITMENT_BANDI = [
  {
    key: "staff", label: "Staff", emoji: "📋", title: "MODULO CANDIDATURA STAFF", description: staffIntro,
    menuDescription: "Moderazione del server FiveM, assistenza ai giocatori e gestione delle segnalazioni.",
    panelChannelId: "1579487316442087537", destinationChannelId: "1579487316882358309",
    reviewRoleId: "1579487312004259894", grantRoleIds: [] as string[],
    questions: [
      ...common,
      question("tempo_fivem", "Da quanto tempo giochi su FiveM?"),
      question("staff_esperienza", "Hai già ricoperto un ruolo all'interno di uno Staff? Se sì, quale ruolo e per quanto tempo?", "long"),
      question("ore_giorno", "Quante ore al giorno puoi dedicare concretamente allo Staff?"),
      question("fasce_orarie", "In quali fasce orarie sei maggiormente disponibile?"),
      question("motivazione", "Per quale motivo vuoi entrare a far parte del nostro Staff?", "long"),
    ],
  },
  {
    key: "streamer", label: "Streamer", emoji: "🎥", title: "CANDIDATURA STREAMER RIVERSIDE",
    description: "Presenta il tuo canale e la tua attività per entrare nel programma creator di Riverside RP.",
    menuDescription: "Programma creator: streaming e produzione di contenuti per Riverside RP.",
    panelChannelId: "1579487315829727280", destinationChannelId: "1579487316882358309",
    reviewRoleId: "1579487312012644363", grantRoleIds: ["1579487312004259897"],
    questions: [
      ...common,
      question("tempo_fivem", "Da quanto tempo giochi a FiveM?"),
      question("piattaforma", "Su quale piattaforma trasmetti? (Twitch, YouTube, TikTok, Kick o altro)"),
      question("link_canale", "Inserisci il link al tuo canale principale."),
      question("tempo_streaming", "Da quanto tempo fai streaming o crei contenuti?"),
      question("follower", "Quanti follower/iscritti possiedi attualmente?"),
      question("media_spettatori", "Qual è la tua media spettatori durante una diretta?"),
    ],
  },
] as const;
