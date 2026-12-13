import { test, beforeEach } from "node:test";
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
  const f = async () => ({ ok: true, json: async () => ({ calendrier }) });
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
