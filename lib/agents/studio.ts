/**
 * Studio agent (Prepare, Level 1: draft only). Writes image and video briefs (shot list, framing, copy
 * overlay) from the locked record and the approved Marcom pack. Making the images needs an image tool later.
 * With ANTHROPIC_API_KEY set Claude writes it; otherwise a clearly labelled template. Marcom approves;
 * the agent never publishes anything customer-facing.
 */
import type { Launch } from "@/lib/types";
import { CATEGORY_LABEL } from "@/lib/labels";
import { aiConnected, askClaude, describeError } from "@/lib/agents/claude";
import type { PackDraft } from "@/lib/agents/brief";

/** The first bullet under a "## Heading" of the Marcom pack. */
function section(pack: string, heading: string): string | undefined {
  const lines = pack.split("\n");
  const at = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (at < 0) return undefined;
  const bullet = lines.slice(at + 1).find((l) => l.trim().startsWith("- "));
  return bullet?.trim().slice(2).replace(/\*\*/g, "");
}

export function templateStudio(launch: Launch, marcomPack: string): string {
  const key = section(marcomPack, "Key Message") ?? `New at Cilantro: ${launch.name}.`;
  const hero = launch.spec.ingredients.slice(0, 3).map((i) => i.name.replace(/ \(to source\)$/, "")).join(", ") || "[from the recipe]";
  const cold = launch.category === "cold_beverage";
  return [
    `## Hero Image`,
    `- ${launch.name} alone, three-quarter angle, on a cream surface. Natural daylight from the left.`,
    `- Props: the key ingredients (${hero}), kept small and out of focus.`,
    `- ${cold ? "Condensation on the cup; ice visible." : "A little steam or a fresh cut so it looks just made."}`,
    ``,
    `## Shot List`,
    `1. Hero shot (above).`,
    `2. Close-up of the texture.`,
    `3. In a guest's hand at the counter, cup or plate with the Cilantro logo facing the camera.`,
    `4. Pairing shot with a coffee on the table.`,
    ``,
    `## Framing and Formats`,
    `- Instagram post 4:5 (1080 × 1350), story 9:16 (1080 × 1920), Talabat and app tile 1:1.`,
    `- Leave the top third clear on the story for the copy overlay.`,
    `- Cream and Coffee Brown backgrounds; one Happy Yellow accent at most.`,
    ``,
    `## Copy Overlay`,
    `- "${key}"`,
    `- Price is shown only as approved on the record. [Marcom to confirm]`,
    `- Arabic overlay: [Marcom to write from the approved Arabic menu copy]`,
    ``,
    `## 15-Second Video`,
    `1. 0–3 s: hands build or pour ${launch.name}.`,
    `2. 3–10 s: the hero moment, slow push-in.`,
    `3. 10–15 s: the copy overlay and the Cilantro logo (unchanged).`,
    ``,
    `## Before Anything Is Used`,
    `- Marcom approves this brief. Nothing is published by the agent.`,
    `- Pilot stores only during the pilot (${CATEGORY_LABEL[launch.category]}). No mass media, so the result stays clean.`,
    `- No health or allergen claims unless Quality confirms them.`,
  ].join("\n");
}

const SYSTEM = `You are the Studio agent for Cilantro, a café chain in Egypt. You write a short image and video brief for a photographer and a video editor, from a locked Launch Record and the approved Marcom pack.

Rules:
- Use only facts in the record and the Marcom pack. Never invent claims, prices or allergens. Where something is missing, write "[To confirm: ...]" and name who confirms it.
- Never set or change the price. Never say anything is approved or published: Marcom approves this brief.
- Brand: cream background, Coffee Brown, at most one Happy Yellow accent, the logo unchanged.
- Output only the brief in simple markdown: "## " headings in Title Case, "- " bullets, "1. " steps, **bold** for key values. No tables, no code blocks, no top-level title.
- Keep the sections of the starting draft. Under 300 words.`;

export async function draftStudio(launch: Launch, marcomPack: string): Promise<PackDraft> {
  const starter = templateStudio(launch, marcomPack);
  if (!aiConnected()) return { content: starter, source: "template", fallbackReason: "AI not connected" };
  try {
    const { text, model } = await askClaude(
      SYSTEM,
      [
        `<launch_record>`,
        JSON.stringify({ id: launch.id, name: launch.name, category: CATEGORY_LABEL[launch.category], description: launch.spec.description, ingredients: launch.spec.ingredients.map((i) => i.name) }, null, 2),
        `</launch_record>`,
        `<approved_marcom_pack>`,
        marcomPack,
        `</approved_marcom_pack>`,
        `<starting_draft>`,
        starter,
        `</starting_draft>`,
      ].join("\n"),
    );
    return { content: text, source: "ai", model };
  } catch (e) {
    return { content: starter, source: "template", fallbackReason: describeError(e) };
  }
}
