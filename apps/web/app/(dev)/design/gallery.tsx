"use client";

/*
 * Dev-only gallery: the copy below is sample content from the mockup boards, not
 * product copy (it never reaches a production build), so it does not go through
 * next-intl messages.
 */
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { BentoGrid, Tile, TileLabel } from "@binah/ui/components/bento";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { GlassBar } from "@binah/ui/components/glass-bar";
import { MatchPill } from "@binah/ui/components/match-pill";
import { Overlay } from "@binah/ui/components/overlay";
import { Rail, RailItem } from "@binah/ui/components/rail";
import { Switch } from "@binah/ui/components/switch";
import { TapRow } from "@binah/ui/components/tap-row";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

type Sheet = "filters" | "receive" | "copy" | "pay" | "notifications" | "addresses" | "long" | "logout" | "number" | null;

const BOOKS = [
  { title: "Les Impatientes", author: "Djaïli Amadou Amal" },
  { title: "Ville cruelle", author: "Mongo Beti" },
  { title: "L’enfant noir", author: "Camara Laye" },
  { title: "Une vie de boy", author: "Ferdinand Oyono" },
  { title: "Le Ventre de l’Atlantique", author: "Fatou Diome" },
  { title: "Au bonheur des ogres", author: "Daniel Pennac" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Row({ title, detail, on }: { title: string; detail: string; on?: boolean }) {
  const [checked, setChecked] = useState(on ?? true);
  return (
    <div className="flex items-center gap-3.5 border-b border-line py-3.5">
      <span className="min-w-0 flex-1">
        <b className="font-medium">{title}</b>
        <span className="block text-[12.5px] text-muted">{detail}</span>
      </span>
      <Switch checked={checked} onCheckedChange={setChecked} aria-label={title} />
    </div>
  );
}

export function DesignGallery() {
  const [sheet, setSheet] = useState<Sheet>(null);
  const [condition, setCondition] = useState("new");
  const [bar, setBar] = useState(false);
  const show = (next: Sheet) => () => setSheet(next);
  const close = (open: boolean) => {
    if (!open) setSheet(null);
  };

  return (
    <main className="mx-auto max-w-330 px-4.5 pt-8 pb-32 desktop:px-10">
      <h1 className="font-serif text-[40px] leading-none">Composants partagés</h1>
      <p className="mt-2 text-sm text-muted">Galerie de développement (absente en production). Page « 1b » de la maquette : chaque ligne ouvre son état.</p>

      <Section title="Overlay — drawer en mobile, dialog sur ordinateur">
        <TapRow label="Recherche" value="Filtres" hint="Recherche-filtres-mobile" onClick={show("filters")} />
        <TapRow label="Recevoir" value="Livraison à domicile" extra="1 500 F" onClick={show("receive")} />
        <TapRow label="L’exemplaire" value="Neuf · 2 photos de la boutique" onClick={show("copy")} />
        <TapRow label="Payer avec" value="Orange Money · 6 90 •• •• 56" onClick={show("pay")} />
        <TapRow value="Ce qu’on vous envoie" hint="Commandes, demandes, prix" onClick={show("notifications")} />
        <TapRow value="Adresses" hint="Maison · Bastos, et 1 autre" onClick={show("addresses")} />
        <TapRow value="Contenu plus haut que l’écran" hint="Défile dans la feuille, jamais la page" onClick={show("long")} />
        <TapRow value="Lien (TapRow href)" hint="Une ligne peut être un lien" href="#overlays" />
      </Section>

      <Section title="AlertOverlay — drawer en mobile, centrée sur ordinateur">
        <div className="flex flex-wrap gap-2.5">
          <Button variant="outline" onClick={show("logout")}>
            Se déconnecter
          </Button>
          <Button variant="outline" onClick={show("number")}>
            Changer de numéro
          </Button>
        </div>
      </Section>

      <Section title="BookCover — photo ou couverture générée">
        <div className="grid grid-cols-3 gap-4 desktop:grid-cols-6">
          {BOOKS.map((book) => (
            <BookCover key={book.title} title={book.title} author={book.author} className="w-full" />
          ))}
        </div>
      </Section>

      <Section title="MatchPill et Rail">
        <Rail aria-label="Pour vous">
          {BOOKS.map((book, index) => (
            <RailItem key={book.title} className="w-32">
              <BookCover title={book.title} author={book.author} className="w-full" />
              <MatchPill percent={94 - index * 6} label="pour vous" className="mt-2" />
            </RailItem>
          ))}
        </Rail>
      </Section>

      <Section title="BentoGrid et Tile — accueil connecté seulement">
        <BentoGrid>
          <Tile w={2} h={2} variant="ink">
            <TileLabel>En route</TileLabel>
            <p className="mt-auto font-serif text-[28px] leading-tight">Les Impatientes arrive demain</p>
          </Tile>
          <Tile href="#bento">
            <TileLabel>Étagère</TileLabel>
            <p className="mt-auto font-serif text-2xl">12 envies</p>
          </Tile>
          <Tile variant="sky">
            <TileLabel>Demandes</TileLabel>
            <p className="mt-auto font-serif text-2xl">3 réponses</p>
          </Tile>
          <Tile w={2}>
            <TileLabel>Similaires</TileLabel>
            <p className="mt-auto text-sm text-muted">Tuile large</p>
          </Tile>
        </BentoGrid>
      </Section>

      <Section title="Toasts — le logo dans une tuile, bleu pour une information">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => toast.info("Vous êtes déconnecté.", { description: "À bientôt parmi les livres." })}>
            Information
          </Button>
          <Button variant="outline" onClick={() => toast.success("Compte créé.", { description: "Bienvenue, Aïcha." })}>
            Réussite
          </Button>
          <Button variant="outline" onClick={() => toast.error("Connexion impossible.", { description: "Vérifiez votre connexion internet." })}>
            Échec
          </Button>
          <Button variant="outline" onClick={() => toast.warning("Votre panier expire dans 2 min.")}>
            Avertissement
          </Button>
          <Button
            variant="outline"
            onClick={() => toast.info("Livre ajouté à votre étagère.", { action: { label: "Voir", onClick: () => {} } })}
          >
            Avec action
          </Button>
          <Button variant="outline" onClick={() => toast.loading("Envoi de la commande…")}>
            Attente
          </Button>
        </div>
      </Section>

      <Section title="GlassBar — barre fixe en verre">
        <Button variant="outline" onClick={() => setBar((value) => !value)}>
          {bar ? "Masquer la barre" : "Afficher la barre"}
        </Button>
      </Section>

      {bar ? (
        <GlassBar>
          <span className="flex-1">
            <b className="font-serif text-2xl font-normal">7 500 F</b>
            <span className="block text-xs text-muted">Page 237 · Bastos</span>
          </span>
          <Button className="h-11.5 px-5.5">Ajouter au panier</Button>
        </GlassBar>
      ) : null}

      <Overlay
        open={sheet === "filters"}
        onOpenChange={close}
        title="Filtres"
        closeLabel="Fermer"
        footer={<Button className="h-11.5" onClick={() => setSheet(null)}>Voir 24 exemplaires</Button>}
      >
        <p className="text-[12.5px] text-muted">État</p>
        <ToggleGroup type="single" value={condition} onValueChange={(value) => value && setCondition(value)} className="mt-2">
          <ToggleGroupItem value="new">Neuf</ToggleGroupItem>
          <ToggleGroupItem value="good">Bon état</ToggleGroupItem>
          <ToggleGroupItem value="fair">État correct</ToggleGroupItem>
        </ToggleGroup>
        <p className="mt-5 text-[12.5px] text-muted">Prix · 1 000 à 6 500 F</p>
        <Row title="Retrait possible près de Bastos" detail="Recevoir" on={false} />
      </Overlay>

      <Overlay
        open={sheet === "receive"}
        onOpenChange={close}
        title="Recevoir le livre"
        description="Adresse enregistrée : Bastos, rue 1.839. Changez-la au paiement."
        closeLabel="Fermer"
      >
        <TapRow value="Livraison à domicile" hint="Demain, 9 h – 18 h" extra="1 500 F" onClick={() => setSheet(null)} />
        <TapRow value="Retrait à la boutique" hint="Page 237 · Bastos, dès aujourd’hui" extra="Gratuit" onClick={() => setSheet(null)} />
      </Overlay>

      <Overlay
        open={sheet === "copy"}
        onOpenChange={close}
        title="L’exemplaire"
        description="Neuf, jamais lu, tel qu’il sort de chez l’éditeur."
        closeLabel="Fermer"
        wide
      >
        <div className="grid grid-cols-2 gap-3">
          <BookCover title="Les Impatientes" author="Djaïli Amadou Amal" className="w-full" />
          <BookCover title="Les Impatientes" className="w-full" />
        </div>
      </Overlay>

      <Overlay
        open={sheet === "pay"}
        onOpenChange={close}
        title="Payer avec"
        description="Vous validez sur votre téléphone. Binah Shelf ne voit jamais votre code secret."
        closeLabel="Fermer"
      >
        <TapRow value="Orange Money" hint="6 90 •• •• 56 · habituel" onClick={() => setSheet(null)} />
        <TapRow value="MTN Mobile Money" hint="6 77 •• •• 12" onClick={() => setSheet(null)} />
      </Overlay>

      <Overlay open={sheet === "notifications"} onOpenChange={close} title="Ce qu’on vous envoie" closeLabel="Fermer">
        <Row title="Vos commandes" detail="Confirmée, en route, livrée" />
        <Row title="Réponses à vos demandes" detail="Quand un libraire trouve votre livre" />
        <Row title="Baisses de prix" detail="Sur les livres de votre étagère" on={false} />
      </Overlay>

      <Overlay
        open={sheet === "addresses"}
        onOpenChange={close}
        title="Adresses"
        closeLabel="Fermer"
        footer={<Button className="h-11.5" onClick={() => setSheet(null)}>+ Ajouter une adresse</Button>}
      >
        <TapRow value="Maison · Bastos" hint="Rue 1.839, portail bleu après la pharmacie" extra="Par défaut" onClick={() => setSheet(null)} />
        <TapRow value="Bureau · Centre administratif" hint="Immeuble Ministère, 3e étage" onClick={() => setSheet(null)} />
      </Overlay>

      <Overlay open={sheet === "long"} onOpenChange={close} title="Contenu long" closeLabel="Fermer">
        {Array.from({ length: 30 }, (_, index) => (
          <TapRow key={index} value={`Ligne ${index + 1}`} hint="La feuille défile, la page derrière reste fixe" onClick={() => {}} />
        ))}
      </Overlay>

      <AlertOverlay
        open={sheet === "logout"}
        onOpenChange={close}
        title="Se déconnecter ?"
        description="Votre panier et votre étagère restent enregistrés. Pour revenir : votre email et votre mot de passe, ou Google."
        cancelLabel="Rester"
        confirmLabel="Se déconnecter"
        destructive
        onConfirm={() => setSheet(null)}
      />

      <AlertOverlay
        open={sheet === "number"}
        onOpenChange={close}
        title="Changer de numéro ?"
        description="Pour protéger votre argent, on envoie un code à 6 chiffres sur WhatsApp, au numéro actuel (6 99 •• •• 21). Ensuite, les versements sont suspendus 48 h et l’équipe Binah Shelf vous appelle pour confirmer."
        cancelLabel="Garder ce numéro"
        confirmLabel="Recevoir le code sur WhatsApp"
        onConfirm={() => setSheet(null)}
      />
    </main>
  );
}
