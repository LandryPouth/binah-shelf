import { PrivateSection } from "@/components/auth/private-section";
import { routes } from "@/lib/navigation";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PrivateSection section={routes.account}>{children}</PrivateSection>;
}
