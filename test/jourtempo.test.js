import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import * as jt from "../index.js";

// Réponse réelle de l'API dans la nuit du 6 au 7 décembre 2026, après son passage de minuit.
const perime_apres = "2026-12-08T12:00:00+01:00";
const donnees = {
  "tempo.json": { attribution: "Source : RTE ; via Jour Tempo", perime_apres,
    aujourdhui: { date: "2026-12-07", code: "rouge" }, demain: { date: "2026-12-08", code: "inconnu" },
    calendrier: { "2026-12-05": "bleu", "2026-12-06": "bleu", "2026-12-07": "rouge" },
    saison: { compteurs: { rouge: { restants: 19 }, blanc: { restants: 31 }, bleu: { restants: 221 } } } },
  "ejp.json": { attribution: "Source : EDF ; via Jour Tempo", perime_apres,
    aujourdhui: { date: "2026-12-07", code: "normal" }, demain: { date: "2026-12-08", code: "ejp" },
    jours: { "2026-12-06": { ejp: true }, "2026-12-07": { ejp: false }, "2026-12-08": { ejp: true } } },
  "pp.json": { attribution: "Source : RTE ; via Jour Tempo", perime_apres, demain: { date: "2026-12-08", code: "attente" } },
};
let appels = 0;
const fetchImpl = async (url) => { appels++; return { ok: true, json: async () => donnees[url.split("/").pop()] }; };
const a = (iso, autre = {}) => ({ fetchImpl, maintenant: new Date(iso), ...autre });

beforeEach(() => { jt.viderCache(); appels = 0; });

test("couleurs, compteurs et mémoire", async () => {
  const o = a("2026-12-07T08:00:00+01:00");
  assert.equal(await jt.couleurAujourdhui(o), "rouge");
  assert.equal(await jt.couleurDemain(o), "inconnu");
  assert.equal(await jt.joursRestants("rouge", o), 19);
  assert.equal(appels, 1);
});

test("Tempo bascule à 6 h, pas à minuit", async () => {
  for (const heure of ["00:08", "03:00", "05:59"]) {
    const o = a(`2026-12-07T${heure}:00+01:00`);
    assert.equal(await jt.couleurAujourdhui(o), "bleu", heure);
    assert.equal(await jt.couleurDemain(o), "rouge", heure);
  }
  assert.equal(await jt.couleurAujourdhui(a("2026-12-07T06:00:00+01:00")), "rouge");
});

test("la pointe EJP finit à 1 h", async () => {
  assert.equal(await jt.ejpAujourdhui(a("2026-12-07T00:30:00+01:00")), true);
  assert.equal(await jt.ejpDemain(a("2026-12-07T00:30:00+01:00")), false);
  assert.equal(await jt.ejpAujourdhui(a("2026-12-07T01:00:00+01:00")), false);
  assert.equal(await jt.ejpDemain(a("2026-12-07T01:00:00+01:00")), true);
  assert.equal(await jt.ppDemain(a("2026-12-07T01:00:00+01:00")), null);
  assert.match(await jt.attribution("pp.json", a("2026-12-07T01:00:00+01:00")), /Jour Tempo/);
});

test("nuits de changement d'heure", async () => {
  const calendrier = { "2027-03-27": "bleu", "2027-03-28": "blanc", "2026-10-24": "bleu", "2026-10-25": "blanc" };
  const f = async () => ({ ok: true, json: async () => ({ calendrier, perime_apres: "2099-01-01T00:00:00+01:00" }) });
  for (const [instant, attendu] of [["2027-03-28T05:59:00+02:00", "bleu"], ["2027-03-28T06:00:00+02:00", "blanc"],
    ["2026-10-25T05:59:00+01:00", "bleu"], ["2026-10-25T06:00:00+01:00", "blanc"]]) {
    jt.viderCache();
    assert.equal(await jt.couleurAujourdhui(a(instant, { fetchImpl: f })), attendu, instant);
  }
});

test("un programme lancé la nuit voit l'annonce du matin", async () => {
  assert.equal(await jt.couleurDemain(a("2026-12-07T08:00:00+01:00")), "inconnu");
  const annonce = { ...donnees["tempo.json"], demain: { date: "2026-12-08", code: "rouge" } };
  const f = async () => ({ ok: true, json: async () => annonce });
  assert.equal(await jt.couleurDemain(a("2026-12-07T10:45:00+01:00", { fetchImpl: f })), "rouge");
});

test("source en panne : inconnu, jamais l'ancienne couleur", async () => {
  const o = a("2026-12-08T12:30:00+01:00");
  assert.equal(await jt.couleurAujourdhui(o), "inconnu");
  assert.equal(await jt.ejpAujourdhui(o), null);
});

// --- Audit du 17/12/2026 : pannes, données périmées, PP de demain, heure relue après la réponse ---

test("panne sans mémoire : inconnu ou null, sans exception", async () => {
  const pannes = [
    async () => { throw new TypeError("fetch failed"); },
    async () => ({ ok: false, status: 500, json: async () => ({}) }),
    async () => ({ ok: true, json: async () => { throw new SyntaxError("JSON"); } }),
  ];
  for (const f of pannes) {
    jt.viderCache();
    const o = a("2026-12-07T08:00:00+01:00", { fetchImpl: f });
    assert.equal(await jt.couleurAujourdhui(o), "inconnu");
    assert.equal(await jt.couleurDemain(o), "inconnu");
    assert.equal(await jt.ejpAujourdhui(o), null);
    assert.equal(await jt.ppDemain(o), null);
    assert.equal(await jt.joursRestants("rouge", o), null);
  }
});

test("panne après une bonne lecture : la réponse sert tant qu'elle est valable", async () => {
  assert.equal(await jt.couleurAujourdhui(a("2026-12-07T08:00:00+01:00")), "rouge");
  const panne = async () => { throw new TypeError("fetch failed"); };
  assert.equal(await jt.couleurAujourdhui(a("2026-12-07T09:00:00+01:00", { fetchImpl: panne })), "rouge");
  assert.equal(await jt.couleurAujourdhui(a("2026-12-08T12:01:00+01:00", { fetchImpl: panne })), "inconnu");
});

test("panne : au plus une lecture par minute, et une seule pour des appels simultanés", async () => {
  let n = 0;
  const panne = async () => { n++; throw new TypeError("fetch failed"); };
  for (const s of ["00", "10", "20", "50"]) await jt.couleurAujourdhui(a(`2026-12-07T08:00:${s}+01:00`, { fetchImpl: panne }));
  assert.equal(n, 1);
  await jt.couleurAujourdhui(a("2026-12-07T08:01:05+01:00", { fetchImpl: panne }));
  assert.equal(n, 2);
  jt.viderCache();
  appels = 0;
  await Promise.all([1, 2, 3].map(() => jt.couleurAujourdhui(a("2026-12-07T08:00:00+01:00"))));
  assert.equal(appels, 1);
});

test("compteur et PP périmés : null", async () => {
  const ppRouge = { ...donnees["pp.json"], demain: { date: "2026-12-08", code: "pp" }, calendrier: { "2026-12-08": "pp" } };
  const f = async (url) => ({ ok: true, json: async () => (url.endsWith("pp.json") ? ppRouge : donnees["tempo.json"]) });
  const o = a("2026-12-08T12:30:00+01:00", { fetchImpl: f });
  assert.equal(await jt.joursRestants("rouge", o), null);
  assert.equal(await jt.ppDemain(o), null);
});

test("PP demain juste après minuit : le lendemain du calendrier, pas le jour en cours", async () => {
  const nuit = { ...donnees["pp.json"], aujourdhui: { date: "2026-12-07", code: "pp" }, demain: { date: "2026-12-08", code: "pp" },
    calendrier: { "2026-12-07": "pp", "2026-12-08": "pp", "2026-12-09": "non-pp" } };
  const f = async () => ({ ok: true, json: async () => nuit });
  assert.equal(await jt.ppDemain(a("2026-12-08T00:05:00+01:00", { fetchImpl: f })), false);
});

test("sans date de validité, compteur absent ou faux booléen : rien n'est garanti", async () => {
  const { perime_apres: _, ...sans } = donnees["tempo.json"];
  const f = async () => ({ ok: true, json: async () => sans });
  assert.equal(await jt.couleurAujourdhui(a("2026-12-07T08:00:00+01:00", { fetchImpl: f })), "inconnu");
  jt.viderCache();
  const nul = { ...donnees["tempo.json"], saison: { compteurs: { rouge: { restants: null } } } };
  const g = async () => ({ ok: true, json: async () => nul });
  assert.equal(await jt.joursRestants("rouge", a("2026-12-07T08:00:00+01:00", { fetchImpl: g })), null);
  jt.viderCache();
  const texte = { ...donnees["ejp.json"], aujourdhui: {}, demain: {}, jours: { "2026-12-07": { ejp: "false" } } };
  const h = async () => ({ ok: true, json: async () => texte });
  assert.equal(await jt.ejpAujourdhui(a("2026-12-07T08:00:00+01:00", { fetchImpl: h })), null);
});

test("le calendrier passe avant un bloc contradictoire", async () => {
  const faux = { ...donnees["tempo.json"], aujourdhui: { date: "2026-12-07", code: "bleu" } };
  const f = async () => ({ ok: true, json: async () => faux });
  assert.equal(await jt.couleurAujourdhui(a("2026-12-07T08:00:00+01:00", { fetchImpl: f })), "rouge");
});

test("une lecture commencée à 5 h 59 et finie à 6 h donne la couleur de 6 h", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.parse("2026-12-07T05:59:59+01:00") });
  const lente = async (url) => {
    t.mock.timers.tick(2000); // la réponse arrive deux secondes plus tard
    return { ok: true, json: async () => donnees[url.split("/").pop()] };
  };
  assert.equal(await jt.couleurAujourdhui({ fetchImpl: lente }), "rouge");
});

test("une lecture qui ne répond pas est abandonnée au bout de 15 secondes", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.parse("2026-12-07T08:00:00+01:00") });
  const muette = (url, init) => new Promise((_, refuse) => init.signal.addEventListener("abort", () => refuse(new Error("abandon"))));
  const resultat = jt.couleurAujourdhui({ fetchImpl: muette });
  t.mock.timers.tick(15000);
  assert.equal(await resultat, "inconnu");
});
