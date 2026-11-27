import { getRequestConfig } from "next-intl/server";

// Français uniquement pour le MVP ; l'anglais viendra avec un segment [locale].
export default getRequestConfig(async () => ({
  locale: "fr",
  messages: (await import("../messages/fr.json")).default,
}));
