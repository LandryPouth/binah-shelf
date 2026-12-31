import { TermsPending } from "@/components/legal/terms-pending";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { awaitsTerms } from "@/lib/terms-page";

export default async function SellerMoneyPage() {
  if (await awaitsTerms("seller")) return <TermsPending />;
  return <PlaceholderPage page="sellerMoney" />;
}
