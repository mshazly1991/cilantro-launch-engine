import Link from "next/link";
import { createLaunchAction } from "@/app/actions";
import { getCurrentUser } from "@/lib/session";
import { canCreateLaunch } from "@/lib/rules/permissions";
import { CATEGORY_LABEL } from "@/lib/labels";
import { buttonClass, Card } from "@/components/ui";
import type { Category } from "@/lib/types";

export default async function NewLaunchPage() {
  const user = await getCurrentUser();
  if (!canCreateLaunch(user)) {
    return (
      <Card>
        <p>Only a Launch Owner can start a new launch. Switch &ldquo;Viewing as&rdquo; to Shorouk or Khadija.</p>
        <Link href="/" className="mt-4 inline-block font-semibold underline">
          Back to portfolio
        </Link>
      </Card>
    );
  }

  return (
    <main className="mx-auto max-w-xl space-y-6">
      <Link href="/" className="text-sm font-semibold hover:underline">
        ← Portfolio
      </Link>
      <h1 className="text-4xl">New Launch</h1>
      <Card>
        <form action={createLaunchAction} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Product name</span>
            <input name="name" required maxLength={200} className="w-full" placeholder="e.g. Pistachio Latte" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Category</span>
            <select name="category" required className="w-full" defaultValue="hot_beverage">
              {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Proposed price (EGP)</span>
            <input name="price" type="number" min={1} step="0.5" required className="w-full" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">The idea</span>
            <textarea name="description" rows={3} maxLength={500} className="w-full" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Target customer</span>
            <input name="targetCustomer" maxLength={200} className="w-full" placeholder="e.g. Students who want an afternoon pick-me-up" />
          </label>
          <p className="text-sm text-muted">
            The record starts in Find and bet. You add ingredients and equipment next; the tiering agent sets the tier from them. Nobody
            picks it by hand. Then the bet decision commits it to Design.
          </p>
          <button className={buttonClass}>Create Launch Record</button>
        </form>
      </Card>
    </main>
  );
}
