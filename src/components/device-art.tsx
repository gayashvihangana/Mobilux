import { cn } from "@/lib/utils";
import { brandMark, deviceShape, type BrandMark, type DeviceRef, type DeviceShape } from "@/lib/device-art";

// A device seen from the front: the shop's own photo of that model when one has
// been added on the Phone pictures page, otherwise a drawing in one shared
// style (see lib/device-art for how the look is chosen). Every drawing sits in
// the same square, so a laptop and a phone line up in a list. Size it with a
// height or width class; `body` and `screen` colour the drawing to suit the
// tile it sits on.
export function DeviceArt({
  device,
  photo,
  className,
  // Navy on a light page; near-white in the dark, where navy would vanish.
  body = "fill-ink dark:fill-foreground",
  screen = "fill-card",
}: {
  device: DeviceRef;
  /** The shop's photo of this model, if it has one. */
  photo?: string | null;
  className?: string;
  body?: string;
  screen?: string;
}) {
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photo}
        alt=""
        aria-hidden="true"
        loading="lazy"
        draggable={false}
        className={cn("aspect-square shrink-0 object-contain", className)}
      />
    );
  }
  return (
    <DeviceDrawing
      shape={deviceShape(device)}
      mark={brandMark(device)}
      className={className}
      body={body}
      screen={screen}
    />
  );
}

export function DeviceDrawing({
  shape,
  mark,
  className,
  // Navy on a light page; near-white in the dark, where navy would vanish.
  body = "fill-ink dark:fill-foreground",
  screen = "fill-card",
}: {
  shape: DeviceShape;
  /** The brand's mark, small in the middle of the screen. */
  mark?: BrandMark | null;
  className?: string;
  body?: string;
  screen?: string;
}) {
  return (
    <svg
      viewBox="0 0 72 72"
      aria-hidden="true"
      className={cn("aspect-square shrink-0 overflow-visible", className)}
    >
      <Shape shape={shape} body={body} screen={screen} />
      {mark ? <Mark mark={mark} {...markSpot(shape)} body={body} /> : null}
    </svg>
  );
}

/**
 * A screen: an opaque layer first, so a see-through screen colour (say
 * fill-primary/45) reads as a light tint rather than the dark body showing
 * through it.
 */
function Screen(props: { x: number; y: number; width: number; height: number; rx: number; className: string }) {
  const { className, ...box } = props;
  return (
    <>
      <rect {...box} className="fill-card" />
      <rect {...box} className={className} />
    </>
  );
}

/** A soft diagonal shine across a screen, the same on every drawing. */
function Glare({ x, y, w, h, r = 2 }: { x: number; y: number; w: number; h: number; r?: number }) {
  return (
    <path
      d={`M${x + w * 0.55} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h * 0.28} Z`}
      fill="white"
      fillOpacity={0.14}
    />
  );
}

/** Where the brand mark sits: the middle of the screen, and how wide it may be. */
function markSpot(shape: DeviceShape): { x: number; y: number; width: number } {
  switch (shape.kind) {
    case "phone":
      return { x: 36, y: shape.top === "home" ? 36 : 37, width: 20 };
    case "fold":
      return { x: 50.5, y: 36, width: 20 };
    case "flip":
      return { x: 36, y: 19, width: 20 };
    case "keypad":
      return { x: 36, y: 22.5, width: 16 };
    case "tablet":
      return { x: 36, y: 36, width: 26 };
    case "laptop":
      return { x: 36, y: 33, width: 22 };
    case "watch":
      return { x: 36, y: 36, width: 18 };
    default:
      return { x: 36, y: 36, width: 24 };
  }
}

/**
 * The brand, small and faint like a start-up screen: an apple for Apple, the
 * brand's name written its own way for everyone else.
 */
function Mark({ mark, x, y, width, body }: { mark: BrandMark; x: number; y: number; width: number; body: string }) {
  if (mark.kind === "apple") {
    // A plain apple with a leaf, 7 units tall, centred on (x, y).
    return (
      <g transform={`translate(${x - 3.2} ${y - 3.9})`} className={body} opacity={0.65}>
        <path d="M3.2 2.3 C1.4 1.4 0 2.8 0 4.6 C0 6.6 1.4 8 2.3 8 C2.8 8 2.9 7.7 3.2 7.7 C3.5 7.7 3.6 8 4.1 8 C5 8 6.4 6.6 6.4 4.6 C6.4 2.8 5 1.4 3.2 2.3 Z" />
        <path d="M3.3 1.9 C3.3 0.9 4 0.2 4.9 0 C4.9 1 4.2 1.8 3.3 1.9 Z" />
      </g>
    );
  }
  // Roughly 0.62 of the font size per letter; shrink long names to fit.
  const size = Math.min(5, width / Math.max(1, mark.text.length * 0.62));
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={size}
      fontWeight={800}
      letterSpacing={0.1}
      className={body}
      opacity={0.65}
    >
      {mark.text}
    </text>
  );
}

function Shape({ shape, body, screen }: { shape: DeviceShape; body: string; screen: string }) {
  switch (shape.kind) {
    case "phone":
      return <Phone top={shape.top} square={shape.square} body={body} screen={screen} />;

    case "fold": {
      // Opened out: nearly square, with the fold line down the middle.
      const x = 7, y = 3, w = 58, h = 66;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={6} className={body} />
          <Screen x={x + 2.2} y={y + 2.2} width={w - 4.4} height={h - 4.4} rx={4} className={screen} />
          <rect x={35.6} y={y + 2.2} width={0.8} height={h - 4.4} className={body} opacity={0.25} />
          <circle cx={x + w * 0.75} cy={y + 6} r={1.5} className={body} />
          <Glare x={x + 2.2} y={y + 2.2} w={w - 4.4} h={h - 4.4} r={4} />
        </>
      );
    }

    case "flip": {
      // Opened flip phone: tall and narrow, hinge across the middle.
      const x = 19, y = 1, w = 34, h = 70;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={7} className={body} />
          <Screen x={x + 2} y={y + 2} width={w - 4} height={h - 4} rx={5} className={screen} />
          <rect x={x + 2} y={35.6} width={w - 4} height={0.8} className={body} opacity={0.25} />
          <circle cx={36} cy={y + 6} r={1.5} className={body} />
          <Glare x={x + 2} y={y + 2} w={w - 4} h={h - 4} r={5} />
        </>
      );
    }

    case "keypad": {
      // Classic button phone: small screen on top, keys below.
      const x = 21, y = 2, w = 30, h = 68;
      const keys = [];
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          keys.push(
            <rect
              key={`${row}-${col}`}
              x={x + 5 + col * 7.4}
              y={y + 42 + row * 5.6}
              width={5.4}
              height={3.6}
              rx={1.6}
              className={screen}
              opacity={0.55}
            />,
          );
        }
      }
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={8} className={body} />
          <Screen x={x + 4} y={y + 9} width={w - 8} height={22} rx={2.5} className={screen} />
          <rect x={33} y={y + 4} width={6} height={1.4} rx={0.7} className={screen} opacity={0.45} />
          <rect x={x + 6} y={y + 34} width={w - 12} height={5} rx={2.5} className={screen} opacity={0.75} />
          {keys}
          <Glare x={x + 4} y={y + 9} w={w - 8} h={22} />
        </>
      );
    }

    case "tablet": {
      const x = 9, y = 1, w = 54, h = 70;
      const top = shape.home ? 7 : 3.4;
      const side = shape.home ? 4 : 3.4;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={shape.home ? 6 : 5} className={body} />
          <Screen
            x={x + side}
            y={y + top}
            width={w - side * 2}
            height={h - top * 2}
            rx={shape.home ? 1 : 2.2}
            className={screen}
          />
          {shape.home ? (
            <circle cx={36} cy={y + h - 3.5} r={2} className={screen} opacity={0.4} />
          ) : null}
          <circle cx={36} cy={y + (shape.home ? 3.5 : 1.7)} r={0.8} className={screen} opacity={0.4} />
          <Glare x={x + side} y={y + top} w={w - side * 2} h={h - top * 2} />
        </>
      );
    }

    case "laptop":
      return (
        <>
          <rect x={8} y={14} width={56} height={38} rx={3.5} className={body} />
          <Screen x={10.5} y={16.5} width={51} height={32.5} rx={1.5} className={screen} />
          <path d="M2 53 H70 L68 58 Q67.5 59 66 59 H6 Q4.5 59 4 58 Z" className={body} />
          <rect x={30} y={53} width={12} height={1.6} rx={0.8} className={screen} opacity={0.35} />
          <Glare x={10.5} y={16.5} w={51} h={32.5} />
        </>
      );

    case "watch":
      return (
        <>
          <path d="M27 4 H45 L43 16 H29 Z" className={body} opacity={0.55} />
          <path d="M29 56 H43 L45 68 H27 Z" className={body} opacity={0.55} />
          <rect x={19} y={14} width={34} height={44} rx={10} className={body} />
          <Screen x={22.5} y={17.5} width={27} height={37} rx={7} className={screen} />
          <rect x={52.5} y={27} width={3} height={8} rx={1.4} className={body} />
          <Glare x={22.5} y={17.5} w={27} h={37} r={7} />
        </>
      );

    default:
      return (
        <>
          <rect x={12} y={12} width={48} height={48} rx={10} className={body} />
          <Screen x={16} y={16} width={40} height={40} rx={7} className={screen} />
          <Glare x={16} y={16} w={40} h={40} r={7} />
        </>
      );
  }
}

function Phone({
  top,
  square,
  body,
  screen,
}: {
  top: Extract<DeviceShape, { kind: "phone" }>["top"];
  square?: boolean;
  body: string;
  screen: string;
}) {
  const home = top === "home";
  const x = 18.5, y = 1, w = 35, h = 70;
  const rx = home ? 6 : square ? 3.5 : 7.5;
  // Thin even bezels on modern phones; thick top and bottom on home-button ones.
  const side = home ? 2.6 : 1.9;
  const topBezel = home ? 10 : top === "bezel" ? 5 : 1.9;
  const bottomBezel = home ? 10 : top === "bezel" ? 4 : 1.9;
  const sx = x + side, sy = y + topBezel, sw = w - side * 2, sh = h - topBezel - bottomBezel;
  const srx = home || top === "bezel" ? 1 : Math.max(1, rx - side);
  const cx = x + w / 2;

  return (
    <>
      {/* Side buttons: volume on the left, power on the right. */}
      <rect x={x - 0.9} y={y + 14} width={1.6} height={6} rx={0.6} className={body} />
      <rect x={x - 0.9} y={y + 22} width={1.6} height={6} rx={0.6} className={body} />
      <rect x={x + w - 0.7} y={y + 18} width={1.6} height={9} rx={0.6} className={body} />

      <rect x={x} y={y} width={w} height={h} rx={rx} className={body} />
      <Screen x={sx} y={sy} width={sw} height={sh} rx={srx} className={screen} />

      {top === "island" ? (
        <rect x={cx - 5.5} y={sy + 1.6} width={11} height={3.2} rx={1.6} className={body} />
      ) : null}
      {top === "notch" ? (
        <path
          d={`M${cx - 9} ${sy} H${cx + 9} V${sy + 1.4} Q${cx + 9} ${sy + 3.6} ${cx + 6.8} ${sy + 3.6} H${cx - 6.8} Q${cx - 9} ${sy + 3.6} ${cx - 9} ${sy + 1.4} Z`}
          className={body}
        />
      ) : null}
      {top === "punch" ? <circle cx={cx} cy={sy + 3} r={1.5} className={body} /> : null}
      {top === "punch-left" ? <circle cx={sx + 4} cy={sy + 3} r={1.5} className={body} /> : null}
      {top === "drop" ? (
        <path
          d={`M${cx - 4} ${sy} Q${cx - 2.2} ${sy} ${cx - 2.1} ${sy + 1.4} A2.1 2.1 0 0 0 ${cx + 2.1} ${sy + 1.4} Q${cx + 2.2} ${sy} ${cx + 4} ${sy} Z`}
          className={body}
        />
      ) : null}
      {home ? (
        <>
          <rect x={cx - 4} y={y + 4.4} width={8} height={1.4} rx={0.7} className={screen} opacity={0.4} />
          <circle cx={cx} cy={y + h - 5} r={3} className={screen} opacity={0.35} />
        </>
      ) : null}
      {top === "bezel" ? (
        <rect x={cx - 5} y={y + 2} width={10} height={1.2} rx={0.6} className={screen} opacity={0.4} />
      ) : null}

      <Glare x={sx} y={sy} w={sw} h={sh} r={srx} />
    </>
  );
}
