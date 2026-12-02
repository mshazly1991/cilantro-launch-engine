import Link from "next/link";
import { submitIdeaAction } from "@/app/actions";
import { getCurrentUser } from "@/lib/session";
import { canSubmitIdea, IDEA_SOURCES, SOURCE_LABEL } from "@/lib/rules/ideas";
import { CATEGORY_LABEL } from "@/lib/labels";
import { buttonClass, Card } from "@/components/ui";
import type { Category } from "@/lib/types";

export default async function SubmitIdeaPage() {
  const user = await getCurrentUser();
  const allowed = canSubmitIdea(user);
  if (!allowed.ok) {
    return (
      <Card>
        <p>{allowed.why}</p>
        <Link href="/ideas" className="mt-4 inline-block font-semibold underline">
          Back to the Idea Inbox
        </Link>
      </Card>
    );
  }

  return (
    <main className="mx-auto max-w-xl space-y-6">
      <Link href="/ideas" className="text-sm font-semibold hover:underline">
        ← Idea Inbox
      </Link>
      <h1 className="text-4xl">Submit an Idea</h1>
      <Card>
        <form action={submitIdeaAction} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">The idea, in one line</span>
            <input name="title" required minLength={5} maxLength={200} className="w-full" placeholder="e.g. Pistachio Latte for winter" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Category</span>
            <select name="category" className="w-full" defaultValue="">
              <option value="">Not sure</option>
              {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Where did it come from?</span>
            <select name="source" required className="w-full" defaultValue="customer_feedback">
              {IDEA_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">What did you see?</span>
            <textarea name="evidence" required minLength={10} rows={3} maxLength={600} className="w-full" placeholder="e.g. 40 Talabat reviews asked for it in October" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Rough menu price (EGP, optional)</span>
            <input name="price" type="number" min={1} step="0.5" className="w-full" />
          </label>
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1 text-[13px] font-semibold">Will it need… (if you know)</legend>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="newEquipment" /> New equipment
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="newIngredient" /> A new ingredient or supplier
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="newCategory" /> A category we don&rsquo;t sell yet
            </label>
          </fieldset>
          <p className="text-sm text-muted">
            Scout writes a card for your idea (an AI draft with its sources and the case against) and ranks the inbox. The monthly Launch
            Council picks; you can&rsquo;t pick your own idea.
          </p>
          <button className={buttonClass}>Submit to the Idea Inbox</button>
        </form>
      </Card>
    </main>
  );
}
