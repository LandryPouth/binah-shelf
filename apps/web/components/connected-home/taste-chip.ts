/**
 * The chip of one taste, shared by the dialog (client) and « Ce qu'on retient » (server). It lives
 * outside the "use client" module: a server component importing a plain value from a client module
 * gets a client reference, not the string.
 */
export const tasteChip = "h-9 rounded-full px-3.5 text-[13.5px] font-medium shadow-line";
