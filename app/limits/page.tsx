import { redirect } from "next/navigation";

/** The Finance limits now live on the Rules page with every other team's rules. */
export default function LimitsPage() {
  redirect("/rules");
}
