import { SignOutButton } from "@/components/auth/sign-out-button";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

/** A placeholder until 02-06 builds the account page; the sign-out button already works. */
export default function AccountPage() {
  return (
    <>
      <PlaceholderPage page="account" />
      <div className="flex justify-center pb-12 desktop:justify-start">
        <SignOutButton />
      </div>
    </>
  );
}
