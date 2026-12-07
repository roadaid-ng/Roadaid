import { createContext, useContext } from "react";

/**
 * The customer and provider screens were designed with slightly different form colours and
 * spacing. Primitives read the tone from context so each mode keeps its own look; provider
 * screens wrap themselves in `<UiToneContext.Provider value="provider">`.
 */
export type UiTone = "customer" | "provider";
export const UiToneContext = createContext<UiTone>("customer");
export const useUiTone = () => useContext(UiToneContext);
