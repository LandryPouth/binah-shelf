import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { fullBleed, fullScreen, homeTitle, homeBlock } from "./home-section";

/** Digits above and under the code on each wheel: enough to fill the section when they have stopped. */
const AROUND = 5;
/** The wheels before the code's own and after them: a wall wider than the widest screen. */
const BEFORE = 5;
const AFTER = 11;
/** How far each wheel rolls before it stops, in digits; neighbours never go alike. */
const SPIN = [3, -2, 3, -3, 2, -3, 2] as const;
/** When each sentence lights up (s): one after the other, the last with the code in place. */
const LIT = [0.8, 1.3, 1.8] as const;
/** The code stops digit by digit (s), and each one locks as it stops. */
const STOPS = 0.3;
const LOCKS = 1;

/** The digits of a wheel, the one it stops on in the middle. */
const wheel = (digit: number) => Array.from({ length: AROUND * 2 + 1 }, (_, place) => (((digit + place - AROUND) % 10) + 10) % 10);

/** One wheel of the wall. `code`: it stops on a digit of the code, in the ochre of the prices. */
function Wheel({ digit, index, code = false }: { digit: number; index: number; code?: boolean }) {
  return (
    <div className={cn("flex w-(--wheel) shrink-0 justify-center", code && "motion-safe:animate-bs-lock")} style={code ? { animationDelay: `${LOCKS + index * STOPS}s` } : undefined}>
      <div
        className="motion-safe:animate-bs-wheel"
        style={
          {
            "--spin": `${(SPIN[index % SPIN.length]! * 100) / (AROUND * 2 + 1)}%`,
            // The code stops digit by digit, after the wall.
            animationDelay: `${code ? 0.05 + index * STOPS : 0.05}s`,
          } as CSSProperties
        }
      >
        {wheel(digit).map((value, place) => (
          <span key={place} className={cn("block", code && place === AROUND ? "text-illustration-ochre" : "text-accent/45")}>
            {value}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * What a buyer fears most, answered: the money waits until the book is in hand. The section is a wall of
 * digits, from edge to edge, that rolls as the section arrives; four wheels stop on the reader's code, which
 * comes out of it in colour, and the story of the money lights up beside it. The wall fades under the words.
 * Without motion: the code in place, every sentence lit.
 */
export function MoneyPromise() {
  const t = useTranslations("home.promise");
  const code = Array.from(t("sample"), Number);
  const others = (count: number, from: number) => Array.from({ length: count }, (_, index) => <Wheel key={index} index={from + index} digit={((from + index) * 7 + 2) % 10} />);
  const wall = "absolute top-(--code) left-(--side) flex -translate-y-1/2 font-serif text-[130px] desktop:text-[190px] desktop:max-xl:portrait:text-[270px] xl:text-[250px] leading-[1.02]";
  return (
    <section
      aria-labelledby="argent"
      {...homeBlock}
      data-bar-tone="dark"
      className={cn(
        "relative overflow-clip bg-accent-deep text-paper [--code:20svh] [--wheel:calc((100vw-36px)/4)] desktop:[--code:24svh] desktop:[--wheel:112px] desktop:max-xl:portrait:[--code:28svh] desktop:max-xl:portrait:[--wheel:158px] xl:[--code:50%] xl:[--wheel:142px]",
        fullBleed,
        fullScreen,
      )}
    >
      <span className="sr-only">{t("sampleLabel")}</span>
      <div
        aria-hidden="true"
        className="absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent_60px,black_92px,black_26svh,transparent_38svh)] desktop:[mask-image:linear-gradient(to_bottom,black_34svh,transparent_48svh)] xl:[mask-image:radial-gradient(ellipse_430px_310px_at_calc(var(--side)+880px)_50%,transparent_62%,black_100%)]"
      >
        <div className={cn(wall, "max-desktop:hidden ml-[calc(var(--wheel)*-5)]")}>
          {others(BEFORE, 0)}
          <span className="w-[calc(var(--wheel)*4)] shrink-0" />
          {others(AFTER, BEFORE + 4)}
        </div>
      </div>
      <div aria-hidden="true" className="absolute inset-0 max-xl:[mask-image:linear-gradient(to_bottom,transparent_60px,black_92px,black_26svh,transparent_38svh)] desktop:max-xl:[mask-image:linear-gradient(to_bottom,black_34svh,transparent_48svh)]">
        <div className={wall}>
          {code.map((digit, index) => (
            <Wheel key={index} digit={digit} index={index} code />
          ))}
        </div>
      </div>
      <div className="relative mt-auto px-(--side) pt-[30svh] max-desktop:[@media(max-height:700px)]:pt-[calc(28svh-72px)] max-desktop:[@media(max-height:700px)]:pb-3.5 desktop:pt-[36svh] desktop:max-xl:portrait:pt-[44svh] xl:my-auto xl:ml-[650px] xl:pt-0">
        <h2 id="argent" className={cn("max-w-[17ch] desktop:max-xl:max-w-none", homeTitle)}>
          {t("title")}
        </h2>
        <p className="mt-5 max-desktop:[@media(max-height:700px)]:mt-3 max-w-[30ch] font-serif text-[22px] max-desktop:[@media(max-height:700px)]:text-[20px] leading-[1.25] text-sky desktop:mt-8 desktop:max-w-none desktop:text-[32px] xl:mt-[min(44px,4svh)] xl:max-w-[28ch]">
          {[t("pay"), t("check"), t("code")].map((sentence, index) => (
            <span key={sentence} className="block motion-safe:animate-bs-lit" style={{ animationDelay: `${LIT[index]}s` }}>
              {sentence}{" "}
            </span>
          ))}
        </p>
        <p className="mt-5 max-desktop:[@media(max-height:700px)]:mt-3 max-w-[46ch] leading-relaxed max-desktop:[@media(max-height:700px)]:text-[15px] max-desktop:[@media(max-height:700px)]:leading-normal desktop:mt-8 text-pretty">{t("refund")}</p>
      </div>
    </section>
  );
}
