/** The bytes of `text`, which is standard base64 with padding, as the app sends shell output. */
export function fromBase64(text: string): Uint8Array {
  const typed = Uint8Array as { fromBase64?: (text: string) => Uint8Array };
  if (typed.fromBase64) return typed.fromBase64(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
