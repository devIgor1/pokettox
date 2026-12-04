"use client";
// Top of the home page: the banners sent by staff and the opening block of the store, one slide at a time.
import { useEffect, useState, type ReactNode } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { Slide } from "@/lib/site";

const EVERY_MS = 7000;

/** A banner: the picture (a taller one on phones when staff sent it), linked when it leads somewhere. */
function Banner({ slide, first }: { slide: Slide; first: boolean }) {
  /* eslint-disable-next-line @next/next/no-img-element -- banner shown as uploaded, with its own picture for phones */
  const image = <img src={slide.image_url ?? ""} alt={slide.title} loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : "auto"} draggable={false}/>;
  const picture = <picture>{slide.mobile_image_url && <source media="(max-width: 760px)" srcSet={slide.mobile_image_url}/>}{image}</picture>;
  const outside = slide.link_url?.startsWith("https://");
  return <div className="st-wrap st-banner">
    {slide.link_url ? <a className="st-banner-frame" href={slide.link_url} {...(outside ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{picture}</a> : <div className="st-banner-frame">{picture}</div>}
  </div>;
}

/** `intro` is the opening block, rendered by the page: it takes the place of the slide of kind 'intro'. */
export default function HeroCarousel({ slides, intro }: { slides: Slide[]; intro: ReactNode }) {
  const content = (slide: Slide, i: number) => slide.kind === "intro" ? intro : <Banner slide={slide} first={i === 0}/>;
  if (slides.length < 2) return <div className="st-slides">{content(slides[0], 0)}</div>;
  return <Rotating slides={slides} content={content}/>;
}

function Rotating({ slides, content }: { slides: Slide[]; content: (slide: Slide, index: number) => ReactNode }) {
  const [viewport, embla] = useEmblaCarousel({ loop: true });
  const [selected, setSelected] = useState(0), [stopped, setStopped] = useState(false), [held, setHeld] = useState(false);
  useEffect(() => {
    if (!embla) return;
    const onSelect = () => setSelected(embla.selectedScrollSnap());
    embla.on("select", onSelect);
    return () => { embla.off("select", onSelect); };
  }, [embla]);
  // Moves on by itself, except while the person stopped it, is pointing at or using it, or prefers less motion.
  useEffect(() => {
    if (!embla || stopped || held || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => { if (!document.hidden) embla.scrollNext(); }, EVERY_MS);
    return () => clearInterval(timer);
  }, [embla, stopped, held]);
  return <div className="st-slides is-rotating" role="region" aria-roledescription="carrossel" aria-label="Destaques da loja"
    onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <div className="st-slides-view" ref={viewport}>
      <div className="st-slides-track">{slides.map((slide, i) =>
        <div key={slide.id} className="st-slide" role="group" aria-roledescription="slide" aria-label={`${i + 1} de ${slides.length}`} inert={i !== selected}>{content(slide, i)}</div>)}</div>
    </div>
    <div className="st-slides-nav">
      <button type="button" className="st-slides-arrow" onClick={() => embla?.scrollPrev()} aria-label="Slide anterior"><ChevronLeft size={18}/></button>
      <span className="st-slides-dots">{slides.map((slide, i) =>
        <button key={slide.id} type="button" onClick={() => embla?.scrollTo(i)} aria-label={`Ir para o slide ${i + 1}`} aria-current={i === selected ? "true" : undefined}/>)}</span>
      <button type="button" className="st-slides-arrow" onClick={() => embla?.scrollNext()} aria-label="Próximo slide"><ChevronRight size={18}/></button>
      <button type="button" className="st-slides-arrow" onClick={() => setStopped(!stopped)} aria-label={stopped ? "Voltar a passar os slides" : "Parar de passar os slides"} aria-pressed={stopped}>{stopped ? <Play size={15}/> : <Pause size={15}/>}</button>
    </div>
  </div>;
}
