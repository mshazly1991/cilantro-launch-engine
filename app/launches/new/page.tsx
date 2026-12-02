import { redirect } from "next/navigation";

/** Milestone 7: every launch comes through the Idea Inbox. "New launch" became "Submit an idea". */
export default function NewLaunchPage() {
  redirect("/ideas/new");
}
