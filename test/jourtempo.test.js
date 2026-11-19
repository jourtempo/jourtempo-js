import { test } from "node:test";
import assert from "node:assert/strict";
import * as jt from "../index.js";

const demain = new Date(Date.now() + 86400000).toISOString();
const donnees = {
  "tempo.json": { attribution: "Source : RTE ; via Jour Tempo", perime_apres: demain,
    aujourdhui: { code: "bleu" }, demain: { code: "rouge" },
    saison: { compteurs: { rouge: { restants: 21 }, blanc: { restants: 42 }, bleu: { restants: 221 } } } },
  "ejp.json": { attribution: "Source : EDF ; via Jour Tempo", perime_apres: demain, demain: { code: "ejp" } },
  "pp.json": { attribution: "Source : RTE ; via Jour Tempo", perime_apres: demain, demain: { code: "attente" } },
};
let appels = 0;
const fetchImpl = async (url) => { appels++; const f = url.split("/").pop(); return { ok: true, json: async () => donnees[f] }; };

test("couleurs, compteurs et mémoire", async () => {
  jt.viderCache(); appels = 0;
  assert.equal(await jt.couleurAujourdhui({ fetchImpl }), "bleu");
  assert.equal(await jt.couleurDemain({ fetchImpl }), "rouge");
  assert.equal(await jt.joursRestants("rouge", { fetchImpl }), 21);
  assert.equal(appels, 1);
});

test("EJP et PP", async () => {
  jt.viderCache();
  assert.equal(await jt.ejpDemain({ fetchImpl }), true);
  assert.equal(await jt.ppDemain({ fetchImpl }), null);
  assert.match(await jt.attribution("pp.json", { fetchImpl }), /Jour Tempo/);
});
