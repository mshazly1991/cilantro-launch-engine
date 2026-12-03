"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  advanceLiveClock,
  advancePilotClock,
  completeCloseOut,
  confirmEarlyStop,
  submitIdea,
  pickIdea,
  closeCouncilMonth,
  polishScoutCard,
  askFormulator,
  applyFormulation,
  askForecaster,
  applyForecast,
  researchIdea,
  researchForecast,
  researchRecipe,
  generateStudioBrief,
  decideStudioBrief,
  askAssistant,
  editPack,
  overrideCapacity,
  prepareSetup,
  approveSetup,
  rejectSetup,
  resolveGuardianFlag,
  askCopilot,
  setUserRole,
  decideGate,
  generateMemo,
  decidePack,
  generatePacks,
  redraftPack,
  getLaunch,
  getUser,
  listStores,
  mutateLaunch,
  overrideFinance,
  overruleVeto,
  proposeGate,
  resetToSample,
  updateCategoryLimits,
  updatePilotDesign,
  objectAtGate,
  resolveDeadlock,
  demoPassMeetingTime,
  demoPassWrittenWindow,
  confirmAgentResult,
  recordTasteTest,
  recordCustomerTest,
  markUrgent,
  getControlSuggestion,
  updateRule,
  recordSpotCheck,
} from "@/lib/data/store";
import { RULES, type RuleKey } from "@/lib/rules/rulebook";
import type { GateId, GateProposal, PackTeam, Role, ThresholdMetric } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/labels";
import { PACK_TEAMS } from "@/lib/rules/packs";
import { getCurrentUser, VIEW_AS_COOKIE } from "@/lib/session";
import { canEditLimits, canEditSpec, canOverrideFinance } from "@/lib/rules/permissions";
import { egp } from "@/lib/format";
import type { Category, IdeaSource } from "@/lib/types";
import { IDEA_SOURCES } from "@/lib/rules/ideas";
import { describeStandard, validateStandard } from "@/lib/rules/standards";

const CATEGORIES: Category[] = ["hot_beverage", "cold_beverage", "food", "bakery", "dessert"];

function num(v: FormDataEntryValue | null, label: string, { min = 0 } = {}): number {
  const n = Number(String(v ?? "").trim());
  if (!Number.isFinite(n) || n < min) throw new Error(`${label} must be a number of at least ${min}.`);
  return n;
}

function text(v: FormDataEntryValue | null, label: string): string {
  const s = String(v ?? "").trim();
  if (!s) throw new Error(`${label} is required.`);
  return s.slice(0, 200);
}

/** Integrity: permission is checked on the server, not just hidden in the UI. */
async function requireEditor(launchId: string) {
  const user = await getCurrentUser();
  const launch = getLaunch(launchId);
  if (!launch) throw new Error("Launch not found.");
  if (!canEditSpec(user, launch)) throw new Error("Only a Launch Owner can edit an unlocked Launch Record.");
  return user;
}

function done(launchId: string) {
  revalidatePath(`/launches/${launchId}`);
  revalidatePath("/");
}

export async function setViewAs(userId: string) {
  if (!getUser(userId)) return;
  (await cookies()).set(VIEW_AS_COOKIE, userId, { path: "/", sameSite: "lax", httpOnly: true });
  revalidatePath("/", "layout");
}

// ---------- Idea Inbox (milestone 7): the only way a launch is created is a council pick ----------

function optionalCategory(v: FormDataEntryValue | null): Category | undefined {
  const c = String(v ?? "");
  return CATEGORIES.includes(c as Category) ? (c as Category) : undefined;
}

function optionalPrice(v: FormDataEntryValue | null): number | undefined {
  const s = String(v ?? "").trim();
  return s ? num(s, "Price", { min: 1 }) : undefined;
}

export async function submitIdeaAction(formData: FormData) {
  const user = await getCurrentUser();
  const source = String(formData.get("source")) as IdeaSource;
  if (!IDEA_SOURCES.includes(source)) throw new Error("Choose where the idea came from.");
  const idea = submitIdea(user, {
    title: text(formData.get("title"), "The idea"),
    category: optionalCategory(formData.get("category")),
    source,
    evidence: String(formData.get("evidence") ?? "").trim().slice(0, 600),
    priceEgp: optionalPrice(formData.get("price")),
    needs: {
      newEquipment: formData.get("newEquipment") === "on",
      newIngredient: formData.get("newIngredient") === "on",
      newCategory: formData.get("newCategory") === "on",
    },
  });
  await polishScoutCard(idea.id);
  revalidatePath("/ideas");
  redirect(`/ideas#${idea.id}`);
}

export async function pickIdeaAction(ideaId: string, formData: FormData) {
  const user = await getCurrentUser();
  const launch = pickIdea(user, ideaId, {
    ownerId: String(formData.get("ownerId") ?? ""),
    reason: String(formData.get("reason") ?? "").trim().slice(0, 500),
    name: String(formData.get("name") ?? "").trim().slice(0, 200) || undefined,
    category: optionalCategory(formData.get("category")),
    priceEgp: optionalPrice(formData.get("price")),
  });
  revalidatePath("/ideas");
  revalidatePath("/");
  redirect(`/launches/${launch.id}`);
}

// ---------- Web research (milestone 13): returns a message for the button to show ----------

export async function researchIdeaAction(ideaId: string): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await researchIdea(ideaId, await getCurrentUser());
    revalidatePath("/ideas");
    return r;
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

export async function researchForecastAction(launchId: string): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await researchForecast(launchId, await getCurrentUser());
    done(launchId);
    return r;
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

// ---------- Design agents (milestone 7) ----------

export async function askFormulatorAction(launchId: string) {
  askFormulator(launchId, await getCurrentUser());
  done(launchId);
}

export async function applyFormulationAction(launchId: string, formData: FormData) {
  const raw = String(formData.get("priceOption") ?? "keep");
  const recipe = formData.get("recipeOption");
  applyFormulation(launchId, await getCurrentUser(), raw === "keep" ? "keep" : Number(raw), recipe === null ? undefined : Number(recipe));
  done(launchId);
}

export async function researchRecipeAction(launchId: string): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await researchRecipe(launchId, await getCurrentUser());
    done(launchId);
    return r;
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

export async function askForecasterAction(launchId: string) {
  askForecaster(launchId, await getCurrentUser());
  done(launchId);
}

export async function applyForecastAction(launchId: string) {
  applyForecast(launchId, await getCurrentUser());
  done(launchId);
}

export async function generateStudioAction(launchId: string) {
  await generateStudioBrief(launchId, await getCurrentUser());
  done(launchId);
}

export async function decideStudioAction(launchId: string, formData: FormData) {
  const decision = formData.get("decision") === "approve" ? "approve" : "changes";
  decideStudioBrief(launchId, await getCurrentUser(), decision, String(formData.get("note") ?? "").slice(0, 500));
  done(launchId);
}

/** "Ask the Launch Engine": read and explain only. Runs on the server, so the API key never reaches the browser. */
export async function askAssistantAction(question: string, pathname: string) {
  const user = await getCurrentUser();
  const pageLaunchId = pathname.match(/^\/launches\/(L-\d{3})/)?.[1];
  try {
    return await askAssistant(user, String(question ?? ""), pageLaunchId);
  } catch (e) {
    return { intent: "other" as const, text: e instanceof Error ? e.message : "Something went wrong.", sources: [], kind: "rules" as const };
  }
}

export async function closeCouncilAction() {
  const user = await getCurrentUser();
  closeCouncilMonth(user);
  revalidatePath("/ideas");
}

export async function updateBasics(launchId: string, formData: FormData) {
  const user = await requireEditor(launchId);
  const price = num(formData.get("price"), "Price", { min: 1 });
  const capex = num(formData.get("capex"), "Capex");
  const prep = num(formData.get("prepSeconds"), "Prep time");
  const description = String(formData.get("description") ?? "").trim().slice(0, 500);
  const customer = String(formData.get("targetCustomer") ?? "").trim().slice(0, 200);
  mutateLaunch(launchId, user, "Updated product basics", (l) => {
    const changes: string[] = [];
    if (l.spec.proposedPriceEgp !== price) changes.push(`Price ${egp(l.spec.proposedPriceEgp)} → ${egp(price)}`);
    if (l.spec.capexEgp !== capex) changes.push(`Capex ${egp(l.spec.capexEgp)} → ${egp(capex)}`);
    if ((l.spec.prepSeconds ?? 0) !== prep) changes.push(`Prep time ${l.spec.prepSeconds ?? 0} → ${prep} seconds`);
    if (l.spec.description !== description) changes.push("Description edited");
    if ((l.spec.targetCustomer ?? "") !== customer) changes.push("Target customer edited");
    l.spec.proposedPriceEgp = price;
    l.spec.capexEgp = capex;
    l.spec.prepSeconds = prep;
    l.spec.description = description;
    l.spec.targetCustomer = customer;
    return changes.join("; ") || "No change";
  });
  done(launchId);
}

export async function toggleIngredient(launchId: string, index: number, field: "isNew" | "supplierIsNew") {
  const user = await requireEditor(launchId);
  mutateLaunch(launchId, user, field === "isNew" ? "Changed ingredient status" : "Changed supplier status", (l) => {
    const ing = l.spec.ingredients[index];
    if (!ing) throw new Error("Ingredient not found.");
    ing[field] = !ing[field];
    const what = field === "isNew" ? ing.name : `Supplier for ${ing.name}`;
    return `${what}: ${ing[field] ? "new" : "existing"}`;
  });
  done(launchId);
}

export async function addIngredient(launchId: string, formData: FormData) {
  const user = await requireEditor(launchId);
  const ing = {
    name: text(formData.get("name"), "Ingredient name"),
    supplier: String(formData.get("supplier") ?? "").trim().slice(0, 100) || "Existing",
    qty: num(formData.get("qty"), "Quantity"),
    unit: String(formData.get("unit") ?? "").trim().slice(0, 20) || "unit",
    unitCostEgp: num(formData.get("unitCost"), "Cost per unit"),
    isNew: formData.get("isNew") === "on",
    supplierIsNew: formData.get("supplierIsNew") === "on",
  };
  mutateLaunch(launchId, user, "Added ingredient", (l) => {
    l.spec.ingredients.push(ing);
    return `${ing.name} (${ing.isNew ? "new" : "existing"})`;
  });
  done(launchId);
}

export async function removeIngredient(launchId: string, index: number) {
  const user = await requireEditor(launchId);
  mutateLaunch(launchId, user, "Removed ingredient", (l) => {
    const [removed] = l.spec.ingredients.splice(index, 1);
    if (!removed) throw new Error("Ingredient not found.");
    return removed.name;
  });
  done(launchId);
}

export async function toggleEquipment(launchId: string, index: number) {
  const user = await requireEditor(launchId);
  mutateLaunch(launchId, user, "Changed equipment status", (l) => {
    const eq = l.spec.equipment[index];
    if (!eq) throw new Error("Equipment not found.");
    eq.isNew = !eq.isNew;
    return `${eq.name}: ${eq.isNew ? "new" : "existing"}`;
  });
  done(launchId);
}

export async function addEquipment(launchId: string, formData: FormData) {
  const user = await requireEditor(launchId);
  const eq = { name: text(formData.get("name"), "Equipment name"), isNew: formData.get("isNew") === "on" };
  mutateLaunch(launchId, user, "Added equipment", (l) => {
    l.spec.equipment.push(eq);
    return `${eq.name} (${eq.isNew ? "new" : "existing"})`;
  });
  done(launchId);
}

export async function removeEquipment(launchId: string, index: number) {
  const user = await requireEditor(launchId);
  mutateLaunch(launchId, user, "Removed equipment", (l) => {
    const [removed] = l.spec.equipment.splice(index, 1);
    if (!removed) throw new Error("Equipment not found.");
    return removed.name;
  });
  done(launchId);
}

export async function addStandard(launchId: string, formData: FormData) {
  const user = await requireEditor(launchId);
  const s = {
    attribute: text(formData.get("attribute"), "What is measured").slice(0, 60),
    target: num(formData.get("target"), "Target", { min: -1000 }),
    tolerance: num(formData.get("tolerance"), "Tolerance"),
    unit: String(formData.get("unit") ?? "").trim().slice(0, 20),
  };
  mutateLaunch(launchId, user, "Added standard", (l) => {
    const bad = validateStandard(s, l.spec.standards);
    if (bad) throw new Error(bad);
    l.spec.standards.push(s);
    return describeStandard(s);
  });
  done(launchId);
}

export async function removeStandard(launchId: string, index: number) {
  const user = await requireEditor(launchId);
  mutateLaunch(launchId, user, "Removed standard", (l) => {
    const [removed] = l.spec.standards.splice(index, 1);
    if (!removed) throw new Error("Standard not found.");
    return describeStandard(removed);
  });
  done(launchId);
}

export async function toggleScopeFlag(launchId: string, flag: "newCategory" | "newPartner") {
  const user = await requireEditor(launchId);
  mutateLaunch(launchId, user, "Changed scope", (l) => {
    l.spec[flag] = !l.spec[flag];
    const label = flag === "newCategory" ? "New category" : "New partner";
    return `${label}: ${l.spec[flag] ? "yes" : "no"}`;
  });
  done(launchId);
}

/** Integrity rule 8: only a Finance person overrides the Finance agent, with a written reason. */
export async function overrideFinanceBlock(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  if (!canOverrideFinance(user)) throw new Error("Only a Finance person can override a Finance block.");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);
  if (reason.length < 10) throw new Error("Write a reason of at least 10 characters.");
  overrideFinance(launchId, user, reason);
  done(launchId);
}

export async function updateLimitsAction(category: Category, formData: FormData) {
  const user = await getCurrentUser();
  if (!canEditLimits(user)) throw new Error("Only Finance can change the limits.");
  if (!CATEGORIES.includes(category)) throw new Error("Unknown category.");
  const minMarginPct = num(formData.get("minMargin"), "Minimum margin");
  const priceBandMinEgp = num(formData.get("bandMin"), "Lowest price");
  const priceBandMaxEgp = num(formData.get("bandMax"), "Highest price");
  if (minMarginPct > 100) throw new Error("Minimum margin can't be above 100%.");
  if (priceBandMaxEgp < priceBandMinEgp) throw new Error("Highest price must be at least the lowest price.");
  updateCategoryLimits(user, category, { minMarginPct, priceBandMinEgp, priceBandMaxEgp });
  revalidatePath("/", "layout");
}

// ---------- gates (permissions are enforced inside the data store) ----------

const GATE_IDS: GateId[] = ["G0", "G1", "G2", "G3", "G4"];
const PROPOSALS: GateProposal[] = ["scale", "iterate", "stop", "keep", "fix", "kill"];

function gateId(g: string): GateId {
  if (!GATE_IDS.includes(g as GateId)) throw new Error("Unknown gate.");
  return g as GateId;
}

export async function proposeGateAction(launchId: string, gate: string, formData: FormData) {
  const user = await getCurrentUser();
  const p = formData.get("proposal");
  const proposal = p ? (String(p) as GateProposal) : undefined;
  if (proposal && !PROPOSALS.includes(proposal)) throw new Error("Unknown proposal.");
  proposeGate(launchId, user, gateId(gate), proposal, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

export async function decideGateAction(launchId: string, gate: string, formData: FormData) {
  const user = await getCurrentUser();
  const decision = String(formData.get("decision"));
  if (decision !== "approve" && decision !== "veto") throw new Error("Choose approve or veto.");
  decideGate(launchId, user, gateId(gate), decision, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

export async function overruleVetoAction(launchId: string, gate: string, approvalId: string, formData: FormData) {
  const user = await getCurrentUser();
  overruleVeto(launchId, user, gateId(gate), approvalId, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

// ---------- pilot design ----------

const METRICS: ThresholdMetric[] = ["uplift_vs_control_pct", "attachment_pct", "units_per_store_day", "complaints_per_1000"];

const lockReason = (formData: FormData) => String(formData.get("lockReason") ?? "").slice(0, 500) || undefined;

export async function savePilotSetup(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  const valid = new Set(listStores().map((s) => s.id));
  const test = formData.getAll("test").map(String).filter((s) => valid.has(s));
  const control = formData.getAll("control").map(String).filter((s) => valid.has(s));
  const duration = num(formData.get("duration"), "Duration", { min: 1 });
  const stopRule = String(formData.get("stopRule") ?? "").trim().slice(0, 300);
  updatePilotDesign(
    launchId,
    user,
    "Updated pilot design",
    (pd) => {
      pd.testStoreIds = test;
      pd.controlStoreIds = control;
      pd.durationDays = duration;
      pd.stopRule = stopRule;
      return `Test ${test.join(", ") || "none"}; control ${control.join(", ") || "none"}; ${duration} days`;
    },
    lockReason(formData),
  );
  done(launchId);
}

export async function addThreshold(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  const metric = String(formData.get("metric")) as ThresholdMetric;
  if (!METRICS.includes(metric)) throw new Error("Pick a metric.");
  const operator = formData.get("operator") === "<=" ? "<=" : ">=";
  const value = num(formData.get("value"), "Value", { min: -1000 });
  updatePilotDesign(
    launchId,
    user,
    "Added pass threshold",
    (pd) => {
      pd.thresholds.push({ metric, operator, value });
      return `${metric} ${operator} ${value}`;
    },
    lockReason(formData),
  );
  done(launchId);
}

export async function removeThreshold(launchId: string, index: number, formData: FormData) {
  const user = await getCurrentUser();
  updatePilotDesign(
    launchId,
    user,
    "Removed pass threshold",
    (pd) => {
      const [t] = pd.thresholds.splice(index, 1);
      if (!t) throw new Error("Threshold not found.");
      return `${t.metric} ${t.operator} ${t.value}`;
    },
    lockReason(formData),
  );
  done(launchId);
}

// ---------- team packs (permissions are enforced inside the data store) ----------

function packTeam(t: string): PackTeam {
  if (!PACK_TEAMS.includes(t as PackTeam)) throw new Error("Unknown team.");
  return t as PackTeam;
}

export async function generatePacksAction(launchId: string) {
  const user = await getCurrentUser();
  await generatePacks(launchId, user);
  done(launchId);
}

export async function decidePackAction(launchId: string, team: string, formData: FormData) {
  const user = await getCurrentUser();
  const decision = String(formData.get("decision"));
  if (decision !== "approve" && decision !== "changes") throw new Error("Choose approve or ask for changes.");
  decidePack(launchId, user, packTeam(team), decision, String(formData.get("note") ?? "").slice(0, 500));
  done(launchId);
}

export async function redraftPackAction(launchId: string, team: string, formData?: FormData) {
  const user = await getCurrentUser();
  await redraftPack(launchId, user, packTeam(team), formData?.get("confirmOverwrite") === "on");
  done(launchId);
}

// ---------- pilot readout (permissions are enforced inside the data store) ----------

export async function generateMemoAction(launchId: string) {
  const user = await getCurrentUser();
  await generateMemo(launchId, user);
  done(launchId);
}

export async function advancePilotClockAction(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  advancePilotClock(launchId, user, num(formData.get("days"), "Days", { min: 1 }));
  done(launchId);
}

// ---------- Day-30 / Day-90 review (permissions are enforced inside the data store) ----------

export async function advanceLiveClockAction(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  advanceLiveClock(launchId, user, num(formData.get("days"), "Days", { min: 1 }));
  done(launchId);
}

// ---------- spec alignment: capacity, pack edits, publishing, early stop, close-out, roles ----------
// Every permission is enforced inside the data store, not only hidden in the UI.

export async function overrideCapacityAction(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  overrideCapacity(launchId, user, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

export async function editPackAction(launchId: string, team: string, formData: FormData) {
  const user = await getCurrentUser();
  editPack(launchId, user, packTeam(team), String(formData.get("content") ?? "").slice(0, 20000));
  done(launchId);
}

export async function prepareSetupAction(launchId: string) {
  const user = await getCurrentUser();
  prepareSetup(launchId, user);
  done(launchId);
}

export async function askCopilotAction(launchId: string, question: string) {
  const user = await getCurrentUser();
  try {
    return { ok: true as const, answer: await askCopilot(launchId, user, String(question ?? "")) };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Something went wrong." };
  }
}

export async function resolveFlagAction(launchId: string, flagId: string, formData: FormData) {
  const user = await getCurrentUser();
  resolveGuardianFlag(launchId, user, flagId, String(formData.get("note") ?? "").slice(0, 500));
  done(launchId);
}

export async function decideSetupAction(launchId: string, listId: string, formData: FormData) {
  const user = await getCurrentUser();
  if (formData.get("decision") === "approve") approveSetup(launchId, user, listId);
  else rejectSetup(launchId, user, listId, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

export async function confirmEarlyStopAction(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  confirmEarlyStop(launchId, user, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

export async function completeCloseOutAction(launchId: string, key: string) {
  const user = await getCurrentUser();
  if (key !== "deactivate" && key !== "clear_stock") throw new Error("Unknown task.");
  completeCloseOut(launchId, user, key);
  done(launchId);
}

const ROLES = Object.keys(ROLE_LABEL) as Role[];

export async function setUserRoleAction(userId: string, formData: FormData) {
  const user = await getCurrentUser();
  const role = String(formData.get("role")) as Role;
  if (!ROLES.includes(role)) throw new Error("Unknown role.");
  setUserRole(user, userId, role);
  revalidatePath("/", "layout");
}

// ---------- Should tests: meetings, deadlocks, tests, urgency, controls, rules, spot-check ----------

export async function objectAction(launchId: string, gate: string, formData: FormData) {
  const user = await getCurrentUser();
  objectAtGate(launchId, user, gateId(gate), String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

export async function resolveDeadlockAction(launchId: string, gate: string, formData: FormData) {
  const user = await getCurrentUser();
  const decision = String(formData.get("decision"));
  if (decision !== "approve" && decision !== "reject") throw new Error("Choose approve or reject.");
  resolveDeadlock(launchId, user, gateId(gate), decision, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

export async function demoPassMeetingTimeAction(launchId: string, gate: string) {
  const user = await getCurrentUser();
  demoPassMeetingTime(launchId, user, gateId(gate));
  done(launchId);
}

export async function demoPassWrittenWindowAction(launchId: string, gate: string) {
  const user = await getCurrentUser();
  demoPassWrittenWindow(launchId, user, gateId(gate));
  done(launchId);
}

export async function confirmAgentAction(launchId: string, agent: string) {
  const user = await getCurrentUser();
  confirmAgentResult(launchId, user, agent);
  done(launchId);
}

export async function recordTasteTestAction(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  const result = String(formData.get("result"));
  if (result !== "good" && result !== "rework" && result !== "reject") throw new Error("Choose Good, Rework or Reject.");
  recordTasteTest(launchId, user, result, String(formData.get("note") ?? "").slice(0, 300));
  done(launchId);
}

export async function recordCustomerTestAction(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  recordCustomerTest(
    launchId,
    user,
    num(formData.get("score"), "Score"),
    num(formData.get("people"), "Customers", { min: 1 }),
    String(formData.get("note") ?? "").slice(0, 300),
  );
  done(launchId);
}

export async function markUrgentAction(launchId: string, formData: FormData) {
  const user = await getCurrentUser();
  markUrgent(launchId, user, String(formData.get("reason") ?? "").slice(0, 500));
  done(launchId);
}

/** Applies the Pilot Analyst's suggestion. A person decides; the pilot-design rules (and lock) still apply. */
export async function useSuggestedControlsAction(launchId: string) {
  const user = await getCurrentUser();
  const suggestion = getControlSuggestion(launchId);
  if (suggestion.length === 0) throw new Error("No suggestion: pick test stores first.");
  updatePilotDesign(launchId, user, "Used the suggested control stores", (pd) => {
    pd.controlStoreIds = suggestion;
    return `Control ${suggestion.join(", ")} (suggested by the Pilot Analyst)`;
  });
  done(launchId);
}

export async function updateRuleAction(key: string, formData: FormData) {
  const user = await getCurrentUser();
  if (!RULES.some((r) => r.key === key)) throw new Error("Unknown rule.");
  updateRule(user, key as RuleKey, num(formData.get("value"), "Value"));
  revalidatePath("/", "layout");
}

export async function recordSpotCheckAction(eventId: string, formData: FormData) {
  const user = await getCurrentUser();
  const verdict = String(formData.get("verdict"));
  if (verdict !== "correct" && verdict !== "error") throw new Error("Choose correct or error.");
  recordSpotCheck(user, eventId, verdict, String(formData.get("note") ?? "").slice(0, 500));
  revalidatePath("/spot-check");
  revalidatePath("/audit");
}

export async function resetDemoData() {
  const user = await getCurrentUser();
  resetToSample(user);
  revalidatePath("/", "layout");
}
