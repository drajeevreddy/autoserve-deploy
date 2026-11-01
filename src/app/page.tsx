import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/db/session";
import LandingClient from "./landing-client";

export default async function LandingPage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");
  return <LandingClient />;
}
