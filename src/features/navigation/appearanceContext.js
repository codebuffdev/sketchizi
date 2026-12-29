import { createContext, useContext } from "react";

/** Theme and background of whatever is open, for the View panel that every kind of tab has: the props of `ViewPanel`. */
export const AppearanceContext = createContext(null);
export const useAppearance = () => useContext(AppearanceContext);
