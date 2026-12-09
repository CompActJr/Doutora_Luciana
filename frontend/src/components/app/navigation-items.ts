export const attendanceItems = [
  { href: "/respostas", label: "Respostas" },
  { href: "/conhecimento", label: "Conhecimento" },
  { href: "/assistente", label: "Assistente" },
] as const;

export function isAttendancePath(pathname: string) {
  return attendanceItems.some(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
}

export const primaryItems = [
  { href: "/dashboard", label: "Início", icon: "dashboard" },
  { href: "/agenda", label: "Agenda", icon: "calendar" },
  { href: "/respostas", label: "Atendimento", icon: "responses" },
  { href: "/configuracoes/integracoes", label: "Integrações", icon: "plug" },
] as const;

export const mobileItems = [
  ...primaryItems.slice(0, 3),
  { href: "/simulador", label: "Simulador", icon: "chat" },
  { href: "/mais", label: "Mais", icon: "menu" },
] as const;

export function isNavigationActive(pathname: string, href: string) {
  if (href === "/respostas") return isAttendancePath(pathname);
  if (href === "/mais") return pathname === "/mais" || pathname.startsWith("/configuracoes/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function accountInitials(name: string) {
  return name.trim().split(/\s+/).filter((part) => !/^dra?\.?$/i.test(part))
    .slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}
