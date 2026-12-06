import React from "react";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";

/**
 * Top-down responder vehicles for the live maps, drawn nose-up so the marker can rotate to the
 * direction of travel. Original RoadAid artwork: dispatch bike (fuel), tow truck (towing) and
 * service car (lockout).
 */
export default function VehicleIcon({ serviceType, scale = 1 }: { serviceType?: string | null; scale?: number }) {
  if (serviceType === "FUEL") return <DispatchBike scale={scale} />;
  if (serviceType === "TOWING") return <TowTruck scale={scale} />;
  return <ServiceCar scale={scale} />;
}

const BODY = "#FFFFFF";
const OUTLINE = "#8A9099";
const GLASS = "#2B3038";
const TYRE = "#191D23";
const BRAND = "#F4AE3E";
const BRAND_DARK = "#D38A1C";

function ServiceCar({ scale }: { scale: number }) {
  return (
    <Svg width={30 * scale} height={58 * scale} viewBox="0 0 30 58">
      {/* soft ground shadow */}
      <Rect x={3} y={4} width={25} height={52} rx={11} fill="#000" opacity={0.18} />
      {/* wing mirrors */}
      <Rect x={0.5} y={18} width={4} height={3} rx={1.5} fill={GLASS} />
      <Rect x={25.5} y={18} width={4} height={3} rx={1.5} fill={GLASS} />
      {/* body */}
      <Rect x={3} y={2} width={24} height={52} rx={11} fill={BODY} stroke={OUTLINE} strokeWidth={1} />
      {/* windscreen, roof, rear window */}
      <Path d="M7 17 Q15 12 23 17 L21.5 24 Q15 22 8.5 24 Z" fill={GLASS} />
      <Rect x={8.5} y={25} width={13} height={14} rx={3} fill="#F1F3F5" stroke="#D5D9DE" strokeWidth={0.8} />
      <Path d="M8.5 40 Q15 42 21.5 40 L22.5 45 Q15 47.5 7.5 45 Z" fill={GLASS} />
      {/* headlight bar and RoadAid roof stripe */}
      <Rect x={9} y={3.5} width={12} height={1.6} rx={0.8} fill={BRAND} />
      <Rect x={13.5} y={26} width={3} height={12} rx={1.5} fill={BRAND} />
    </Svg>
  );
}

function TowTruck({ scale }: { scale: number }) {
  return (
    <Svg width={32 * scale} height={70 * scale} viewBox="0 0 32 70">
      <Rect x={3} y={4} width={27} height={64} rx={6} fill="#000" opacity={0.18} />
      {/* mirrors */}
      <Rect x={0.5} y={12} width={4} height={3} rx={1.5} fill={GLASS} />
      <Rect x={27.5} y={12} width={4} height={3} rx={1.5} fill={GLASS} />
      {/* cab */}
      <Rect x={4} y={2} width={24} height={19} rx={6} fill={BODY} stroke={OUTLINE} strokeWidth={1} />
      <Path d="M7.5 8 Q16 5 24.5 8 L23.5 13 Q16 11.5 8.5 13 Z" fill={GLASS} />
      <Rect x={10} y={3.2} width={12} height={1.6} rx={0.8} fill={BRAND} />
      {/* beacon on the cab roof */}
      <Rect x={12} y={15} width={8} height={3} rx={1.5} fill={BRAND_DARK} />
      {/* flatbed with deck slats */}
      <Rect x={3} y={22} width={26} height={44} rx={3} fill="#D9DDE2" stroke={OUTLINE} strokeWidth={1} />
      <G stroke="#BCC2C9" strokeWidth={1}>
        <Path d="M7 27 L25 27" />
        <Path d="M7 33 L25 33" />
        <Path d="M7 39 L25 39" />
        <Path d="M7 45 L25 45" />
        <Path d="M7 51 L25 51" />
      </G>
      {/* tow boom and hook at the rear */}
      <Rect x={14} y={24} width={4} height={40} rx={2} fill={BRAND} />
      <Circle cx={16} cy={64} r={3} fill={TYRE} />
      <Circle cx={16} cy={64} r={1.2} fill={BRAND} />
    </Svg>
  );
}

function DispatchBike({ scale }: { scale: number }) {
  return (
    <Svg width={26 * scale} height={58 * scale} viewBox="0 0 26 58">
      <Rect x={6} y={3} width={16} height={53} rx={8} fill="#000" opacity={0.18} />
      {/* front and rear tyres */}
      <Rect x={10.5} y={1} width={5} height={11} rx={2.5} fill={TYRE} />
      <Rect x={10.5} y={46} width={5} height={11} rx={2.5} fill={TYRE} />
      {/* handlebars with grips */}
      <Rect x={2} y={11} width={22} height={2.4} rx={1.2} fill={GLASS} />
      <Rect x={1} y={10.4} width={4} height={3.6} rx={1.8} fill={TYRE} />
      <Rect x={21} y={10.4} width={4} height={3.6} rx={1.8} fill={TYRE} />
      {/* frame and fuel tank */}
      <Rect x={8.5} y={13} width={9} height={32} rx={4.5} fill={BODY} stroke={OUTLINE} strokeWidth={1} />
      {/* rider: shoulders and helmet */}
      <Path d="M5 22 Q13 17 21 22 L20 28 Q13 25.5 6 28 Z" fill={GLASS} />
      <Circle cx={13} cy={22} r={4.6} fill={BODY} stroke={OUTLINE} strokeWidth={1} />
      <Path d="M9.2 20.5 Q13 18 16.8 20.5" stroke={GLASS} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      {/* delivery box carrying the fuel */}
      <Rect x={4.5} y={31} width={17} height={14} rx={2.5} fill={BRAND} stroke={BRAND_DARK} strokeWidth={1} />
      <Path d="M8 38 L18 38" stroke={BRAND_DARK} strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
}
