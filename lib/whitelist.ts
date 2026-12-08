import "server-only";

const STOPWORDS = new Set([
  "che", "cosa", "come", "dove", "quando", "perché", "perche", "quindi", "anche", "sono", "essere",
  "avere", "viene", "vengono", "della", "delle", "degli", "dello", "nella", "nelle", "negli", "nello",
  "questo", "questa", "questi", "queste", "quello", "quella", "quelli", "quelle", "proprio", "propria",
  "sempre", "senza", "durante", "dopo", "prima", "allora", "oppure", "ovvero", "cioè", "cioe", "sulla",
  "sulle", "sugli", "sullo", "dalla", "dalle", "dagli", "dallo", "degli", "loro", "suo", "sua", "suoi",
  "sue", "nostro", "vostro", "molto", "molta", "molti", "molte", "poco", "può", "puo", "possono",
  "deve", "devono", "bisogna", "essere", "viene", "fare", "fatto", "ogni", "altri", "altre", "altro",
  "altra", "delle", "degli", "dello", "della", "delle", "nell", "dell", "sull", "dall", "l'", "un'",
  "per", "con", "tra", "fra", "non", "più", "piu", "già", "gia", "verrà", "viene", "vada", "vanno",
]);

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(value: string) {
  return normalize(value)
    .split(" ")
    .filter((t) => t.length > 3 && !STOPWORDS.has(t));
}

/**
 * Valutazione automatica indicativa della risposta aperta: confronta i concetti
 * chiave con la risposta attesa. Il punteggio è di supporto, la decisione finale
 * resta sempre allo staff.
 */
export function evaluateAnswer(expected: string, actual: string) {
  const answer = tokens(actual);
  const expectedTokens = Array.from(new Set(tokens(expected)));

  if (answer.length < 6 || actual.trim().length < 30 || expectedTokens.length === 0) {
    return false;
  }

  const answerSet = new Set(answer);
  let matched = 0;

  for (const token of expectedTokens) {
    if (answerSet.has(token)) {
      matched += 1;
      continue;
    }
    const prefix = token.slice(0, Math.max(4, Math.min(6, token.length - 1)));
    if (answer.some((a) => a.startsWith(prefix) || token.startsWith(a.slice(0, 5)))) {
      matched += 1;
    }
  }

  const ratio = matched / Math.min(expectedTokens.length, 14);
  return ratio >= 0.22;
}

export function gradeWhitelist(
  questions: { id: string; question: string; correctAnswer: string }[],
  answers: Record<string, string>
) {
  let score = 0;
  const results = questions.map((q) => {
    const isCorrect = evaluateAnswer(q.correctAnswer, answers[q.id] ?? "");
    if (isCorrect) score += 1;
    return { questionId: q.id, isCorrect };
  });
  return { score, maxScore: questions.length, results };
}
