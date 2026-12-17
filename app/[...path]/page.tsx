import { notFound } from "next/navigation";
import LoginPage from "../app/login/page";
import Workspace from "../components/Workspace";

const workspaceRoutes = new Set(["admin", "manager", "team-lead", "employee"]);

export default async function PortalRoute({
  params,
}: {
  params: Promise<{ path: string[] }>;
}) {
  const { path } = await params;
  const [section, tab] = path;

  if (section === "login") return <LoginPage />;
  if (!workspaceRoutes.has(section)) notFound();

  return <Workspace basePath={`/${section}`} initialTab={tab || "dashboard"} />;
}
