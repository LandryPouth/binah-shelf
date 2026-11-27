import { ReaderShell } from "@/components/shell/reader-shell";

export default function ReaderLayout({ children }: { children: React.ReactNode }) {
  return <ReaderShell>{children}</ReaderShell>;
}
