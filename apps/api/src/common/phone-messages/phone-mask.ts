const CAMEROON_E164 = /^\+237([26])[0-9]{6}([0-9]{2})$/;

/**
 * `+237699124021` → `+237 6•• •• •• 21`: the first digit and the last two, as the boards
 * show it. Anything else gives `•••`, never an echo of the input.
 */
export function maskPhone(phoneE164: string): string {
  const match = CAMEROON_E164.exec(phoneE164);
  return match ? `+237 ${match[1]}•• •• •• ${match[2]}` : '•••';
}
