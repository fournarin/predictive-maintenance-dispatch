import { redirect } from "next/navigation";

/** The settings open at the first file the loader reads (PHASE-2 item 4). */
export default function SettingsPage() {
  redirect("/settings/plant");
}
